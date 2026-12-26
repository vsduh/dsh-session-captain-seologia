/**
 * dsh-plugin-updater — self-contained GitHub self-update for DSH plugins.
 *
 * Every plugin embeds its own copy of this file (no shared dependency), so it
 * keeps working after the user installs the updated plugin once by hand.
 *
 * What it does
 *   1. Reads the plugin version from its own package.json.
 *   2. Asks the GitHub API for the newest release (falls back to the newest
 *      semver tag) and compares it with the current version using semver.
 *   3. Publishes the state over loopback HTTP routes for the client half of the
 *      plugin (an in-app banner with «Обновить» / «Позже» buttons), adds tools
 *      for agents, and adds a short system-prompt note.
 *   4. On install: downloads the release tag archive from codeload.github.com,
 *      validates package name + version, replaces the plugin files, and asks
 *      DSH HMR (ctx.hmr.reconcileProfile) to hot-reload the plugin.
 *
 * Safety
 *   - Only files present in the archive are overwritten; local files such as
 *     memory/USER.local.md are never deleted. Identical files are left alone.
 *   - Files are written through temp files + rename; a failed write restores
 *     the previous files from a backup.
 *   - The archive must contain package.json with the expected name/version.
 *   - Only loopback HTTP callers are served.
 *
 * Plain ESM, Node builtins only. Works on Node 18+ (global fetch).
 */

import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import zlib from 'node:zlib'

const MAX_ARCHIVE_BYTES = 120 * 1024 * 1024

// ---------------------------------------------------------------------------
// Semver helpers (small, dependency-free)
// ---------------------------------------------------------------------------

export function parseVersion(input) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(input ?? '').trim())
  if (!m) return null
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ? m[4].split('.') : [],
  }
}

/** Standard semver ordering; returns -1, 0 or 1. Invalid versions sort first. */
export function compareVersions(a, b) {
  const A = parseVersion(a)
  const B = parseVersion(b)
  if (!A && !B) return 0
  if (!A) return -1
  if (!B) return 1
  for (const key of ['major', 'minor', 'patch']) {
    if (A[key] !== B[key]) return A[key] < B[key] ? -1 : 1
  }
  const ap = A.prerelease
  const bp = B.prerelease
  if (!ap.length && !bp.length) return 0
  if (!ap.length) return 1
  if (!bp.length) return -1
  const n = Math.max(ap.length, bp.length)
  for (let i = 0; i < n; i++) {
    const x = ap[i]
    const y = bp[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    const nx = /^\d+$/.test(x)
    const ny = /^\d+$/.test(y)
    if (nx && ny) {
      const d = Number(x) - Number(y)
      if (d !== 0) return d < 0 ? -1 : 1
    } else if (nx !== ny) {
      return nx ? -1 : 1
    } else if (x !== y) {
      return x < y ? -1 : 1
    }
  }
  return 0
}

export function isNewerVersion(candidate, current) {
  return compareVersions(candidate, current) > 0
}

/** Pick the highest semver from a list of tag strings (invalid tags ignored). */
export function pickHighestTag(tags) {
  let best = null
  for (const tag of tags) {
    const version = String(tag ?? '').replace(/^v/i, '')
    if (!parseVersion(tag)) continue
    if (best === null || compareVersions(version, best.version) > 0) best = { tag, version }
  }
  return best
}

// ---------------------------------------------------------------------------
// Minimal tar.gz reader (GitHub codeload archives: ustar + pax headers)
// ---------------------------------------------------------------------------

function cString(buf) {
  const end = buf.indexOf(0)
  return buf.subarray(0, end === -1 ? buf.length : end).toString('utf8')
}

export function readTarEntries(tar) {
  const entries = []
  let offset = 0
  let pendingPath = null
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512)
    let allZero = true
    for (let i = 0; i < 512; i++) if (header[i] !== 0) { allZero = false; break }
    if (allZero) break
    const nameField = cString(header.subarray(0, 100))
    const sizeText = cString(header.subarray(124, 136)).trim()
    const size = parseInt(sizeText || '0', 8)
    if (!Number.isFinite(size) || size < 0) throw new Error('tar: bad entry size')
    const type = String.fromCharCode(header[156] || 0x30)
    const prefix = cString(header.subarray(345, 500))
    let name = prefix ? `${prefix}/${nameField}` : nameField
    if (pendingPath !== null) { name = pendingPath; pendingPath = null }
    const dataStart = offset + 512
    const dataEnd = dataStart + size
    if (dataEnd > tar.length) throw new Error('tar: truncated archive')
    const data = tar.subarray(dataStart, dataEnd)
    offset = dataStart + Math.ceil(size / 512) * 512
    if (type === 'x') {
      let p = 0
      while (p < data.length) {
        const sp = data.indexOf(0x20, p)
        if (sp < 0) break
        const len = parseInt(data.subarray(p, sp).toString('utf8'), 10)
        if (!Number.isFinite(len) || len <= 0) break
        const record = data.subarray(sp + 1, Math.min(p + len, data.length)).toString('utf8')
        const eq = record.indexOf('=')
        if (eq > 0) {
          const key = record.slice(0, eq)
          const value = record.slice(eq + 1).replace(/\n$/, '')
          if (key === 'path') pendingPath = value
        }
        p += len
      }
      continue
    }
    if (type === 'L') { pendingPath = data.toString('utf8').replace(/\0+$/, ''); continue }
    if (type === 'g') continue
    if (type !== '0' && type !== '\0') continue // directories, links and other special entries are skipped
    entries.push({ name, data: Buffer.from(data) })
  }
  return entries
}

/** Extract a GitHub tag tarball (top-level "<repo>-<tag>/" directory). */
export function extractGitHubArchive(gz) {
  const tar = zlib.gunzipSync(gz, { maxOutputLength: 400 * 1024 * 1024 })
  const entries = readTarEntries(tar)
  const files = new Map()
  for (const entry of entries) {
    const normalized = entry.name.replace(/\\/g, '/')
    const parts = normalized.split('/')
    if (parts.length < 2) continue
    const rel = parts.slice(1).join('/')
    if (!rel) continue
    if (rel.split('/').some(seg => seg === '..' || seg === '.' || seg === '')) continue
    files.set(rel, entry.data)
  }
  return files
}

// ---------------------------------------------------------------------------
// Updater
// ---------------------------------------------------------------------------

function nowIso() { return new Date().toISOString() }

function truncate(text, max) {
  const s = String(text ?? '')
  return s.length <= max ? s : s.slice(0, max - 1) + '…'
}

function defaultHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
}

export function createPluginUpdater(ctx, options) {
  const id = String(options.id)
  const title = String(options.title ?? id)
  const packageName = String(options.packageName)
  const repo = String(options.repo)
  const packageDir = path.resolve(String(options.packageDir))
  const routes = String(options.routes ?? `/plugin-updates/${id}`).replace(/\/$/, '')
  const toolPrefix = String(options.toolPrefix ?? id)
  const fallbackVersion = String(options.version ?? '0.0.0')
  const config = options.config ?? {}
  const fetchImpl = options.fetch ?? globalThis.fetch
  const stateDir = path.resolve(String(options.stateDir || path.join(defaultHome(), 'plugin-updates')))
  const stateFile = path.join(stateDir, `${id}.json`)
  const logFile = path.join(stateDir, 'updater.log')
  const checkIntervalMinutes = Math.max(5, Number(config.updateCheckIntervalMinutes ?? 360) || 360)
  const checkEnabled = config.updateCheckEnabled !== false
  const initialDelayMs = Math.max(1000, Number(config.updateCheckStartDelaySec ?? 10) * 1000 || 10000)
  const token = String(config.githubToken || process.env.DSH_PLUGIN_UPDATER_GITHUB_TOKEN || '')
  const userAgent = `${packageName}/${fallbackVersion} dsh-plugin-updater`

  // ---- state -------------------------------------------------------------

  function loadState() {
    try {
      const raw = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
      if (raw && typeof raw === 'object') return raw
    } catch { /* first run or corrupt state */ }
    return {}
  }

  let state = loadState()
  let saveTimer = null
  function saveState() {
    try {
      fs.mkdirSync(stateDir, { recursive: true })
      const tmp = stateFile + '.tmp-' + process.pid
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
      fs.renameSync(tmp, stateFile)
    } catch { /* state persistence is best effort */ }
  }
  function saveStateSoon() {
    if (saveTimer) return
    saveTimer = setTimeout(() => { saveTimer = null; saveState() }, 300)
    saveTimer.unref?.()
  }

  function log(...args) {
    try {
      fs.mkdirSync(stateDir, { recursive: true })
      fs.appendFileSync(logFile, `${nowIso()} [${id}] ${args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ')}\n`)
    } catch { /* logging is best effort */ }
  }

  // ---- version -----------------------------------------------------------

  function readCurrentVersion() {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8'))
      if (typeof pkg.version === 'string' && parseVersion(pkg.version)) return pkg.version
    } catch { /* fall through */ }
    return fallbackVersion
  }

  let snapshot = {
    checking: false,
    installing: false,
    phase: 'idle', // idle | downloading | extracting | applying | reloading | done | error
    installError: null,
    checkError: null,
  }
  let checkPromise = null
  let timer = null
  let stopped = false

  function latestInfo() {
    const cached = state.cachedRelease
    if (!cached || typeof cached !== 'object' || !parseVersion(cached.version)) return null
    return cached
  }

  function buildSnapshot() {
    const current = readCurrentVersion()
    const latest = latestInfo()
    const hasUpdate = !!latest && isNewerVersion(latest.version, current)
    const lastInstall = state.lastInstall && typeof state.lastInstall === 'object' ? state.lastInstall : null
    return {
      ok: true,
      id,
      title,
      packageName,
      repo,
      currentVersion: current,
      latestVersion: latest ? latest.version : null,
      hasUpdate,
      dismissed: !!latest && state.dismissedVersion === latest.version,
      releaseUrl: latest ? latest.htmlUrl : null,
      releaseName: latest ? latest.name : null,
      notes: latest ? truncate(latest.notes ?? '', 1200) : '',
      publishedAt: latest ? latest.publishedAt ?? null : null,
      checkedAt: state.lastCheckAt ?? null,
      checking: snapshot.checking,
      installing: snapshot.installing,
      phase: snapshot.phase,
      checkError: snapshot.checkError,
      installError: snapshot.installError,
      lastInstall,
    }
  }

  // ---- GitHub ------------------------------------------------------------

  async function githubJson(url, etag) {
    if (typeof fetchImpl !== 'function') throw new Error('fetch is unavailable in this runtime')
    const headers = { accept: 'application/vnd.github+json', 'user-agent': userAgent }
    if (token) headers.authorization = `Bearer ${token}`
    if (etag) headers['if-none-match'] = etag
    const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(20000) })
    if (res.status === 304) return { notModified: true }
    if (!res.ok) {
      let detail = ''
      try { detail = (await res.text()).slice(0, 200) } catch { /* ignore */ }
      const err = new Error(`GitHub API ${res.status}${detail ? ': ' + detail : ''}`)
      err.status = res.status
      throw err
    }
    return { json: await res.json(), etag: res.headers.get('etag') || null }
  }

  function normalizeRelease(rel) {
    const version = String(rel.tag_name ?? '').replace(/^v/i, '')
    if (!parseVersion(version)) return null
    return {
      version,
      tag: String(rel.tag_name ?? ''),
      name: String(rel.name || rel.tag_name || version),
      notes: String(rel.body || ''),
      publishedAt: rel.published_at || rel.created_at || null,
      htmlUrl: rel.html_url || `https://github.com/${repo}/releases/tag/${encodeURIComponent(String(rel.tag_name ?? ''))}`,
      source: 'release',
    }
  }

  async function fetchLatestFromGitHub(bypassCache = false) {
    const current = readCurrentVersion()
    const allowPrerelease = parseVersion(current)?.prerelease?.length > 0

    // Prefer releases: they carry human-readable notes.
    let releases = []
    let releasesNotModified = false
    let releasesEtag = null
    try {
      const result = await githubJson(`https://api.github.com/repos/${repo}/releases?per_page=30`, bypassCache ? null : state.releasesEtag)
      if (result.notModified) releasesNotModified = true
      else { releases = Array.isArray(result.json) ? result.json : []; releasesEtag = result.etag }
    } catch (error) {
      log('releases lookup failed:', String(error?.message || error))
      if (error?.status !== 404) throw error
    }

    if (releasesNotModified) {
      const cached = latestInfo()
      if (cached && cached.source === 'release') return cached
    } else {
      const candidates = releases
        .filter(r => r && r.draft !== true && (allowPrerelease || r.prerelease !== true))
        .map(normalizeRelease)
        .filter(Boolean)
      if (candidates.length > 0) {
        let best = candidates[0]
        for (const c of candidates) if (compareVersions(c.version, best.version) > 0) best = c
        state.releasesEtag = releasesEtag
        return best
      }
      // No usable release yet → fall back to tags.
    }

    const tagsResult = await githubJson(`https://api.github.com/repos/${repo}/tags?per_page=100`, bypassCache ? null : (releasesNotModified ? state.tagsEtag : null))
    let tags = []
    let tagsEtag = state.tagsEtag ?? null
    if (tagsResult.notModified) {
      const cached = latestInfo()
      if (cached && cached.source === 'tag') return cached
      tags = []
      // Cached tag info is unavailable: ask again without the conditional header.
      const again = await githubJson(`https://api.github.com/repos/${repo}/tags?per_page=100`)
      tags = Array.isArray(again.json) ? again.json : []
      tagsEtag = again.etag
    } else {
      tags = Array.isArray(tagsResult.json) ? tagsResult.json : []
      tagsEtag = tagsResult.etag
    }
    const usable = []
    for (const t of tags) {
      const name = String(t?.name ?? '')
      if (!parseVersion(name)) continue
      if (!allowPrerelease && name.includes('-')) continue
      usable.push(name)
    }
    const best = pickHighestTag(usable)
    state.tagsEtag = tagsEtag
    if (!best) return null
    return {
      version: best.version,
      tag: best.tag,
      name: best.tag,
      notes: '',
      publishedAt: null,
      htmlUrl: `https://github.com/${repo}/releases/tag/${encodeURIComponent(best.tag)}`,
      source: 'tag',
    }
  }

  async function checkNow(opts = {}) {
    if (checkPromise && !opts.force) return checkPromise
    if (checkPromise) { try { await checkPromise } catch { /* retry below */ } }
    snapshot.checking = true
    checkPromise = (async () => {
      try {
        // A forced check (manual POST /check or tool force=true) must not reuse a
        // conditional-request cache: GitHub can answer 304 from a stale CDN copy
        // for a few seconds after a fresh release is published.
        const info = await fetchLatestFromGitHub(opts.force === true)
        state.lastCheckAt = nowIso()
        snapshot.checkError = null
        if (info) {
          state.cachedRelease = { ...info, checkedAt: state.lastCheckAt }
          if (state.dismissedVersion && compareVersions(info.version, state.dismissedVersion) > 0) {
            delete state.dismissedVersion
          }
          log('check: current', readCurrentVersion(), 'latest', info.version, `(${info.source})`)
        } else {
          state.cachedRelease = null
          log('check: no releases or semver tags found for', repo)
        }
        saveState()
        return buildSnapshot()
      } catch (error) {
        state.lastCheckAt = nowIso()
        snapshot.checkError = truncate(String(error?.message || error), 300)
        log('check failed:', snapshot.checkError)
        saveState()
        return buildSnapshot()
      } finally {
        snapshot.checking = false
        checkPromise = null
      }
    })()
    return checkPromise
  }

  // ---- install -----------------------------------------------------------

  function shouldWriteRel(rel) {
    if (!rel) return false
    if (rel.split('/').some(seg => seg === '..' || seg === '.' || seg === '')) return false
    if (rel === '.github' || rel.startsWith('.github/')) return false
    if (rel === 'training' || rel.startsWith('training/')) return false
    return true
  }

  async function replaceFiles(files) {
    const backupRoot = path.join(stateDir, `backup-${id}-${Date.now()}`)
    const written = []
    let backupUsed = false
    try {
      for (const [rel, data] of files) {
        if (!shouldWriteRel(rel)) continue
        const target = path.resolve(packageDir, rel)
        if (target !== packageDir && !target.startsWith(packageDir + path.sep)) continue
        let current = null
        try { current = await fsp.readFile(target) } catch { /* new file */ }
        if (current && current.length === data.length && current.equals(data)) continue
        if (current) {
          const backup = path.join(backupRoot, rel)
          await fsp.mkdir(path.dirname(backup), { recursive: true })
          await fsp.copyFile(target, backup)
          backupUsed = true
        }
        await fsp.mkdir(path.dirname(target), { recursive: true })
        const tmp = target + '.updater-new-' + process.pid
        await fsp.writeFile(tmp, data)
        try { await fsp.rename(tmp, target) }
        catch (error) { try { await fsp.unlink(tmp) } catch { /* ignore */ } throw error }
        written.push({ target, rel, existed: !!current })
      }
    } catch (error) {
      // Roll back everything written so far.
      for (const entry of written.reverse()) {
        try {
          if (entry.existed) await fsp.copyFile(path.join(backupRoot, entry.rel), entry.target)
          else await fsp.unlink(entry.target)
        } catch (rollbackError) {
          log('rollback failed for', entry.rel, String(rollbackError?.message || rollbackError))
        }
      }
      try { await fsp.rm(backupRoot, { recursive: true, force: true }) } catch { /* ignore */ }
      throw error
    }
    if (backupUsed) { try { await fsp.rm(backupRoot, { recursive: true, force: true }) } catch { /* ignore */ } }
    return written.length
  }

  async function downloadArchive(url) {
    if (typeof fetchImpl !== 'function') throw new Error('fetch is unavailable in this runtime')
    const res = await fetchImpl(url, { headers: { 'user-agent': userAgent, accept: 'application/gzip, application/x-gzip, */*' }, signal: AbortSignal.timeout(120000), redirect: 'follow' })
    if (!res.ok) throw new Error(`download failed: HTTP ${res.status} for ${url}`)
    const len = Number(res.headers.get('content-length') || 0)
    if (len > MAX_ARCHIVE_BYTES) throw new Error('archive is too large')
    const arrayBuffer = await res.arrayBuffer()
    if (arrayBuffer.byteLength > MAX_ARCHIVE_BYTES) throw new Error('archive is too large')
    if (arrayBuffer.byteLength < 100) throw new Error('archive is empty')
    return Buffer.from(arrayBuffer)
  }

  async function applyUpdate(version) {
    if (snapshot.installing) return { ok: false, reason: 'already-installing' }
    const latest = latestInfo()
    if (!latest) return { ok: false, reason: 'no-latest-release' }
    if (version && compareVersions(version, latest.version) !== 0) return { ok: false, reason: 'stale-version' }
    const current = readCurrentVersion()
    if (!isNewerVersion(latest.version, current)) return { ok: false, reason: 'up-to-date', snapshot: buildSnapshot() }

    snapshot.installing = true
    snapshot.phase = 'downloading'
    snapshot.installError = null
    let written = 0
    try {
      const tag = latest.tag || `v${latest.version}`
      const url = `https://codeload.github.com/${repo}/tar.gz/refs/tags/${encodeURIComponent(tag)}`
      log('install: downloading', url)
      const archive = await downloadArchive(url)
      if (stopped) throw new Error('plugin stopped during download')
      snapshot.phase = 'extracting'
      const files = extractGitHubArchive(archive)
      log('install: archive files', files.size)
      const pkgRaw = files.get('package.json')
      if (!pkgRaw) throw new Error('archive has no package.json')
      let pkg
      try { pkg = JSON.parse(pkgRaw.toString('utf8')) } catch { throw new Error('archive package.json is invalid') }
      if (pkg.name !== packageName) throw new Error(`archive package is ${pkg.name}, expected ${packageName}`)
      if (compareVersions(pkg.version, latest.version) !== 0) throw new Error(`archive version ${pkg.version} does not match release ${latest.version}`)
      if (!files.has('index.js')) throw new Error('archive has no index.js')
      snapshot.phase = 'applying'
      written = await replaceFiles(files)
      const manifest = [...files.keys()].filter(shouldWriteRel).sort()
      state.installedFiles = manifest
      state.dismissedVersion = latest.version
      state.cachedRelease = { ...latest, checkedAt: nowIso() }
      state.lastCheckAt = nowIso()
      snapshot.phase = 'reloading'
      const install = { version: latest.version, at: nowIso(), ok: true, written, restartRequired: false, restartScheduled: false }
      state.lastInstall = install
      saveState()
      log('install: applied', written, 'file(s), version', latest.version)
      scheduleReload(install)
      return { ok: true, version: latest.version, written, snapshot: buildSnapshot() }
    } catch (error) {
      const message = truncate(String(error?.message || error), 500)
      snapshot.installError = message
      snapshot.phase = 'error'
      state.lastInstall = { version: latest.version, at: nowIso(), ok: false, error: message, written }
      saveState()
      log('install failed:', message)
      return { ok: false, reason: 'install-failed', error: message, snapshot: buildSnapshot() }
    } finally {
      snapshot.installing = false
    }
  }

  function scheduleReload(install) {
    const hmr = ctx.get ? ctx.get('hmr') : undefined
    if (hmr && typeof hmr.runExclusive === 'function' && typeof hmr.reconcileProfile === 'function') {
      install.restartScheduled = true
      install.restartRequired = false
      saveState()
      const t = setTimeout(() => {
        try {
          Promise.resolve(hmr.runExclusive(() => hmr.reconcileProfile()))
            .then((result) => {
              log('hmr reconcile done', JSON.stringify({ pending: result?.pending?.length ?? 0, restartReason: result?.restartReason ?? null }))
              // If nothing loaded was changed (e.g. a docs-only release), the old instance keeps
              // running; do not leave its snapshot stuck in the "reloading" phase.
              if (snapshot.phase === 'reloading') snapshot.phase = 'done'
              if (result?.restartReason) {
                const st = loadState()
                if (st.lastInstall && st.lastInstall.version === install.version) {
                  st.lastInstall.restartRequired = true
                  st.lastInstall.restartReason = result.restartReason
                  state = st
                  saveState()
                }
              }
            })
            .catch((error) => {
              const msg = truncate(String(error?.message || error), 300)
              log('hmr reconcile failed:', msg)
              try {
                const st = loadState()
                if (st.lastInstall && st.lastInstall.version === install.version) {
                  st.lastInstall.restartRequired = true
                  st.lastInstall.restartScheduled = false
                  st.lastInstall.reloadError = msg
                  state = st
                  saveState()
                }
              } catch { /* ignore */ }
            })
        } catch (error) {
          log('hmr scheduling threw:', String(error?.message || error))
        }
      }, 1200)
      t.unref?.()
      log('hmr reload scheduled')
      return
    }
    // No HMR available: files are updated, the running code keeps the old version until DSH restarts.
    install.restartRequired = true
    install.restartScheduled = false
    state.lastInstall = install
    saveState()
    snapshot.phase = 'done'
    log('hmr unavailable: restart required')
  }

  function dismiss(version) {
    const latest = latestInfo()
    const v = version || latest?.version
    if (v) { state.dismissedVersion = v; saveState() }
    return buildSnapshot()
  }

  // ---- loopback HTTP routes ---------------------------------------------

  function registerRoutes(ownerCtx, webServer) {
    const sendJson = (res, status, payload) => {
      try {
        res.statusCode = status
        res.setHeader('content-type', 'application/json; charset=utf-8')
        res.setHeader('cache-control', 'no-store')
        res.end(JSON.stringify(payload))
      } catch { /* client went away */ }
    }
    const isLoopback = (req) => {
      const addr = req.socket?.remoteAddress ?? ''
      return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1' || addr === '::ffff:7f00:1'
    }
    const readBody = async (req) => {
      let body = ''
      try { for await (const chunk of req) { body += chunk; if (body.length > 65536) break } } catch { /* ignore */ }
      return body
    }
    const route = (suffix, handler) => ownerCtx.effect(() => webServer.register({
      kind: 'exact',
      path: routes + suffix,
      handler: async (req, res) => {
        if (!isLoopback(req)) { sendJson(res, 403, { ok: false, reason: 'loopback only' }); return }
        try { await handler(req, res) } catch (error) {
          sendJson(res, 500, { ok: false, reason: truncate(String(error?.message || error), 300) })
        }
      },
    }))
    route('/status', async (req, res) => {
      if (req.method !== 'GET') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
      sendJson(res, 200, buildSnapshot())
    })
    route('/check', async (req, res) => {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
      await readBody(req)
      const snap = await checkNow({ force: true })
      sendJson(res, 200, snap)
    })
    route('/install', async (req, res) => {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
      const body = await readBody(req)
      let parsed = {}
      try { parsed = body ? JSON.parse(body) : {} } catch { /* ignore */ }
      if (snapshot.installing) { sendJson(res, 202, { ok: true, started: false, installing: true, snapshot: buildSnapshot() }); return }
      let latest = latestInfo()
      if (!latest || !isNewerVersion(latest.version, readCurrentVersion())) {
        await checkNow({ force: true })
        latest = latestInfo()
      }
      if (!latest || !isNewerVersion(latest.version, readCurrentVersion())) {
        sendJson(res, 409, { ok: false, reason: 'up-to-date', snapshot: buildSnapshot() }); return
      }
      if (parsed.version && compareVersions(parsed.version, latest.version) !== 0) {
        sendJson(res, 409, { ok: false, reason: 'latest-changed', latestVersion: latest.version, snapshot: buildSnapshot() }); return
      }
      // Start now: applyUpdate flips snapshot.installing synchronously before its first await.
      const running = applyUpdate(latest.version)
      sendJson(res, 202, { ok: true, started: true, version: latest.version, snapshot: buildSnapshot() })
      running.catch(error => log('applyUpdate rejected:', String(error?.message || error)))
    })
    route('/dismiss', async (req, res) => {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
      const body = await readBody(req)
      let parsed = {}
      try { parsed = body ? JSON.parse(body) : {} } catch { /* ignore */ }
      const snap = dismiss(typeof parsed.version === 'string' ? parsed.version : undefined)
      sendJson(res, 200, snap)
    })
  }

  // ---- optional services (late-bound via ctx.inject) ---------------------

  function whenService(name, callback) {
    try {
      if (typeof ctx.inject === 'function') {
        ctx.inject([name], (childCtx) => {
          try { callback(childCtx) } catch (error) { log(`service ${name} setup failed:`, truncate(String(error?.message || error), 300)) }
        })
        return
      }
    } catch (error) {
      log(`ctx.inject(${name}) failed:`, truncate(String(error?.message || error), 300))
    }
    try {
      const service = ctx.get?.(name)
      if (service) callback(ctx)
    } catch { /* service unavailable */ }
  }

  function registerTools(ownerCtx, tools) {
    try {
      ownerCtx.effect(() => tools.register({
        name: `${toolPrefix}_update_status`,
        description: `Check GitHub releases for a newer version of the ${title} plugin (current version vs latest semver release/tag). Returns currentVersion, latestVersion, hasUpdate, releaseUrl, notes and install state. With force=true asks GitHub again now. Read-only.`,
        parameters: {
          type: 'object',
          properties: { force: { type: 'boolean', description: 'Ask GitHub again right now instead of returning the last cached check.' } },
          required: [],
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
        execute: async (args) => {
          if (args?.force) await checkNow({ force: true })
          return buildSnapshot()
        },
      }))
    } catch (error) { log('tool status registration failed:', String(error?.message || error)) }
    try {
      ownerCtx.effect(() => tools.register({
        name: `${toolPrefix}_update_install`,
        description: `Install the newest GitHub release of the ${title} plugin: downloads the release tag archive, replaces the plugin files and asks DSH HMR to reload the plugin. Only call it after the user explicitly agreed to update. Returns immediately; poll ${toolPrefix}_update_status for the result (currentVersion becomes the new version after the hot reload).`,
        parameters: { type: 'object', properties: {}, required: [] },
        output: { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
        execute: async () => {
          if (snapshot.installing) return { ok: true, started: false, installing: true, snapshot: buildSnapshot() }
          let latest = latestInfo()
          if (!latest || !isNewerVersion(latest.version, readCurrentVersion())) {
            await checkNow({ force: true })
            latest = latestInfo()
          }
          if (!latest || !isNewerVersion(latest.version, readCurrentVersion())) return { ok: false, reason: 'up-to-date', snapshot: buildSnapshot() }
          const running = applyUpdate(latest.version)
          running.catch(error => log('applyUpdate rejected:', String(error?.message || error)))
          return { ok: true, started: true, version: latest.version, snapshot: buildSnapshot() }
        },
      }))
    } catch (error) { log('tool install registration failed:', String(error?.message || error)) }
  }

  function systemPromptText() {
    const s = buildSnapshot()
    if (!s.hasUpdate) return ''
    return [
      `\n## Обновление плагина «${title}»`,
      `Доступна новая версия ${s.latestVersion} (установлена ${s.currentVersion}).`,
      `Коротко сообщи об этом пользователю и предложи обновить плагин: нажмите кнопку «Обновить» в уведомлении интерфейса или вызови инструмент ${toolPrefix}_update_install (только с согласия пользователя). Не устанавливай обновление без его согласия.`,
    ].join('\n')
  }

  function registerPrompt(ownerCtx, systemPrompt) {
    try {
      ownerCtx.effect(() => systemPrompt.section({
        name: `plugin-update-${id}`,
        order: 10060,
        interpolate: false,
        text: () => systemPromptText(),
      }))
    } catch (error) { log('prompt section registration failed:', String(error?.message || error)) }
  }

  // ---- lifecycle ---------------------------------------------------------

  if (checkEnabled) {
    const startTimer = setTimeout(() => {
      if (stopped) return
      checkNow().catch(error => log('startup check failed:', String(error?.message || error)))
      timer = setInterval(() => {
        if (!stopped) checkNow().catch(error => log('periodic check failed:', String(error?.message || error)))
      }, checkIntervalMinutes * 60 * 1000)
      timer.unref?.()
    }, initialDelayMs)
    startTimer.unref?.()
    ctx.effect(() => () => {
      stopped = true
      clearTimeout(startTimer)
      if (timer) clearInterval(timer)
      if (saveTimer) clearTimeout(saveTimer)
    })
  } else {
    ctx.effect(() => () => { stopped = true })
  }

  whenService('webServer', (childCtx) => registerRoutes(childCtx, childCtx.get('webServer') ?? childCtx.webServer))
  whenService('tools', (childCtx) => registerTools(childCtx, childCtx.get('tools') ?? childCtx.tools))
  whenService('systemPrompt', (childCtx) => registerPrompt(childCtx, childCtx.get('systemPrompt') ?? childCtx.systemPrompt))

  log('updater ready', id, 'v' + readCurrentVersion(), 'routes', routes)

  return {
    snapshot: buildSnapshot,
    checkNow,
    applyUpdate: () => {
      const latest = latestInfo()
      if (!latest) return Promise.resolve({ ok: false, reason: 'no-latest-release' })
      return applyUpdate(latest.version)
    },
    install: () => applyUpdate(latestInfo()?.version),
    dismiss,
  }
}
