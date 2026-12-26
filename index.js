/**
 * dsh-session-captain — Host half.
 *
 * A project orchestrator for DeepSeek Harness. Within a project, one session is
 * the Captain and the rest are Executors. A workspace-level Director orchestrates
 * every project with aggregated reports. Two-way messaging, monitoring, and
 * control (interrupt / redirect) run over live agents; time budgets, loop
 * avoidance, and attempt limits are enforced by the engine.
 *
 * Plain ESM with a single builtin import: a profile-installed bundle resolves
 * packages that live inside the app archive (the `@deepseek-ai/*` scope and
 * `zod`) only through the `ctx` services, so tool definitions, messages, and
 * the storage-domain spec are constructed here by hand.
 */

import { randomUUID } from 'node:crypto'
import https from 'node:https'
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createPluginUpdater } from './updater.js'

// ---------------------------------------------------------------------------
// Configuration defaults (the patch `config` is passed through unvalidated)
// ---------------------------------------------------------------------------

const DEFAULTS = {
  captainAttemptBudgetMinutes: 20,
  executorAttemptBudgetMinutes: 10,
  captainSessionBudgetMinutes: 240,
  executorSessionBudgetMinutes: 120,
  avoidLooping: true,
  loopThreshold: 3,
  maxApproachChanges: 2,
  maxAttempts: 5,
  hierarchyTheme: 'maritime',
  language: 'auto',
  familyChild: 'random',
  realtimePush: 'selective',
  realtimePushThrottleSec: 30,
  ownerDirectQuietMin: 10,
  tokenStrategy: 'standard',
  maxEnabled: false,
  maxToken: '',
  maxAllowedUsers: '',
  maxSessionId: '',
  tgEnabled: false,
  tgToken: '',
  tgAllowedUsers: '',
  tgSessionId: '',
  channelAck: true,
  // MAX media attachments: download, image blocks, audio/video analysis.
  mediaEnabled: true,
  maxMediaMb: 50,
  maxVideoSec: 300,
  maxMediaFrames: 4,
  mediaTimeoutSec: 300,
  mediaPython: '',
  // MAX voice replies: the answer is also synthesized with Silero (xenia)
  // and sent as an audio message when the incoming message was an audio
  // attachment or asked to voice the answer ("озвучь" / "скажи вслух").
  voiceReplyEnabled: true,
  voiceTtsModel: 'C:/Users/user/Downloads/WB_parser/Maximus_AI_Assistent/models/tts_v5_5_ru.pt',
  voiceTtsScript: '',
  voiceTtsVoice: 'xenia',
  // Playback speed factor for voice replies: 1 = normal, 0.95 = a touch slower.
  voiceTtsTempo: 0.90,
  voiceTtsTimeoutSec: 300,
  voiceMaxChars: 4000,
}

const MEDIA_LOG = join(tmpdir(), 'session-captain-media.log')
function mlog(...args) {
  try {
    appendFileSync(MEDIA_LOG, new Date().toISOString() + ' ' + args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ') + '\n')
  } catch { /* ignore */ }
}

/** Selectable hierarchy themes (role labels are rendered in the client). */
const THEME_VALUES = ['maritime', 'military', 'corporate', 'family']

// ---------------------------------------------------------------------------
// Minimal zod-compatible validators for the storage-domain record schemas.
// The domain facility only needs `.parse` and `.safeParse` (`.safeParse(null)`
// must be `{ success: false }` for the global schema).
// ---------------------------------------------------------------------------

const OK = null
const isStr = v => (typeof v === 'string' && v.length > 0) ? OK : 'must be a non-empty string'
const isStrArray = v => (Array.isArray(v) && v.every(x => typeof x === 'string')) ? OK : 'must be an array of strings'
const isNum = v => (typeof v === 'number' && Number.isFinite(v)) ? OK : 'must be a finite number'
const isBool = v => (typeof v === 'boolean') ? OK : 'must be a boolean'
const isAnyArray = v => Array.isArray(v) ? OK : 'must be an array'
const isObj = v => (v !== null && typeof v === 'object' && !Array.isArray(v)) ? OK : 'must be an object'
const opt = check => v => (v === undefined) ? OK : check(v)

function objValidator(shape) {
  return value => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return 'must be an object'
    for (const [key, check] of Object.entries(shape)) {
      if (value[key] !== undefined) {
        const error = check(value[key])
        if (error !== OK) return `${key}: ${error}`
      }
    }
    return OK
  }
}

function makeSchema(validate) {
  return {
    parse(value) {
      const error = validate(value)
      if (error !== OK) throw new Error(`invalid record: ${error}`)
      return value
    },
    safeParse(value) {
      const error = validate(value)
      return error === OK
        ? { success: true, data: value }
        : { success: false, error: { issues: [] } }
    },
  }
}

const projectSchema = makeSchema(objValidator({
  id: isStr,
  name: isStr,
  cwd: opt(isStr),
  captainSessionId: isStr,
  memberSessionIds: opt(isStrArray),
  adviserSessionIds: opt(isStrArray),
  settings: opt(objValidator({
    captainAttemptBudgetMinutes: isNum,
    executorAttemptBudgetMinutes: isNum,
    captainSessionBudgetMinutes: isNum,
    executorSessionBudgetMinutes: isNum,
    avoidLooping: isBool,
    loopThreshold: isNum,
    maxApproachChanges: isNum,
    maxAttempts: isNum,
  })),
  createdAt: isStr,
  updatedAt: isStr,
}))

const directorSchema = makeSchema(objValidator({
  directorSessionId: opt(isStr),
  adviserSessionIds: opt(isStrArray),
  memos: opt(isAnyArray),
  decisions: opt(isAnyArray),
  progress: opt(isObj),
}))

const domainSpec = {
  name: 'sessioncaptain',
  version: 1,
  global: { schema: directorSchema, initial: {} },
  tables: { projects: { valueSchema: projectSchema } },
}

// ---------------------------------------------------------------------------
// Message helpers (a UserMessage is a plain, cloneable object)
// ---------------------------------------------------------------------------

function userMsg(text, form, summary) {
  const source = form === 'notice'
    ? { kind: 'session-captain', form: 'notice', summary }
    : { kind: 'session-captain', form }
  return { id: `msg-${randomUUID()}`, role: 'user', content: [{ type: 'text', text }], source }
}
const relay = text => userMsg(text, 'relay')
const notice = (text, summary) => userMsg(text, 'notice', summary)

function shortTitle(text, max = 60) {
  const one = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!one) return 'task'
  return one.length <= max ? one : `${one.slice(0, max - 1)}…`
}

function canonicalize(value) {
  if (Array.isArray(value)) return JSON.stringify(value.map(canonicalize))
  if (value !== null && typeof value === 'object') {
    const sorted = {}
    for (const key of Object.keys(value).sort()) sorted[key] = canonicalize(value[key])
    return JSON.stringify(sorted)
  }
  return JSON.stringify(value)
}

// ---------------------------------------------------------------------------
// apply
// ---------------------------------------------------------------------------

export const inject = ['storageDomain', 'agents', 'tools', 'systemPrompt']

export async function apply(ctx, config) {
  const cfg = { ...DEFAULTS, ...(config ?? {}) }
  const domain = await ctx.storageDomain.open(domainSpec)
  ctx.effect(() => async () => { await domain.close() })

  const projects = domain.table('projects')
  const state = {
    ctx,
    cfg,
    domain,
    projects,
    directorSessionId: domain.global.get().directorSessionId,
    adviserGlobal: new Set(domain.global.get().adviserSessionIds ?? []),
    adviserProjects: new Map(), // sessionId -> Set<projectId>
    memos: [...(domain.global.get().memos ?? [])],
    decisions: [...(domain.global.get().decisions ?? [])],
    lastUnsolicitedAt: new Map(), // sessionId -> timestamp
    captainProjects: new Map(), // sessionId -> Set<projectId>
    memberProjects: new Map(), // sessionId -> Set<projectId>
    loopChains: new WeakMap(), // agent -> { key, count }
    textChains: new WeakMap(), // agent -> { key, count }
    attempts: new Map(), // sessionId -> count
    ownerDirect: new Map(), // sessionId -> last turn was started by a human message
    lastHumanAt: new Map(), // sessionId -> timestamp of the last direct human message
    approachChanges: new Map(), // sessionId -> count
    budgetNotified: new Set(), // sessionId -> "total time budget" nudge already sent (once per session, else it loops on every idle)
    attemptStart: new Map(), // sessionId -> { startedAt }
    timers: new Map(), // sessionId -> { attempt, hard, startedAt }
    sessionRunMs: new Map(), // sessionId -> cumulative ms
    assistantText: new Map(), // sessionId -> accumulated text
    stage: new Map(), // sessionId -> last reported task stage
    progress: new Map(), // sessionId -> reported progress 0..100
    progressBySession: { ...(domain.global.get().progress ?? {}) },
  }

  for (const [sid, rec] of Object.entries(state.progressBySession)) {
    if (rec && rec.stage) state.stage.set(sid, rec.stage)
    if (rec && typeof rec.progress === 'number') state.progress.set(sid, rec.progress)
  }

  function rebuildIndex() {
    state.captainProjects = new Map()
    state.memberProjects = new Map()
    state.adviserGlobal = new Set(adviserIds())
    state.adviserProjects = new Map()
    for (const [id, p] of projects.entries()) {
      const set = state.captainProjects.get(p.captainSessionId) ?? new Set()
      set.add(id)
      state.captainProjects.set(p.captainSessionId, set)
      for (const m of p.memberSessionIds ?? []) {
        const owned = state.memberProjects.get(m) ?? new Set()
        owned.add(id)
        state.memberProjects.set(m, owned)
      }
      for (const a of p.adviserSessionIds ?? []) {
        const owned = state.adviserProjects.get(a) ?? new Set()
        owned.add(id)
        state.adviserProjects.set(a, owned)
      }
    }
  }
  rebuildIndex()

  function adviserIds() {
    return [...(domain.global.get().adviserSessionIds ?? [])]
  }

  function roleOf(sessionId) {
    if (sessionId === undefined) return 'none'
    if (state.directorSessionId !== undefined && sessionId === state.directorSessionId) return 'director'
    if (state.adviserGlobal.has(sessionId)) return 'adviser'
    if (state.captainProjects.has(sessionId)) return 'captain'
    if (state.adviserProjects.has(sessionId)) return 'adviser'
    if (state.memberProjects.has(sessionId) && state.memberProjects.get(sessionId).size > 0) return 'executor'
    return 'none'
  }

  function adviserScopeOf(sessionId) {
    if (state.adviserGlobal.has(sessionId)) return 'global'
    const owned = state.adviserProjects.get(sessionId)
    if (owned && owned.size > 0) return [...owned][0]
    return null
  }

  const liveAgent = sessionId => ctx.agents.get(sessionId)

  // -------------------------------------------------------------------------
  // Permission model: mirror the harness sandbox modes and approval warnings.
  // read-only < workspace-write < danger-full-access.
  // -------------------------------------------------------------------------

  const MODE_RANK = { 'read-only': 0, 'workspace-write': 1, 'danger-full-access': 2 }

  function sandboxModeOf(agent) {
    const presets = ctx.get('permissionPresets')
    if (!presets) return 'danger-full-access'
    try {
      const name = presets.current(agent.session)
      const spec = presets.resolve(name)
      return spec && spec.sandbox ? spec.sandbox : 'danger-full-access'
    } catch {
      return 'danger-full-access'
    }
  }

  function requireMode(agent, min) {
    const mode = sandboxModeOf(agent)
    if ((MODE_RANK[mode] ?? -1) < (MODE_RANK[min] ?? 2)) {
      throw new Error(
        `this action requires "${min}" permission, but the current session mode is "${mode}". `
        + 'Ask the user to switch the permission preset before retrying.',
      )
    }
  }

  /** Ask the approval service before a critical (destructive) action. */
  async function approveCritical(exec, toolName, reason) {
    const approval = ctx.get('approval')
    if (!approval) return true
    const outcome = await approval.request({
      agent: exec.agent,
      toolName,
      reason,
      signal: exec.signal,
      displayReason: { en: reason, ru: reason },
    })
    return outcome === 'allowed-once'
  }

  function budgetFor(sessionId) {
    const role = roleOf(sessionId)
    const mult = { economy: 0.5, standard: 1, deep: 1.5 }[cfg.tokenStrategy] ?? 1
    if (role === 'executor') {
      return {
        attemptMs: (cfg.executorAttemptBudgetMinutes ?? 10) * 60000 * mult,
        sessionMs: (cfg.executorSessionBudgetMinutes ?? 120) * 60000 * mult,
      }
    }
    if (role === 'captain' || role === 'director' || role === 'adviser') {
      return {
        attemptMs: (cfg.captainAttemptBudgetMinutes ?? 20) * 60000 * mult,
        sessionMs: (cfg.captainSessionBudgetMinutes ?? 240) * 60000 * mult,
      }
    }
    return null
  }

  function steer(agent, text, summary) {
    try { agent.steer(notice(text, summary)) } catch { /* disposed */ }
  }
  function cancel(agent, reason) {
    try { agent.cancel({ kind: 'hook', reason }) } catch { /* disposed */ }
  }

  const resumedAgents = new Map() // sessionId -> AgentHandle (resumed for delivery)
  async function deliver(sessionId, text, liveOnly, contentExtra) {
    let agent = liveAgent(sessionId)
    let resumed = false
    if (!agent) {
      if (liveOnly) return { ok: false, reason: 'target session is not live' }
      try {
        const presets = ctx.get('agentPresets')
        const handle = await ctx.agents.resume({
          resumeSessionId: sessionId,
          ...(presets ? { setup: async (agentCtx, agent) => {
            try { await presets.mount(agentCtx, presets.presetForSession(agent.session) ?? undefined) } catch { /* preset unavailable */ }
          } } : {}),
        })
        agent = handle.agent
        resumedAgents.set(sessionId, handle)
        resumed = true
      } catch (error) {
        return { ok: false, reason: 'target session is not live and could not be resumed: ' + String(error) }
      }
    }
    let message
    if (Array.isArray(contentExtra) && contentExtra.length) {
      message = {
        id: `msg-${randomUUID()}`,
        role: 'user',
        content: [{ type: 'text', text: String(text ?? '') }, ...contentExtra],
        source: { kind: 'session-captain', form: 'relay' },
      }
    } else {
      message = relay(text)
    }
    try { agent.followup(message) } catch (error) { return { ok: false, reason: String(error) } }
    return { ok: true, sessionId, resumed }
  }
  ctx.effect(() => async () => {
    // Do NOT dispose resumed session handles on plugin unload: disposing kills
    // the session agent (turn/end reason=disposed) and the session vanishes
    // from the GUI. A live agent is reused through ctx.agents.get on next use.
    resumedAgents.clear()
  })

  const notifyThrottle = new Map() // target sessionId -> last push timestamp

  // ---- External chat channels: MAX and Telegram (configured in the plugin GUI) ----
  const channelLoops = new Map() // 'max' | 'tg' -> { stop }
  const channelAnswers = new Map() // sessionId -> accumulated assistant text
  const channelPending = new Map() // sessionId -> { channel, chatId } for the next idle answer

  function httpsJson(method, urlStr, headers, body) {
    return new Promise((resolve, reject) => {
      let url
      try { url = new URL(urlStr) } catch (e) { reject(e); return }
      const payload = body === undefined ? null : JSON.stringify(body)
      const req = https.request(url, {
        method,
        headers: {
          ...(headers ?? {}),
          ...(payload ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } : {}),
        },
        rejectUnauthorized: false,
        timeout: 60000,
      }, (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (c) => { data += c })
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            try { resolve(data ? JSON.parse(data) : {}) } catch { reject(new Error('bad JSON from channel')) }
          } else reject(new Error('HTTP ' + res.statusCode + ' ' + data.slice(0, 200)))
        })
      })
      req.on('error', reject)
      req.on('timeout', () => { req.destroy(new Error('channel request timeout')) })
      if (payload) req.write(payload)
      req.end()
    })
  }
  const sleep = (ms) => new Promise(r => setTimeout(r, ms))
  const parseIdList = (raw) => String(raw ?? '').split(/[,\s]+/).map(s => s.trim()).filter(Boolean)

  // ---- MAX media attachments: images, video, audio, files -----------------
  // DSH supports image blocks natively; generic files become FileBlocks (the model
  // gets a read-only path). DSH has no native audio/video block, so for audio and
  // video we transcribe with faster-whisper and attach video keyframes as images.
  const mediaScript = (() => {
    try { return fileURLToPath(new URL('./media_analyze.py', import.meta.url)) } catch { return '' }
  })()
  let mediaPython = ''
  for (const candidate of [
    String(cfg.mediaPython || '').trim(),
    String(process.env.DSH_MEDIA_PYTHON || '').trim(),
    mediaScript ? resolve(dirname(mediaScript), '..', '..', 'Maximus_AI_Assistent', '.venv-win', 'Scripts', 'python.exe') : '',
    'C:/Users/user/Downloads/WB_parser/Maximus_AI_Assistent/.venv-win/Scripts/python.exe',
  ]) {
    if (!candidate) continue
    try { if (existsSync(candidate)) { mediaPython = candidate; break } } catch { /* ignore */ }
  }
  mlog('media init', 'script', mediaScript, 'scriptExists', mediaScript ? existsSync(mediaScript) : false, 'python', mediaPython || '(missing)')

  function downloadMedia(urlStr, maxBytes) {
    return new Promise((resolveDownload, rejectDownload) => {
      let url
      try { url = new URL(String(urlStr)) } catch (e) { rejectDownload(new Error('неверная ссылка вложения')); return }
      if (url.protocol !== 'https:') { rejectDownload(new Error('ссылка вложения не https')); return }
      let settled = false
      const finish = (fn, value) => { if (!settled) { settled = true; fn(value) } }
      const req = https.request(url, {
        method: 'GET',
        headers: { 'user-agent': 'dsh-session-captain/max-media' },
        rejectUnauthorized: false,
        timeout: 60000,
      }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume()
          let next
          try { next = new URL(res.headers.location, url).href } catch (e) { finish(rejectDownload, new Error('неверный redirect')); return }
          downloadMedia(next, maxBytes).then(v => finish(resolveDownload, v), e => finish(rejectDownload, e))
          return
        }
        if (res.statusCode !== 200) { res.resume(); finish(rejectDownload, new Error('HTTP ' + res.statusCode + ' при скачивании вложения')); return }
        const announced = Number(res.headers['content-length'] || 0)
        if (announced && announced > maxBytes) {
          res.resume()
          finish(rejectDownload, new Error('файл ' + Math.round(announced / 1048576) + ' МБ больше лимита ' + Math.round(maxBytes / 1048576) + ' МБ'))
          return
        }
        const chunks = []
        let total = 0
        res.on('data', (chunk) => {
          total += chunk.length
          if (total > maxBytes) {
            req.destroy()
            finish(rejectDownload, new Error('файл больше лимита ' + Math.round(maxBytes / 1048576) + ' МБ'))
            return
          }
          chunks.push(chunk)
        })
        res.on('end', () => finish(resolveDownload, { data: Buffer.concat(chunks), contentType: String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase(), bytes: total }))
        res.on('error', (e) => finish(rejectDownload, e))
      })
      req.on('error', (e) => finish(rejectDownload, e))
      req.on('timeout', () => { req.destroy(); finish(rejectDownload, new Error('таймаут скачивания вложения')) })
      req.end()
    })
  }

  function sniffImageMediaType(buf) {
    if (!buf || buf.length < 4) return ''
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png'
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
    if (buf.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif'
    if (buf.length >= 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp'
    return ''
  }

  function guessExtension(contentType, fallback) {
    const ct = String(contentType || '').toLowerCase()
    if (ct.includes('jpeg')) return 'jpg'
    if (ct.includes('png')) return 'png'
    if (ct.includes('webp')) return 'webp'
    if (ct.includes('gif')) return 'gif'
    if (ct.includes('ogg') || ct.includes('opus')) return 'ogg'
    if (ct.includes('mpeg') || ct.includes('mp3')) return 'mp3'
    if (ct.includes('m4a')) return 'm4a'
    if (ct.includes('mp4')) return 'mp4'
    if (ct.includes('webm')) return 'webm'
    if (ct.includes('wav')) return 'wav'
    if (ct.includes('quicktime')) return 'mov'
    if (ct.includes('pdf')) return 'pdf'
    return fallback
  }

  function runMediaHelper(mediaPath, kind, frames) {
    return new Promise((resolveHelper) => {
      if (cfg.mediaEnabled === false) { resolveHelper({ ok: false, error: 'media disabled' }); return }
      if (!mediaPython) { resolveHelper({ ok: false, error: 'не найден Python для анализа медиа (настрой mediaPython)' }); return }
      if (!mediaScript || !existsSync(mediaScript)) { resolveHelper({ ok: false, error: 'не найден media_analyze.py' }); return }
      const args = [mediaScript, '--media', mediaPath, '--kind', kind]
      if (kind === 'video') args.push('--frames', String(frames))
      let proc
      try {
        proc = spawn(mediaPython, args, {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
        })
      } catch (e) { resolveHelper({ ok: false, error: 'spawn error: ' + String(e).slice(0, 300) }); return }
      let out = ''
      let err = ''
      let done = false
      const timer = setTimeout(() => {
        if (done) return
        try { proc.kill() } catch { /* ignore */ }
        mlog('media helper TIMEOUT', kind, mediaPath)
        done = true
        resolveHelper({ ok: false, error: 'анализ медиа занимает слишком долго (таймаут ' + Math.round(Number(cfg.mediaTimeoutSec) || 300) + ' c)' })
      }, Math.max(30000, (Number(cfg.mediaTimeoutSec) || 300) * 1000))
      const finish = (obj) => {
        if (done) return
        done = true
        clearTimeout(timer)
        resolveHelper(obj)
      }
      proc.stdout.on('data', (d) => { out += d.toString('utf8') })
      proc.stderr.on('data', (d) => { err = (err + d.toString('utf8')).slice(-20000) })
      proc.on('error', (e) => finish({ ok: false, error: 'spawn: ' + e.message }))
      proc.on('close', (code) => {
        let parsed = null
        for (const line of out.split(/\r?\n/)) {
          if (line.trim().startsWith('{')) { try { parsed = JSON.parse(line) } catch { /* not the JSON line */ } }
        }
        if (!parsed) parsed = { ok: false, error: 'media helper exit ' + code + ': ' + ((err || out).slice(-600) || 'no output') }
        if (parsed.ok !== true) { parsed.stderr = (err || '').slice(-600); mlog('media helper failed', kind, 'code', code, parsed.error || '', parsed.stderr || '') }
        finish(parsed)
      })
    })
  }

  // MAX forwards keep the original text/attachments in link.message (body is
  // empty). Replies also carry link.message, but we only inherit attachments
  // for forwards so replying to an old photo doesn't resend it unexpectedly.
  function maxMessageParts(msg) {
    let text = String(msg?.body?.text ?? '').trim()
    let atts = Array.isArray(msg?.body?.attachments) ? msg.body.attachments : []
    const linked = msg?.link?.type === 'forward' ? msg.link.message : null
    if (linked) {
      if (!text && linked.text) text = String(linked.text).trim()
      if (!atts.length && Array.isArray(linked.attachments)) atts = linked.attachments
    }
    return { text, atts }
  }

  async function buildMaxContent(msg, token) {
    const { text, atts } = maxMessageParts(msg)
    if (!atts.length) return text ? { text, blocks: [] } : null
    const blocks = []
    const notes = []
    let n = 0
    const maxBytes = Math.max(1, Number(cfg.maxMediaMb) || 50) * 1024 * 1024
    const maxFrames = Math.max(0, Math.min(8, Number(cfg.maxMediaFrames) || 4))
    const maxVideoSec = Math.max(1, Number(cfg.maxVideoSec) || 300)
    const store = ctx.get('attachments')
    const canStore = store && typeof store.saveImage === 'function' && typeof store.saveFile === 'function'

    for (const a of atts) {
      n += 1
      const type = String(a?.type || '')
      const payload = a?.payload || {}
      try {
        if (type === 'image') {
          if (!payload.url) throw new Error('нет ссылки на изображение')
          if (!canStore) throw new Error('сервис вложений DSH недоступен')
          const dl = await downloadMedia(payload.url, maxBytes)
          const mt = sniffImageMediaType(dl.data) || dl.contentType
          if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mt)) throw new Error('формат изображения ' + (mt || '?') + ' не поддержан')
          const ext = mt === 'image/jpeg' ? 'jpg' : mt.split('/')[1]
          const ref = await store.saveImage({ data: dl.data, mediaType: mt, name: 'max-photo-' + n + '.' + ext })
          blocks.push({ type: 'image', attachment: ref })
          notes.push('📷 Фото ' + n + ' из MAX (' + ref.width + '×' + ref.height + ') — смотри вложение.')
          mlog('max image ok', n, mt, ref.bytes, ref.width + 'x' + ref.height)
          continue
        }
        if (type === 'audio') {
          let transcript = String(a.transcription ?? '').trim()
          const gotFromMax = Boolean(transcript)
          let dl = null
          if (payload.url) {
            dl = await downloadMedia(payload.url, maxBytes)
            if (canStore) {
              const ext = guessExtension(dl.contentType, 'ogg')
              const fileRef = await store.saveFile({ data: dl.data, name: 'max-audio-' + n + '.' + ext })
              blocks.push({ type: 'file', attachment: fileRef })
            }
          }
          if (!transcript && dl && cfg.mediaEnabled !== false) {
            const dir = await mkdtemp(join(tmpdir(), 'dsh-max-audio-'))
            try {
              const p = join(dir, 'input.' + guessExtension(dl.contentType, 'ogg'))
              await writeFile(p, dl.data)
              const r = await runMediaHelper(p, 'audio', 0)
              if (r.ok) transcript = String(r.transcript || '').trim()
              else notes.push('⚠️ Аудио не расшифровано: ' + String(r.error || 'ошибка').slice(0, 200))
            } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}) }
          }
          if (transcript) notes.push('🎤 Аудиосообщение из MAX' + (gotFromMax ? ' (расшифровка MAX)' : '') + '. Расшифровка: ' + transcript)
          else notes.push('🎤 Аудиосообщение из MAX — расшифровать не удалось' + (dl ? '.' : ' (нет ссылки на файл).'))
          continue
        }
        if (type === 'video') {
          const vtok = String(payload.token || '')
          let detail = {}
          if (vtok) {
            try { detail = await httpsJson('GET', 'https://platform-api2.max.ru/videos/' + encodeURIComponent(vtok), { Authorization: token }) || {} }
            catch (e) { mlog('max video details err', String(e)) }
          }
          const vd = detail.video || detail
          const vurls = vd.urls || {}
          const vurl = vurls.mp4_480 || vurls.mp4_360 || vurls.mp4_720 || vurls.mp4_240 || vurls.mp4_144 || vurls.mp4_1080 || vurls.hls || payload.url || ''
          if (!vurl) throw new Error('нет ссылки на видео')
          // MAX returns `duration` in seconds on the attachment (7), but the
          // /videos/{token} detail currently reports milliseconds (7000).
          // Prefer the attachment value; normalize the detail when it is not
          // an obvious seconds value.
          let vdur = Number(a.duration ?? 0) || 0
          if (!vdur) {
            const dd = Number(vd.duration ?? 0) || 0
            vdur = dd > 1000 ? dd / 1000 : dd
          }
          mlog('MAX video meta', 'attDur', a.duration, 'detailDur', vd.duration, 'chosen', vdur)
          if (vdur > maxVideoSec) throw new Error('видео ' + Math.round(vdur) + ' c длиннее лимита ' + maxVideoSec + ' c')
          const dl = await downloadMedia(vurl, maxBytes)
          if (canStore) {
            const ext = guessExtension(dl.contentType, 'mp4')
            const fileRef = await store.saveFile({ data: dl.data, name: 'max-video-' + n + '.' + ext })
            blocks.push({ type: 'file', attachment: fileRef })
          }
          let tr = ''
          let frames = []
          let frameWarn = ''
          let realDur = vdur
          if (cfg.mediaEnabled !== false) {
            const dir = await mkdtemp(join(tmpdir(), 'dsh-max-video-'))
            try {
              const p = join(dir, 'input.' + guessExtension(dl.contentType, 'mp4'))
              await writeFile(p, dl.data)
              const r = await runMediaHelper(p, 'video', maxFrames)
              if (r.ok) {
                tr = String(r.transcript || '').trim()
                frames = Array.isArray(r.frames) ? r.frames : []
                frameWarn = Array.isArray(r.warnings) ? r.warnings.join('; ') : ''
                realDur = Number(r.duration || vdur || 0) || 0
                let idx = 0
                for (const f of frames) {
                  if (!f?.path || !canStore) continue
                  try {
                    const b = await readFile(f.path)
                    const ref = await store.saveImage({ data: b, mediaType: 'image/jpeg', name: 'max-video-' + n + '-frame-' + (idx + 1) + '.jpg' })
                    blocks.push({ type: 'image', attachment: ref })
                    idx += 1
                  } catch (e) { mlog('video frame save err', String(e)) }
                }
                notes.push('🎬 Видео ' + n + ' из MAX' + (realDur ? ' (' + Math.round(realDur) + ' c)' : '') + '. ' +
                  (tr ? 'Расшифровка звука: ' + tr : 'Звук отсутствует или не распознан.') +
                  (idx ? ' Ниже ' + idx + ' кадр(ов) видео.' : ''))
              } else {
                notes.push('🎬 Видео ' + n + ' из MAX — не удалось разобрать: ' + String(r.error || 'ошибка').slice(0, 200))
              }
            } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}) }
          }
          if (!canStore) notes.push('🎬 Видео ' + n + ' из MAX — сервис вложений DSH недоступен.')
          continue
        }
        if (type === 'file') {
          if (!payload.url) throw new Error('нет ссылки на файл')
          if (!canStore) throw new Error('сервис вложений DSH недоступен')
          const dl = await downloadMedia(payload.url, maxBytes)
          const fname = String(a.filename || ('max-file-' + n)).slice(0, 200)
          const ref = await store.saveFile({ data: dl.data, name: fname })
          blocks.push({ type: 'file', attachment: ref })
          notes.push('📎 Файл из MAX: ' + fname + ' (' + (a.size ?? dl.data.length) + ' байт).')
          continue
        }
        notes.push('📎 Вложение MAX типа ' + (type || '?') + ' пока не обрабатывается.')
      } catch (e) {
        mlog('max attachment error', type, n, String(e).slice(0, 500))
        notes.push('⚠️ Не удалось обработать вложение ' + type + ' №' + n + ': ' + String(e && e.message ? e.message : e).slice(0, 220))
      }
    }
    if (!notes.length && !blocks.length) return text ? { text, blocks: [] } : null
    return { text: [text, ...notes].filter(Boolean).join('\n\n'), blocks }
  }

  // ---- MAX voice replies: Silero TTS (xenia) -> OGG/Opus -> MAX audio -----
  // The answer is voiced only when the incoming MAX message carried an audio
  // attachment or explicitly asked to voice it; the text reply is always sent.
  // Everything here is best-effort: failures are logged and never break the
  // text channel.
  const VOICE_FEMALE = new Set(['baya', 'kseniya', 'xenia'])
  const VOICE_LOG = join(tmpdir(), 'session-captain-voice.log')
  function vlog(...args) {
    try { appendFileSync(VOICE_LOG, new Date().toISOString() + ' ' + args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ') + '\n') } catch { /* ignore */ }
  }
  // True when the incoming message was an audio attachment or asked to voice.
  function maxWantsVoice(text, atts) {
    try {
      if (Array.isArray(atts) && atts.some(a => String(a?.type || '') === 'audio')) return true
      return /(?:^|[^\p{L}])(?:озвучь|озвучьте|скажи\s+вслух|скажите\s+вслух)(?=$|[^\p{L}])/iu.test(String(text || ''))
    } catch { return false }
  }
  // ---- Russian pronunciation helpers for voice replies --------------------
  // Dictionary: Latin/technical terms -> Russian phonetic spelling. It runs
  // before markdown cleanup so snake_case / kebab-case identifiers stay whole;
  // unknown words go through an English-like phonetic transliteration instead
  // of letter-by-letter "Cyrillic" reading.
  const VOICE_TERMS = [
    // Domains, brands, identifiers from captain statuses (longest first).
    [/\bDelorascenter\.ru\b/gi, 'Делорасцентр точка ру'],
    [/\bColabear-opt\.ru\b/gi, 'Колабеар опт точка ру'],
    [/Deloras-?контекст/giu, 'Делорас контекст'],
    [/Яндекс\.Директ/giu, 'Яндекс Директ'],
    [/\bDelorascenter\b/gi, 'Делорасцентр'],
    [/\bColabear\b/gi, 'Колабеар'],
    [/\bDaniland\b/gi, 'Данилэнд'],
    [/\bMPFOR\b/gi, 'Эм-Пи-Фор'],
    [/\bwb[-_ ]?analytics\b/gi, 'вэ-бэ аналитикс'],
    [/\bvm_backup_watch\b/gi, 'ви-эм бэкап вотч'],
    [/\bwb_supply_ui\b/gi, 'вэ-бэ саплай ю-ай'],
    [/\bincoming_ui\b/gi, 'инкаминг ю-ай'],
    [/\bauto[-_ ]?release(?:\.py)?\b/gi, 'авто-релиз'],
    [/\blocal[-_ ]?lvm\b/gi, 'локал эл-ви-эм'],
    [/\bpve[-_ ]?backup\b/gi, 'пэ-вэ-е бэкап'],
    [/\bmeta[-_ ]?externalagent\b/gi, 'мета экстернал-эйджент'],
    [/\bW10SQL\b/gi, 'виндовс десять эс-ку-эл'],
    [/\bPI[-_ ]?XLSX\b/gi, 'пи-ай, эксель'],
    [/\bXLSX\b/gi, 'эксель'],
    [/этапы\s+2\s*[–—-]\s*5/giu, 'этапы со второго по пятый'],
    [/КриптоПро/giu, 'Крипто Про'],
    [/(?<![\p{L}])прод(?![\p{L}])/giu, 'продакшн'],
    [/\bPI\b/g, 'пи-ай'],
    [/\bA\/B\b/gi, 'эй-би'],
    [/\bOGE\b/g, 'ОГЭ'],
    [/(?<![\p{L}\d])1С(?![\p{L}\d])/giu, 'один эс'],
    [/\bProxmox\s*VE\b/gi, 'Проксмокс вэ-е'],
    [/\bProxmox\b/gi, 'Проксмокс'],
    [/\bHTTPS\b/gi, 'эйч-ти-ти-пи-эс'],
    [/\bHTTP\b/gi, 'эйч-ти-ти-пи'],
    [/\bAPI\b/gi, 'апи'],
    [/\bURL\b/gi, 'ю-эр-эл'],
    [/\bJSON\b/gi, 'джейсон'],
    [/\bHTML\b/gi, 'эйч-ти-эм-эл'],
    [/\bCSS\b/gi, 'си-эс-эс'],
    [/\bSQL\b/gi, 'эс-ку-эл'],
    [/\bTTS\b/gi, 'ти-ти-эс'],
    [/\bLLM\b/gi, 'эл-эл-эм'],
    [/\bAI\b/g, 'эй-ай'],
    [/\bCPU\b/gi, 'си-пи-ю'],
    [/\bGPU\b/gi, 'джи-пи-ю'],
    [/апгрейд\s+RAM\b/gi, 'апгрейд оперативной памяти'],
    [/\bRAM\b/gi, 'оперативная память'],
    [/\bSSD\b/gi, 'эс-эс-ди'],
    [/\bHDD\b/gi, 'эйч-ди-ди'],
    [/\bUSB\b/gi, 'ю-эс-би'],
    [/\bSSH\b/gi, 'эс-эс-эйч'],
    [/\bVPN\b/gi, 'вэ-пэ-эн'],
    [/\bDNS\b/gi, 'ди-эн-эс'],
    [/\bDHCP\b/gi, 'ди-эйч-си-пи'],
    [/\bIPv4\b/gi, 'ай-пи-вэ-четыре'],
    [/\bIPv6\b/gi, 'ай-пи-вэ-шесть'],
    [/\bIP\b/g, 'ай-пи'],
    [/\bID\b/g, 'ай-ди'],
    [/\bDSH\b/gi, 'Ди-Эс-Эйч'],
    [/\bMAX\b/gi, 'Макс'],
    [/\bWB\b/g, 'вэ-бэ'],
    [/\bPVE\b/g, 'пэ-вэ-е'],
    [/\bVM\b/g, 'ви-эм'],
    [/\bPR\b/g, 'пи-ар'],
    [/\bUI\b/g, 'ю-ай'],
    [/\bSHA\b/gi, 'хеш'],
    [/\bNode\.js\b/gi, 'ноуд-джи-эс'],
    [/\bJavaScript\b/gi, 'джаваскрипт'],
    [/\bTypeScript\b/gi, 'тайпскрипт'],
    [/\bPython\b/gi, 'Питон'],
    [/\bWindows\b/gi, 'Виндоус'],
    [/\bLinux\b/gi, 'Линукс'],
    [/\bDocker\b/gi, 'Докер'],
    [/\bKubernetes\b/gi, 'Кубернетес'],
    [/\bGitHub\b/gi, 'Гитхаб'],
    [/\bTelegram\b/gi, 'Телеграм'],
    [/\bYouTube\b/gi, 'Ютуб'],
    [/\bRUTUBE\b/gi, 'Рутуб'],
    [/\bWildberries\b/gi, 'Вайлдберриз'],
    [/\bYandex\b/gi, 'Яндекс'],
    [/\bDeepSeek\b/gi, 'ДипСик'],
    [/\bHarness\b/gi, 'харнесс'],
    [/\bSilero\b/gi, 'Сильеро'],
    [/\bnpm\b/gi, 'эн-пи-эм'],
    [/\bpnpm\b/gi, 'пи-эн-пи-эм'],
    [/\bnginx\b/gi, 'энжинкс'],
    [/\bReact\b/gi, 'Реакт'],
    [/\bMeta\b/gi, 'Мета'],
    [/\bretention\b/gi, 'ритеншн'],
    [/\bprune\b/gi, 'прун'],
    [/\bstaging\b/gi, 'стейджинг'],
    [/\brelease\b/gi, 'релиз'],
    [/\bbackup\b/gi, 'бэкап'],
    [/\bhealth\b/gi, 'хэлс'],
    [/\brunning\b/gi, 'в работе'],
    [/\bload\b/gi, 'лоуд'],
    [/\bincoming\b/gi, 'инкаминг'],
    [/\bsupply\b/gi, 'саплай'],
    [/\bwatch\b/gi, 'вотч'],
    [/\bauto\b/gi, 'авто'],
    [/\bOK\b/gi, 'окей'],
    [/\bsha\b/gi, 'хеш'],
    [/\.js\b/gi, ' джи-эс'],
    [/\.py\b/gi, ' пи-ай'],
    [/\.json\b/gi, ' джейсон'],
    [/\.md\b/gi, ' эм-ди'],
  ]
  // Latin letter names (for unknown ALL-CAPS acronyms).
  const VOICE_LETTERS = {
    a: 'эй', b: 'би', c: 'си', d: 'ди', e: 'и', f: 'эф', g: 'джи', h: 'эйч',
    i: 'ай', j: 'джей', k: 'кей', l: 'эл', m: 'эм', n: 'эн', o: 'оу', p: 'пи',
    q: 'кью', r: 'ар', s: 'эс', t: 'ти', u: 'ю', v: 'ви', w: 'дабл-ю', x: 'экс',
    y: 'уай', z: 'зэд',
  }
  // English-like digraphs -> Russian sounds for words not in the dictionary.
  const VOICE_EN_DIGRAPHS = [
    ['tion', 'шн'], ['sion', 'жн'], ['ture', 'чер'], ['cial', 'шал'], ['igh', 'ай'],
    ['tch', 'ч'], ['sch', 'ш'], ['dge', 'дж'], ['kn', 'н'], ['wr', 'р'], ['wh', 'в'],
    ['ph', 'ф'], ['sh', 'ш'], ['ch', 'ч'], ['th', 'с'], ['ck', 'к'], ['qu', 'кв'],
    ['gh', ''], ['ee', 'и'], ['ea', 'и'], ['oo', 'у'], ['ou', 'ау'], ['ow', 'оу'],
    ['ai', 'эй'], ['ay', 'эй'], ['ei', 'ей'], ['ey', 'ей'], ['oa', 'оу'], ['au', 'о'],
    ['aw', 'о'], ['ew', 'ью'], ['ue', 'ю'],
  ]
  const VOICE_EN_CHARS = {
    a: 'а', b: 'б', c: 'к', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'х', i: 'и',
    j: 'дж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'к', r: 'р',
    s: 'с', t: 'т', u: 'а', v: 'в', w: 'в', x: 'кс', y: 'и', z: 'з',
  }
  function voiceSpellLetters(word) {
    return String(word).toLowerCase().split('').map(ch => VOICE_LETTERS[ch] || ch).join('-')
  }
  function voiceEnglishToRussian(word) {
    let w = String(word).toLowerCase()
    if (w.length > 3) {
      for (const [pat, repl] of VOICE_EN_DIGRAPHS) w = w.split(pat).join(repl)
      w = w.replace(/e$/, '')
    }
    return w.split('').map(ch => VOICE_EN_CHARS[ch] || ch).join('')
  }
  function voicePronounceLatinToken(token) {
    let raw = String(token || '')
    // crudely split camelCase: webhookUrl -> webhook Url
    raw = raw.replace(/([a-z])([A-Z])/g, '$1 $2')
    return raw.split(/[\s_-]+/).filter(Boolean).map((part) => {
      if (!/[A-Za-z]/.test(part)) return part
      const letters = part.replace(/[^A-Za-z]/g, '')
      if (/[0-9]/.test(part)) {
        // e.g. v5 / h264: read known letters, keep digits for number expansion
        return part.replace(/[A-Za-z]+/g, (run) => {
          if (run.length <= 6 && run === run.toUpperCase()) return voiceSpellLetters(run)
          return voiceEnglishToRussian(run)
        })
      }
      if (letters.length >= 2 && letters.length <= 6 && letters === letters.toUpperCase()) return voiceSpellLetters(letters)
      return voiceEnglishToRussian(letters)
    }).join(' ').replace(/\s+/g, ' ').trim()
  }

  // Russian cardinal numerals for TTS (digits are read unreliably by Silero).
  const RU_ONES = ['ноль', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать']
  const RU_TENS = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто']
  const RU_HUNDREDS = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот']
  const RU_MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
  function ruPlural(n, one, few, many) {
    const m = Math.abs(Number(n)) % 100
    if (m >= 11 && m <= 14) return many
    const last = m % 10
    if (last === 1) return one
    if (last >= 2 && last <= 4) return few
    return many
  }
  function ruOnes(n, feminine) {
    if (feminine && n === 1) return 'одна'
    if (feminine && n === 2) return 'две'
    return RU_ONES[n]
  }
  function ruTriple(n, feminine) {
    const parts = []
    const h = Math.floor(n / 100)
    const rest = n % 100
    if (h) parts.push(RU_HUNDREDS[h])
    if (rest >= 20) {
      parts.push(RU_TENS[Math.floor(rest / 10)])
      if (rest % 10) parts.push(ruOnes(rest % 10, feminine))
    } else if (rest > 0) parts.push(ruOnes(rest, feminine))
    return parts.join(' ')
  }
  function ruCardinal(n, feminine) {
    n = Math.floor(Math.abs(Number(n) || 0))
    if (n === 0) return 'ноль'
    const parts = []
    const millions = Math.floor(n / 1000000)
    const thousands = Math.floor((n % 1000000) / 1000)
    const rest = n % 1000
    if (millions) parts.push(ruTriple(millions, false) + ' ' + ruPlural(millions, 'миллион', 'миллиона', 'миллионов'))
    if (thousands) parts.push(ruTriple(thousands, true) + ' ' + ruPlural(thousands, 'тысяча', 'тысячи', 'тысяч'))
    if (rest) parts.push(ruTriple(rest, !!feminine))
    return parts.join(' ')
  }
  function ruFraction(digits) {
    const len = digits.length
    const n = parseInt(digits, 10)
    const forms = [['', ''], ['десятая', 'десятых'], ['сотая', 'сотых'], ['тысячная', 'тысячных'], ['десятитысячная', 'десятитысячных'], ['стотысячная', 'стотысячных'], ['миллионная', 'миллионных']]
    const pair = forms[Math.min(len, 6)]
    const word = n === 1 ? 'одна' : ruCardinal(n, true)
    const singular = n % 10 === 1 && n % 100 !== 11
    return word + ' ' + (singular ? pair[0] : pair[1])
  }
  function ruTime(h, m) {
    const hh = Number(h), mm = Number(m)
    let out = ruCardinal(hh) + ' ' + ruPlural(hh, 'час', 'часа', 'часов')
    if (mm > 0) out += ' ' + ruCardinal(mm, true) + ' ' + ruPlural(mm, 'минута', 'минуты', 'минут')
    return out
  }
  function voicePercent(raw) {
    const t = String(raw).replace(',', '.')
    if (t.includes('.')) {
      const [a, b] = t.split('.')
      const n = parseInt(a, 10)
      return ruCardinal(n, true) + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'целая' : 'целых') + ' ' + ruFraction(b) + ' процента'
    }
    const n = Number(t)
    return ruCardinal(n) + ' ' + ruPlural(n, 'процент', 'процента', 'процентов')
  }
  function voiceQuantity(raw, forms) {
    const t = String(raw).replace(',', '.')
    if (t.includes('.')) {
      const [a, b] = t.split('.')
      const n = parseInt(a, 10)
      return ruCardinal(n, true) + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'целая' : 'целых') + ' ' + ruFraction(b) + ' ' + forms[1]
    }
    const n = Number(t)
    return ruCardinal(n) + ' ' + ruPlural(n, forms[0], forms[1], forms[2])
  }
  function voiceNumbers(s) {
    // decimals: 55,6 -> «пятьдесят пять целых шесть десятых»
    s = s.replace(/(\d+),(\d+)(?!\d)/g, (m, a, b) => {
      const n = parseInt(a, 10)
      const whole = ruCardinal(n, true) + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'целая' : 'целых')
      return whole + ' ' + ruFraction(b)
    })
    // time: 13:25 -> «тринадцать часов двадцать пять минут»
    s = s.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, (m, h, mm) => ruTime(h, mm))
    // dates: 26.12 -> «двадцать шесть декабря»
    s = s.replace(/(?<![A-Za-zА-Яа-яЁё0-9.])(\d{1,2})\.(\d{1,2})(?![\d.])/g, (m, d, mo) => {
      const day = Number(d), month = Number(mo)
      if (day < 1 || day > 31 || month < 1 || month > 12) return m
      return ruCardinal(day) + ' ' + RU_MONTHS_GEN[month - 1]
    })
    // integers (leading zeros are read digit by digit: 030 -> «ноль три ноль»)
    s = s.replace(/\d+/g, (d) => {
      if (d.length > 1 && d[0] === '0') return d.split('').map(ch => RU_ONES[Number(ch)]).join(' ')
      const n = Number(d)
      if (!Number.isFinite(n) || n > 999999999) return d.split('').join(' ')
      return ruCardinal(n)
    })
    return s
  }

  // Clean markdown, pronounce identifiers/terms/numbers and keep block
  // structure: blank line = paragraph pause, single newline = item pause.
  function normalizeVoiceText(raw) {
    let s = String(raw ?? '').replace(/\r\n?/g, '\n')
    if (!s.trim()) return ''
    // Fenced code: long/code blocks are not read, short inline snippets stay.
    s = s.replace(/```[^\n`]*\n?([\s\S]*?)```/g, (m, code) => {
      const c = String(code).trim()
      if (!c) return ' '
      if (c.length > 80 || c.includes('\n')) return ' фрагмент кода '
      return ' ' + c + ' '
    })
    s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, ' ')
    s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    s = s.replace(/https?:\/\/[^\s<>()]+/gi, ' ссылка ')
    s = s.replace(/\bwww\.[^\s<>()]+/gi, ' сайт ')
    s = s.replace(/\b[A-Za-z]:\\[^\s<>"]+/g, ' путь к файлу ')
    s = s.replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, ' почта ')
    // UUIDs, sha+hash, long hex hashes and long mixed IDs -> words, not letters.
    s = s.replace(/\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g, ' идентификатор ')
    s = s.replace(/\bsha(?:\s*[:#-]?\s*)?([0-9a-f]{6,64})\b/gi, ' хеш ')
    s = s.replace(/\b(?=[0-9a-fA-F]{6,}\b)(?=[0-9a-fA-F]*[a-fA-F])(?=[0-9a-fA-F]*\d)[0-9a-fA-F]+\b/g, ' хеш ')
    s = s.replace(/\b(?=[A-Za-z0-9_-]{12,}\b)(?=[A-Za-z0-9_-]*[A-Za-z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]+\b/g, ' идентификатор ')
    // Symbols that carry meaning -> spoken words.
    s = s.replace(/\s*(?:→|⇒|->|=>)\s*/g, ' дальше ')
    s = s.replace(/[≈~]/g, ' примерно ')
    s = s.replace(/[×✕]/g, ' на ')
    s = s.replace(/₽/g, ' рублей ')
    s = s.replace(/€/g, ' евро ')
    s = s.replace(/\$/g, ' долларов ')
    s = s.replace(/№\s*/g, ' номер ')
    s = s.replace(/#\s*(\d+)/g, ' номер $1 ')
    s = s.replace(/\s*&\s*/g, ' и ')
    s = s.replace(/\s*\+\s*/g, ' плюс ')
    s = s.replace(/\s*=\s*/g, ' равно ')
    s = s.replace(/(\d+(?:[.,]\d+)?)\s*%/g, (m, num) => ' ' + voicePercent(num) + ' ')
    s = s.replace(/%/g, ' процентов ')
    // Dictionary: whole identifiers first, then common words.
    for (const [re, to] of VOICE_TERMS) s = s.replace(re, to)
    // Generic domains: Delorascenter.ru etc.
    s = s.replace(/\b(?:[A-Za-z0-9-]+\.)+(?:ru|su|com|net|org|io|dev|ai|me|pro|site|online|store|info|biz|tech)\b/gi, (m) => {
      const parts = m.split('.')
      const tld = parts.pop().toLowerCase()
      const tldRu = { ru: 'ру', su: 'су', com: 'ком', net: 'нет', org: 'орг', io: 'ио', dev: 'дев', ai: 'эй-ай', me: 'ми', pro: 'про', site: 'сайт', online: 'онлайн', store: 'стор', info: 'инфо', biz: 'биз', tech: 'тек' }[tld] || tld
      return parts.map(p => voicePronounceLatinToken(p)).join(' ') + ' точка ' + tldRu
    })
    // Cyrillic abbreviations and units that Silero reads as a single word.
    s = s.replace(/(?<![\p{L}])ВМ(?![\p{L}])/gu, 'виртуальных машин')
    s = s.replace(/(?<![\p{L}])ИИ(?![\p{L}])/gu, 'искусственный интеллект')
    s = s.replace(/(\d+(?:[.,]\d+)?)\s*(ГиБ|ГБ|ТБ|МБ|КБ)(?![\p{L}])/giu, (m, num, unit) => {
      const u = unit.toLowerCase()
      const forms = u === 'тб' ? ['терабайт', 'терабайта', 'терабайт']
        : u === 'мб' ? ['мегабайт', 'мегабайта', 'мегабайт']
        : u === 'кб' ? ['килобайт', 'килобайта', 'килобайт']
        : ['гигабайт', 'гигабайта', 'гигабайт']
      return ' ' + voiceQuantity(num, forms) + ' '
    })
    s = s.replace(/(?<![\p{L}])ГиБ(?![\p{L}])/giu, 'гигабайт')
    s = s.replace(/(?<![\p{L}])ГБ(?![\p{L}])/giu, 'гигабайт')
    s = s.replace(/(?<![\p{L}])ТБ(?![\p{L}])/giu, 'терабайт')
    s = s.replace(/(?<![\p{L}])МБ(?![\p{L}])/giu, 'мегабайт')
    s = s.replace(/(?<![\p{L}])КБ(?![\p{L}])/giu, 'килобайт')
    s = s.replace(/(?<![\d.,])(\d+(?:,\d+)?)\s*с(?=[\s,.;:)]|$)/giu, '$1 секунд')
    // Any Latin token left: snake/kebab words -> Russian phonetic spelling.
    s = s.replace(/[A-Za-z][A-Za-z0-9]*(?:(?:_|-)[A-Za-z0-9]+)*/g, (tok) => voicePronounceLatinToken(tok))
    // Slashes between words -> «и» (after the dictionary handled A/B, URLs...).
    s = s.replace(/\s*\/\s*/g, (m, offset, str) => {
      const before = str[offset - 1] || '', after = str[offset + m.length] || ''
      return /[\p{L}\d]/u.test(before) && /[\p{L}\d]/u.test(after) ? ' и ' : ' '
    })
    // Markdown markup (keep newlines and blank lines).
    s = s.replace(/^[ \t]{0,3}#{1,6}[ \t]*/gm, '')
    s = s.replace(/^[ \t]*>[ \t]?/gm, '')
    s = s.replace(/^[ \t]*[-*+][ \t]+/gm, '')
    s = s.replace(/^[ \t]{0,3}(?:\*\*|__)(?=\S)/gm, '')
    s = s.replace(/\*\*|__|~~/g, ' ')
    s = s.replace(/[*`]/g, ' ')
    s = s.replace(/_/g, ' ')
    s = s.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ' ')
    s = s.replace(/[•·●▪◦]/g, ' ')
    // Numbers last (after #/units/dictionary replacements).
    s = s.replace(/\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g, '$1 точка $2 точка $3 точка $4')
    s = voiceNumbers(s)
    // Per-line punctuation cleanup, preserving blank lines as paragraph breaks.
    const lines = []
    for (const rawLine of s.split('\n')) {
      let line = rawLine.replace(/[ \t]+/g, ' ').trim()
      if (!line) { if (lines.length && lines[lines.length - 1] !== '') lines.push(''); continue }
      line = line.replace(/^[–—-]\s+/, '')
      line = line.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')')
      line = line.replace(/\(\s*\)/g, '')
      line = line.replace(/\s*[–—]\s*/g, ' — ')
      line = line.replace(/\s+([,.;:!?])/g, '$1')
      line = line.replace(/([,.!?;:])(?=[\p{L}\p{N}«(])/gu, '$1 ')
      line = line.replace(/\.{3,}/g, '…')
      line = line.replace(/([:;,])\s*\.\s*$/g, '$1')
      line = line.replace(/\s{2,}/g, ' ').trim()
      if (!line) continue
      if (!/[.!?…:;]$/.test(line)) line += '.'
      lines.push(line)
    }
    let out = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
    const max = Math.max(200, Math.min(6000, Number(cfg.voiceMaxChars) || 4000))
    if (out.length > max) {
      const cut = out.slice(0, max)
      const boundary = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '), cut.lastIndexOf('\n'))
      out = (boundary > max * 0.6 ? cut.slice(0, boundary + 1) : cut).trim()
    }
    return out
  }

  // Run max_voice.py: Silero xenia -> WAV 48k -> OGG/Opus (WAV is kept as fallback).
  function runVoiceHelper(text) {
    return new Promise((resolveVoice) => {
      let dir = ''
      let settled = false
      const finish = (obj) => { if (!settled) { settled = true; resolveVoice({ dir, ...obj }) } }
      try {
        const model = String(cfg.voiceTtsModel || '').trim()
        const script = String(cfg.voiceTtsScript || '').trim() || (mediaScript ? join(dirname(mediaScript), 'max_voice.py') : '')
        if (!mediaPython) { finish({ ok: false, error: 'не найден Python (mediaPython)' }); return }
        if (!script || !existsSync(script)) { finish({ ok: false, error: 'не найден max_voice.py' }); return }
        if (!model || !existsSync(model)) { finish({ ok: false, error: 'не найдена модель TTS: ' + model }); return }
        mkdtemp(join(tmpdir(), 'dsh-max-voice-')).then((d) => {
          dir = d
          const textPath = join(d, 'text.txt')
          const wavPath = join(d, 'reply.wav')
          const oggPath = join(d, 'reply.ogg')
          writeFile(textPath, text, 'utf8').then(() => {
            let speaker = String(cfg.voiceTtsVoice || 'xenia').trim().toLowerCase()
            if (!VOICE_FEMALE.has(speaker)) speaker = 'xenia'
            let tempo = Number(cfg.voiceTtsTempo)
            if (!Number.isFinite(tempo) || tempo <= 0) tempo = 0.9
            tempo = Math.max(0.25, Math.min(1.5, tempo))
            let proc
            try {
              proc = spawn(mediaPython, ['-u', script, '--text-file', textPath, '--out', oggPath, '--wav', wavPath, '--model', model, '--speaker', speaker, '--tempo', String(tempo)], {
                windowsHide: true,
                stdio: ['ignore', 'pipe', 'pipe'],
                env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', PYTHONUNBUFFERED: '1' },
              })
            } catch (e) { finish({ ok: false, error: 'spawn: ' + String(e).slice(0, 300) }); return }
            let out = ''
            let err = ''
            const timeoutMs = Math.max(30000, (Number(cfg.voiceTtsTimeoutSec) || 300) * 1000)
            const timer = setTimeout(() => {
              try { proc.kill() } catch { /* ignore */ }
              finish({ ok: false, error: 'TTS timeout ' + Math.round(timeoutMs / 1000) + ' c' })
            }, timeoutMs)
            timer.unref?.()
            proc.stdout.on('data', (d) => { out += d.toString('utf8') })
            proc.stderr.on('data', (d) => { err = (err + d.toString('utf8')).slice(-4000) })
            proc.on('error', (e) => { clearTimeout(timer); finish({ ok: false, error: 'spawn: ' + e.message }) })
            proc.on('close', (code) => {
              clearTimeout(timer)
              let parsed = null
              for (const line of out.split(/\r?\n/)) {
                if (line.trim().startsWith('{')) { try { parsed = JSON.parse(line) } catch { /* not the JSON line */ } }
              }
              if (!parsed) { finish({ ok: false, error: 'voice helper exit ' + code + ': ' + ((err || out).slice(-400) || 'no output') }); return }
              if (parsed.ok !== true) { finish({ ok: false, error: String(parsed.error || 'voice helper error').slice(0, 500) }); return }
              finish({ ok: true, path: parsed.path, wav: parsed.wav, format: parsed.format || 'ogg', duration: parsed.duration, tempo: parsed.tempo })
            })
          }).catch((e) => finish({ ok: false, error: String(e).slice(0, 300) }))
        }).catch((e) => finish({ ok: false, error: String(e).slice(0, 300) }))
      } catch (e) { finish({ ok: false, error: String(e).slice(0, 300) }) }
    })
  }

  // multipart/form-data upload: field "data" with the audio bytes.
  function httpsUploadMultipart(urlStr, field, filename, contentType, data) {
    return new Promise((resolveUpload, rejectUpload) => {
      let url
      try { url = new URL(urlStr) } catch (e) { rejectUpload(e); return }
      const boundary = '----dshmaxvoice' + randomUUID().replace(/-/g, '')
      const safeName = String(filename).replace(/["\r\n]/g, '_')
      const head = Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="' + field + '"; filename="' + safeName + '"\r\nContent-Type: ' + contentType + '\r\n\r\n', 'utf8')
      const tail = Buffer.from('\r\n--' + boundary + '--\r\n', 'utf8')
      const body = Buffer.concat([head, data, tail])
      const req = https.request(url, {
        method: 'POST',
        headers: { 'content-type': 'multipart/form-data; boundary=' + boundary, 'content-length': body.length },
        rejectUnauthorized: false,
        timeout: 120000,
      }, (res) => {
        let raw = ''
        res.setEncoding('utf8')
        res.on('data', (c) => { raw += c })
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            // MAX answers a successful audio upload with the plain body "1"
            // (not JSON); only a JSON object is worth keeping.
            let parsed = {}
            if (raw) { try { const j = JSON.parse(raw); if (j && typeof j === 'object') parsed = j } catch { /* plain "1" */ } }
            resolveUpload(parsed)
          } else rejectUpload(new Error('upload HTTP ' + res.statusCode + ' ' + raw.slice(0, 200)))
        })
      })
      req.on('error', rejectUpload)
      req.on('timeout', () => { req.destroy(new Error('MAX upload timeout')) })
      req.end(body)
    })
  }

  // POST /uploads?type=audio -> multipart "data" -> POST /messages with the
  // audio attachment; retries while MAX reports attachment.not.ready.
  async function sendMaxVoiceFile(token, chatId, filePath, format) {
    const data = await readFile(filePath)
    if (!data.length) throw new Error('empty voice file')
    const up = await httpsJson('POST', 'https://platform-api2.max.ru/uploads?type=audio', { Authorization: token })
    if (!up || !up.url) throw new Error('MAX upload: no url')
    const upRes = await httpsUploadMultipart(String(up.url), 'data', format === 'wav' ? 'reply.wav' : 'reply.ogg', format === 'wav' ? 'audio/wav' : 'audio/ogg', data)
    const attachToken = String(up.token || upRes?.token || upRes?.payload?.token || '').trim()
    if (!attachToken) throw new Error('MAX upload: no token')
    const delays = [1500, 3000, 4500, 6000, 8000, 10000, 12000]
    let lastErr = null
    for (let attempt = 0; attempt <= delays.length; attempt += 1) {
      try {
        const msg = await httpsJson('POST', 'https://platform-api2.max.ru/messages?chat_id=' + encodeURIComponent(chatId), { Authorization: token }, { attachments: [{ type: 'audio', payload: { token: attachToken } }] })
        return { msg, bytes: data.length }
      } catch (e) {
        lastErr = e
        const msgText = String(e && e.message ? e.message : e)
        if (!msgText.includes('attachment.not.ready') || attempt >= delays.length) throw e
        await sleep(delays[attempt])
      }
    }
    throw lastErr || new Error('MAX voice send failed')
  }

  async function sendMaxVoice(token, chatId, rawText) {
    if (!token || !chatId) return
    const text = normalizeVoiceText(rawText)
    if (!text) { vlog('voice reply skipped: empty text after cleanup'); return }
    const started = Date.now()
    const res = await runVoiceHelper(text)
    try {
      if (!res.ok) { vlog('TTS failed', String(res.error || '').slice(0, 500)); return }
      let sent = null
      let lastError = null
      try { sent = await sendMaxVoiceFile(token, chatId, res.path, res.format || 'ogg') }
      catch (e) { lastError = e; vlog('send failed', res.format || 'ogg', String(e).slice(0, 300)) }
      if (!sent && res.wav && res.wav !== res.path && existsSync(res.wav)) {
        try { sent = await sendMaxVoiceFile(token, chatId, res.wav, 'wav') }
        catch (e) { lastError = e; vlog('send failed', 'wav', String(e).slice(0, 300)) }
      }
      if (sent) vlog('voice reply sent', 'chars', text.length, 'format', res.format || 'ogg', 'tempo', res.tempo, 'durationSec', res.duration, 'bytes', sent.bytes, 'ms', Date.now() - started)
      else vlog('voice reply NOT sent', String(lastError || '').slice(0, 300))
    } finally {
      if (res.dir) await rm(res.dir, { recursive: true, force: true }).catch(() => {})
    }
  }

  const sendMax = (token, chatId, text) => httpsJson('POST', 'https://platform-api2.max.ru/messages?chat_id=' + encodeURIComponent(chatId), { Authorization: token }, { text: String(text).slice(0, 4000) })
  const sendTg = (token, chatId, text) => httpsJson('POST', 'https://api.telegram.org/bot' + token + '/sendMessage', {}, { chat_id: chatId, text: String(text).slice(0, 4000) })
  function channelTarget(channel) {
    return (channel === 'max' ? cfg.maxSessionId : cfg.tgSessionId) || state.directorSessionId || null
  }
  async function channelSend(channel, chatId, text) {
    const token = String((channel === 'max' ? cfg.maxToken : cfg.tgToken) ?? '').trim()
    if (!token) return
    if (channel === 'max') return sendMax(token, chatId, text)
    return sendTg(token, chatId, text)
  }
  // Text reply first; then, if requested, the same answer as a MAX voice message.
  async function deliverChannelAnswer(dest, text) {
    let textOk = false
    try { await channelSend(dest.channel, dest.chatId, text); textOk = true }
    catch (e) { mlog('channel answer send failed', dest.channel, String(e).slice(0, 300)) }
    if (dest.channel !== 'max' || !dest.voice || cfg.voiceReplyEnabled === false) return
    const token = String(cfg.maxToken ?? '').trim()
    if (!token) return
    if (!textOk) mlog('text reply failed, still trying voice reply', 'chat', String(dest.chatId))
    try { await sendMaxVoice(token, dest.chatId, text) }
    catch (e) { vlog('voice reply unexpected error', String(e).slice(0, 300)) }
  }
  async function acceptFromChannel(channel, chatId, text, contentExtra, opts) {
    const targetId = channelTarget(channel)
    if (!targetId) throw new Error('не назначена сессия-адресат (укажи sessionId в настройках или назначь Адмирала)')
    const res = await deliver(targetId, text, false, contentExtra)
    if (!res.ok) throw new Error(res.reason)
    channelPending.set(targetId, { channel, chatId, voice: Boolean(opts && opts.voice) })
    if (cfg.channelAck !== false) {
      const estMin = Math.min(5, Math.max(1, Math.round((45 + Math.ceil(text.length / 200) * 15) / 60)))
      const eta = estMin <= 1 ? '1–2 мин' : '≈' + estMin + ' мин'
      await channelSend(channel, chatId, '✅ Вопрос принял. Ориентировочно ' + eta + ' на обработку — ответ пришлю сюда же.')
    }
  }
  function startChannel(channel) {
    if (channelLoops.has(channel)) return
    const token = String((channel === 'max' ? cfg.maxToken : cfg.tgToken) ?? '').trim()
    if (!token) return
    const allowed = parseIdList(channel === 'max' ? cfg.maxAllowedUsers : cfg.tgAllowedUsers)
    let stopped = false
    channelLoops.set(channel, { stop: () => { stopped = true } })
    ;(async () => {
      let marker = null
      let offset = null
      while (!stopped) {
        try {
          if (channel === 'max') {
            const d = await httpsJson('GET', 'https://platform-api2.max.ru/updates?timeout=30&limit=20' + (marker ? '&marker=' + marker : ''), { Authorization: token })
            if (d.marker) marker = d.marker
            for (const u of d.updates ?? []) {
              if (u.update_type === 'bot_started') {
                if (u.chat_id) await sendMax(token, u.chat_id, 'Привет! Бот на связи. Напиши вопрос — отвечу из DSH.')
                continue
              }
              if (u.update_type !== 'message_created' || !u.message) continue
              const msg = u.message
              const { text, atts } = maxMessageParts(msg)
              if (!text && !atts.length) continue
              const uid = msg.sender?.user_id
              const chatId = msg.recipient?.chat_id ?? u.chat_id
              if (allowed.length && !allowed.includes(String(uid))) continue
              mlog('MAX msg user', String(uid), 'chat', String(chatId), 'textLen', text.length, 'attachments', atts.map(x => x?.type || '?').join(','), 'link', msg.link?.type || '')
              let built = null
              try { built = await buildMaxContent(msg, token) }
              catch (e) {
                mlog('MAX content build failed', String(e))
                if (chatId) await sendMax(token, chatId, 'DSH: не смог разобрать вложение: ' + String(e).slice(0, 200)).catch(() => {})
                continue
              }
              if (!built || !built.text) continue
              const voiceReply = maxWantsVoice(text, atts)
              if (voiceReply) mlog('MAX voice reply requested', 'user', String(uid), 'chat', String(chatId))
              try { await acceptFromChannel('max', chatId, built.text, built.blocks, { voice: voiceReply }) }
              catch (e) { if (chatId) await sendMax(token, chatId, 'DSH: ' + String(e).slice(0, 200)).catch(() => {}) }
            }
          } else {
            const q = 'https://api.telegram.org/bot' + token + '/getUpdates?timeout=30' + (offset !== null ? '&offset=' + offset : '')
            const d = await httpsJson('GET', q)
            if (d.ok === false) throw new Error(d.description || 'telegram error')
            for (const u of d.result ?? []) {
              offset = u.update_id + 1
              const m = u.message
              if (!m || !m.chat || typeof m.text !== 'string') continue
              const uid = m.from?.id
              if (allowed.length && !allowed.includes(String(uid))) continue
              try { await acceptFromChannel('tg', m.chat.id, m.text) }
              catch (e) { await sendTg(token, m.chat.id, 'DSH: ' + String(e).slice(0, 200)).catch(() => {}) }
            }
          }
        } catch (e) {
          await sleep(2000)
        }
      }
    })().catch(() => {})
  }
  function stopChannel(channel) {
    const loop = channelLoops.get(channel)
    if (loop) { loop.stop(); channelLoops.delete(channel) }
  }
  function startChannels() {
    if (cfg.maxEnabled === true) startChannel('max')
    if (cfg.tgEnabled === true) startChannel('tg')
  }
  startChannels()
  ctx.effect(() => () => {
    for (const loop of channelLoops.values()) loop.stop()
    channelLoops.clear()
    channelAnswers.clear()
    channelPending.clear()
  })
  // Keep the Admiral (and channel target sessions) announced to GUI clients.
  // Resuming a session emits `api-session/added`; a row that vanished because
  // some dispose removed the live agent comes back. Plugin-resumed agents are
  // never disposed by this plugin (see the cleanup above).
  function visibilityTargets() {
    const ids = new Set()
    if (state.directorSessionId) ids.add(state.directorSessionId)
    if (cfg.maxSessionId) ids.add(cfg.maxSessionId)
    if (cfg.tgSessionId) ids.add(cfg.tgSessionId)
    return [...ids]
  }
  async function ensureAnnounced(sessionId) {
    if (!sessionId || liveAgent(sessionId)) return false
    try {
      const presets = ctx.get('agentPresets')
      const handle = await ctx.agents.resume({
        resumeSessionId: sessionId,
        ...(presets ? { setup: async (agentCtx, revived) => {
          try { await presets.mount(agentCtx, presets.presetForSession(revived.session) ?? undefined) } catch { /* preset unavailable */ }
        } } : {}),
      })
      resumedAgents.set(sessionId, handle)
      return true
    } catch {
      return false
    }
  }
  ctx.on('session/disposed', (session) => {
    const id = session?.id
    if (!id || !visibilityTargets().includes(id)) return
    setTimeout(() => { ensureAnnounced(id).catch(() => {}) }, 1200)
  })
  const visibilityTimer = setInterval(() => {
    for (const id of visibilityTargets()) ensureAnnounced(id).catch(() => {})
  }, 60000)
  visibilityTimer.unref?.()
  ctx.effect(() => () => clearInterval(visibilityTimer))
  const visibilityStartup = setTimeout(() => {
    for (const id of visibilityTargets()) ensureAnnounced(id).catch(() => {})
  }, 1500)
  visibilityStartup.unref?.()
  ctx.effect(() => () => clearTimeout(visibilityStartup))
  ctx.on('agent/assistant-stream', ({ agent, frame }) => {
    if (!frame) return
    if (frame.type === 'start') { channelAnswers.set(agent.id, ''); return }
    if (frame.type === 'chunk' && frame.chunk?.type === 'text-delta') {
      channelAnswers.set(agent.id, (channelAnswers.get(agent.id) ?? '') + (frame.chunk.text ?? ''))
    }
  })
  ctx.on('agent/status', ({ agent, status }) => {
    if (status !== 'idle') return
    const dest = channelPending.get(agent.id)
    if (!dest) return
    channelPending.delete(agent.id)
    const text = (channelAnswers.get(agent.id) ?? '').trim()
    channelAnswers.delete(agent.id)
    if (!text) return
    deliverChannelAnswer(dest, text).catch((e) => mlog('channel answer delivery failed', String(e).slice(0, 300)))
  })

  function realtimePushMode(value) {
    if (value === false || value === 0 || value === 'false' || value === 'off' || value === '0' || value === '' || value === null || value === undefined) return 'off'
    if (value === 'selective') return 'selective'
    return 'always'
  }
  // True while the owner is directly conversing with this session: a recent
  // human message (quiet window) or a human-initiated turn still running.
  function ownerTalking(sessionId) {
    if (!sessionId) return false
    const quietMs = Math.max(0, Number(cfg.ownerDirectQuietMin ?? 10)) * 60000
    const last = state.lastHumanAt.get(sessionId)
    if (quietMs > 0 && last !== undefined && Date.now() - last < quietMs) return true
    const agent = liveAgent(sessionId)
    return state.ownerDirect.get(sessionId) === true && !!agent && agent.status === 'running'
  }
  function notifyUp(sessionId) {
    const mode = realtimePushMode(cfg.realtimePush)
    if (mode === 'off') return
    const role = roleOf(sessionId)
    let target = null
    let label = ''
    if (role === 'executor') {
      const owned = state.memberProjects.get(sessionId)
      if (owned && owned.size > 0) {
        const p = projects.get([...owned][0])
        target = p?.captainSessionId ?? null
        label = 'Executor finished a turn'
      }
    } else if (role === 'captain') {
      target = state.directorSessionId ?? null
      label = 'Captain finished a turn'
    }
    if (!target || target === sessionId) return
    // selective: do not disturb the Admiral when the owner is talking to them directly.
    if (mode === 'selective' && ownerTalking(target)) return
    const now = Date.now()
    if (now - (notifyThrottle.get(target) ?? 0) < (cfg.realtimePushThrottleSec ?? 60) * 1000) return
    notifyThrottle.set(target, now)
    deliver(target, `${label}: ${sessionId}. Pull the latest progress with captain_progress / director_report, then act.`, true)
  }

  function interrupt(sessionId, reason) {
    const agent = liveAgent(sessionId)
    if (!agent) return { ok: false, reason: 'target session is not live' }
    cancel(agent, reason ?? 'session-captain interrupt')
    return { ok: true, sessionId }
  }

  function redirect(sessionId, instruction) {
    const agent = liveAgent(sessionId)
    if (!agent) return { ok: false, reason: 'target session is not live' }
    cancel(agent, 'session-captain redirect')
    try { agent.followup(relay(`New instruction from the Captain — abandon the previous approach:\n\n${instruction}`)) }
    catch (error) { return { ok: false, reason: String(error) } }
    return { ok: true, sessionId }
  }

  async function findSessions(query, limit) {
    const sq = ctx.get('sessionQuery')
    if (!sq) return { ok: false, reason: 'session search is unavailable in this deployment' }
    const page = await sq.searchSessions({ query, limit: limit ?? 8 })
    const hits = page.items ?? []
    const ids = hits.map(hit => hit.header.id)
    let titles = []
    try { titles = await sq.readTitleSnapshots(ids) } catch { /* titles are optional */ }
    const titleById = new Map()
    for (const r of titles) {
      if (r.status === 'fulfilled') titleById.set(r.sessionId, r.value?.title?.title ?? null)
    }
    return {
      ok: true,
      results: hits.map(hit => ({
        sessionId: hit.header.id,
        title: titleById.get(hit.header.id) ?? null,
        live: hit.live,
        cwd: hit.header.cwd ?? null,
        snippet: hit.bestMatch?.snippet ?? null,
      })),
    }
  }

  /** Read session titles for a set of ids (best-effort; titles are optional). */
  async function readTitles(ids) {
    const map = new Map()
    const sq = ctx.get('sessionQuery')
    if (!sq || ids.length === 0) return map
    try {
      const results = await sq.readTitleSnapshots([...new Set(ids)])
      for (const r of results) {
        if (r.status === 'fulfilled') map.set(r.sessionId, r.value?.title?.title ?? null)
      }
    } catch { /* optional */ }
    return map
  }

  /** Heuristic: scheduled/automated session titles (daily briefs, audits). */
  function isAutoTitle(title) {
    if (!title) return false
    return /^Утренний бриф/i.test(title)
      || /^Ежедневный аудит/i.test(title)
      || /^Morning brief/i.test(title)
      || /^Daily security audit/i.test(title)
  }

  /** Read the latest visible activity of one session (last assistant text + last tool). */
  async function sessionProgress(sq, sessionId) {
    try {
      const surface = await sq.readSurface(sessionId)
      const events = surface.events ?? []
      let lastAssistantText = null
      let lastAssistantAt = null
      let lastToolName = null
      let lastToolAt = null
      let reportStage = null
      let reportProgress = null
      for (const ev of events) {
        if (ev.type === 'assistant/message') {
          const msg = ev.data?.message
          const blocks = msg?.content ?? []
          const texts = blocks.filter(b => b.type === 'text').map(b => b.text)
          if (texts.length) { lastAssistantText = texts.join(' ').slice(0, 240); lastAssistantAt = ev.time }
          const tools = blocks.filter(b => b.type === 'tool-call')
          if (tools.length) { lastToolName = tools[tools.length - 1].name; lastToolAt = ev.time }
          for (const b of blocks) {
            if (b.type === 'tool-call' && b.name === 'executor_report') {
              try {
                const a = JSON.parse(b.arguments || '{}')
                if (a.stage) reportStage = String(a.stage).slice(0, 120)
                if (typeof a.progress === 'number' && Number.isFinite(a.progress)) reportProgress = Math.max(0, Math.min(100, Math.round(a.progress)))
              } catch (e) { /* ignore */ }
            }
          }
        }
      }
      return { lastAssistantText, lastAssistantAt, lastToolName, lastToolAt, reportStage, reportProgress, createdAt: surface.session?.createdAt ?? null }
    } catch {
      return { lastAssistantText: null, lastAssistantAt: null, lastToolName: null, lastToolAt: null, reportStage: null, reportProgress: null, createdAt: null }
    }
  }

  async function createSession(name, task, cwd, modelSelection) {
    const sessionId = `session-${randomUUID()}`
    const handle = await ctx.agents.create({
      sessionId,
      meta: cwd ? { cwd } : {},
      ...(modelSelection ? { agentOptions: modelSelection } : {}),
    })
    const agent = handle.agent
    const registry = ctx.get('workspaceRegistry')
    if (registry && cwd) {
      const ws = await registry.resolveByPath(cwd).catch(() => undefined)
      if (ws) await ws.attachSession(sessionId).catch(() => {})
    }
    const titles = ctx.get('sessionTitle')
    if (titles) await titles.rename(agent.session, name).catch(() => {})
    agent.followup(relay(task))
    return { ok: true, sessionId, name, created: true }
  }

  // -------------------------------------------------------------------------
  // Tool registration (plain ToolDefinition objects)
  // -------------------------------------------------------------------------

  function registerTool(name, description, parameters, execute, when) {
    ctx.tools.register({
      name,
      description,
      parameters,
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
      },
      execute,
    }, when ? { when } : undefined)
  }

  const whenCaptain = ({ agent }) => {
    const role = roleOf(agent?.id)
    return role === 'captain' || role === 'director'
  }
  const whenCaptainOrAdviser = ({ agent }) => {
    const role = roleOf(agent?.id)
    return role === 'captain' || role === 'director' || role === 'adviser'
  }
  const whenExecutor = ({ agent }) => roleOf(agent?.id) === 'executor'
  const whenExecutorOrAdviser = ({ agent }) => {
    const role = roleOf(agent?.id)
    return role === 'executor' || role === 'adviser'
  }
  const whenDirector = ({ agent }) => roleOf(agent?.id) === 'director'

  function requireAgent(exec, name) {
    if (!exec.agent) throw new Error(`${name} requires a calling agent`)
    return exec.agent
  }

  function requireNotAdviser(caller, name) {
    if (roleOf(caller.id) === 'adviser') throw new Error(`${name} is not available to an adviser — the adviser role is read-only`)
  }

  // ---- management (always available) ----

  async function sessionCwdOf(sessionId) {
    const live = ctx.agents.get(sessionId)?.session.header.cwd
    if (live) return live
    const sq = ctx.get('sessionQuery')
    if (!sq) return null
    try { const snap = await sq.readSession(sessionId); return snap?.session?.cwd ?? null } catch (e) { return null }
  }
  async function assertMembersInWorkspace(sessionIds, cwd, projectName) {
    for (const sid of sessionIds ?? []) {
      if (!sid) continue
      const memberCwd = await sessionCwdOf(sid)
      if (memberCwd && cwd && memberCwd !== cwd) {
        throw new Error(`session ${sid} belongs to workspace ${memberCwd}, not ${cwd}; only sessions of "${projectName}" may join it`)
      }
    }
  }

  registerTool(
    'captain_project_create',
    'Create a project: one Captain coordinates Executors. Reuses a project with the same name and Captain.',
    { type: 'object', properties: {
      name: { type: 'string', description: 'Project name; defaults to the workspace title (a workspace is one project).' },
      cwd: { type: 'string', description: 'Workspace directory; defaults to the caller session directory.' },
      captain_session_id: { type: 'string', description: 'Session id to designate Captain; defaults to the caller.' },
      member_session_ids: { type: 'array', items: { type: 'string' }, description: 'Initial executor session ids.' },
    }, required: [] },
    async (args, exec) => {
      const caller = requireAgent(exec, 'captain_project_create')
      requireNotAdviser(caller, 'captain_project_create')
      requireMode(caller, 'workspace-write')
      const captain = args.captain_session_id ?? caller.id
      const cwd = args.cwd ?? caller.session.header.cwd
      const registry = ctx.get('workspaceRegistry')
      let wsTitle = null
      if (registry) {
        try { const ws = await registry.resolveByPath(cwd); wsTitle = ws?.title ?? null } catch (e) { /* ignore */ }
      }
      const name = args.name ?? wsTitle ?? 'project'
      await assertMembersInWorkspace([captain, ...(args.member_session_ids ?? [])], cwd, name)
      // Idempotent: a workspace is one project, so reuse the project for this directory.
      for (const [, existing] of projects.entries()) {
        if ((existing.cwd === cwd && existing.name === name) || (existing.captainSessionId === captain && existing.name === name)) {
          return { ok: true, reused: true, project: existing }
        }
      }
      const id = `project-${randomUUID()}`
      const now = new Date().toISOString()
      const record = {
        id,
        name,
        cwd,
        captainSessionId: captain,
        memberSessionIds: [...new Set(args.member_session_ids ?? [])],
        createdAt: now,
        updatedAt: now,
      }
      await projects.put(id, record)
      rebuildIndex()
      return { ok: true, reused: false, project: record }
    },
  )

  registerTool(
    'captain_project_list',
    'List all orchestration projects with their Captain, Executors, and settings.',
    { type: 'object', properties: {} },
    async () => {
      const items = [...projects.entries()].map(([, p]) => ({
        id: p.id,
        name: p.name,
        cwd: p.cwd ?? null,
        captainSessionId: p.captainSessionId,
        memberSessionIds: p.memberSessionIds ?? [],
        settings: p.settings ?? null,
      }))
      return { ok: true, projects: items }
    },
  )

  registerTool(
    'captain_project_update',
    'Update a project: rename, set Captain, replace Executor members, or override settings.',
    { type: 'object', properties: {
      project_id: { type: 'string' },
      name: { type: 'string' },
      captain_session_id: { type: 'string' },
      member_session_ids: { type: 'array', items: { type: 'string' } },
      settings: { type: 'object', additionalProperties: true, description: 'Partial override of time budgets / loop / attempt settings.' },
    }, required: ['project_id'] },
    async (args, exec) => {
      const caller = requireAgent(exec, 'captain_project_update')
      requireNotAdviser(caller, 'captain_project_update')
      requireMode(caller, 'workspace-write')
      const current = projects.get(args.project_id)
      if (!current) throw new Error(`project "${args.project_id}" not found`)
      await assertMembersInWorkspace([...(args.member_session_ids ?? []), ...(args.captain_session_id !== undefined ? [args.captain_session_id] : [])], current.cwd, current.name)
      const role = roleOf(caller.id)
      const claimingCaptain = args.captain_session_id === caller.id
      if (role !== 'director' && current.captainSessionId !== caller.id && !claimingCaptain) {
        throw new Error('only the project Captain (or the Director), or the session claiming Captaincy, may update the project')
      }
      const next = {
        ...current,
        ...(args.name !== undefined ? { name: args.name } : {}),
        ...(args.settings !== undefined ? { settings: { ...(current.settings ?? {}), ...args.settings } } : {}),
      }
      if (args.captain_session_id !== undefined) {
        const previousCaptain = current.captainSessionId
        const members = new Set(args.member_session_ids !== undefined ? args.member_session_ids : (current.memberSessionIds ?? []))
        if (previousCaptain !== args.captain_session_id) members.add(previousCaptain)
        members.delete(args.captain_session_id)
        next.captainSessionId = args.captain_session_id
        next.memberSessionIds = [...members]
      } else if (args.member_session_ids !== undefined) {
        next.memberSessionIds = [...new Set(args.member_session_ids)]
      }
      next.updatedAt = new Date().toISOString()
      await projects.put(current.id, next)
      rebuildIndex()
      return { ok: true, project: next }
    },
  )

  registerTool(
    'captain_project_delete',
    'Delete a project (sessions are not stopped or deleted).',
    { type: 'object', properties: { project_id: { type: 'string' } }, required: ['project_id'] },
    async (args, exec) => {
      const caller = requireAgent(exec, 'captain_project_delete')
      requireNotAdviser(caller, 'captain_project_delete')
      requireMode(caller, 'danger-full-access')
      if (!(await approveCritical(exec, 'captain_project_delete', 'delete an orchestration project'))) {
        return { ok: false, denied: true, reason: 'project deletion requires approval and was not allowed' }
      }
      const current = projects.get(args.project_id)
      if (!current) return { ok: true, deleted: false, reason: 'not found' }
      const role = roleOf(caller.id)
      if (role !== 'director' && current.captainSessionId !== caller.id) {
        throw new Error('only the project Captain (or the Director) may delete the project')
      }
      await projects.delete(current.id)
      rebuildIndex()
      return { ok: true, deleted: true, projectId: current.id }
    },
  )

  registerTool(
    'captain_set_director',
    'Set the workspace Admiral (global commander over all projects). Omit session_id to clear.',
    { type: 'object', properties: { session_id: { type: 'string', description: 'Session id to designate Director; omit to clear.' } } },
    async (args, exec) => {
      const caller = requireAgent(exec, 'captain_set_director')
      requireMode(caller, 'workspace-write')
      const next = { ...domain.global.get(), ...(args.session_id !== undefined ? { directorSessionId: args.session_id } : {}) }
      await domain.global.set(next)
      state.directorSessionId = next.directorSessionId
      return { ok: true, directorSessionId: next.directorSessionId ?? null }
    },
  )

  async function setAdviser(sessionId, scope, projectId) {
    if (sessionId === state.directorSessionId) throw new Error('the Admiral cannot also be an adviser')
    if (state.captainProjects.has(sessionId)) throw new Error('the session is a Captain; demote it first (a Captain cannot also be an adviser)')
    for (const [id, p] of projects.entries()) {
      if ((p.memberSessionIds ?? []).includes(sessionId)) {
        await projects.put(id, { ...p, memberSessionIds: (p.memberSessionIds ?? []).filter(x => x !== sessionId), updatedAt: new Date().toISOString() })
      }
    }
    if (scope === 'project') {
      if (!projectId) throw new Error('project_id is required for a project adviser')
      const p = projects.get(projectId)
      if (!p) throw new Error(`project "${projectId}" not found`)
      if (!(p.adviserSessionIds ?? []).includes(sessionId)) {
        await projects.put(p.id, { ...p, adviserSessionIds: [...(p.adviserSessionIds ?? []), sessionId], updatedAt: new Date().toISOString() })
      }
    } else {
      const ids = adviserIds()
      if (!ids.includes(sessionId)) ids.push(sessionId)
      await domain.global.set({ ...domain.global.get(), adviserSessionIds: ids })
    }
    rebuildIndex()
    return { ok: true, sessionId, scope: scope === 'project' ? projectId : 'global' }
  }

  async function clearAdviser(sessionId) {
    const ids = adviserIds().filter(id => id !== sessionId)
    await domain.global.set({ ...domain.global.get(), adviserSessionIds: ids })
    for (const [id, p] of projects.entries()) {
      if ((p.adviserSessionIds ?? []).includes(sessionId)) {
        await projects.put(id, { ...p, adviserSessionIds: (p.adviserSessionIds ?? []).filter(x => x !== sessionId), updatedAt: new Date().toISOString() })
      }
    }
    rebuildIndex()
    return { ok: true, sessionId, cleared: true }
  }

  registerTool(
    'captain_set_adviser',
    'Set or clear a read-only Adviser. scope=global (all projects) or scope=project (needs project_id).',
    { type: 'object', properties: {
      session_id: { type: 'string' },
      scope: { type: 'string', enum: ['global', 'project'] },
      project_id: { type: 'string' },
      action: { type: 'string', enum: ['set', 'clear'], description: 'Defaults to set.' },
    }, required: ['session_id'] },
    async (args, exec) => {
      const caller = requireAgent(exec, 'captain_set_adviser')
      requireMode(caller, 'workspace-write')
      if (roleOf(caller.id) !== 'director') throw new Error('only the Admiral may designate advisers')
      if ((args.action ?? 'set') === 'clear') return clearAdviser(args.session_id)
      return setAdviser(args.session_id, args.scope === 'project' ? 'project' : 'global', args.project_id)
    },
  )

  registerTool(
    'adviser_overview',
    'Read-only snapshot: every workspace, project, Captain, member, attempt, and open adviser memo.',
    { type: 'object', properties: { limit: { type: 'integer', description: 'Max members per project, 1..50; defaults to 20.' } } },
    async (args, exec) => {
      const caller = requireAgent(exec, 'adviser_overview')
      const role = roleOf(caller.id)
      if (role !== 'adviser' && role !== 'director') throw new Error('only an adviser or the Admiral may read the overview')
      const limit = Math.max(1, Math.min(50, args.limit ?? 20))
      const registry = ctx.get('workspaceRegistry')
      const workspaceList = registry ? registry.list() : []
      const allIds = []
      for (const [, p] of projects.entries()) allIds.push(p.captainSessionId, ...(p.memberSessionIds ?? []), ...(p.adviserSessionIds ?? []))
      const titleById = await readTitles([...new Set(allIds)])
      const summary = [...projects.entries()].map(([, p]) => ({
        id: p.id,
        name: p.name,
        cwd: p.cwd ?? null,
        captainSessionId: p.captainSessionId,
        members: [p.captainSessionId, ...(p.memberSessionIds ?? [])].slice(0, limit).map(id => {
          const agent = liveAgent(id)
          return {
            sessionId: id,
            title: titleById.get(id) ?? null,
            role: id === p.captainSessionId ? 'captain' : 'executor',
            live: !!agent,
            running: agent ? agent.status === 'running' : false,
            attempts: state.attempts.get(id) ?? 0,
            approachChanges: state.approachChanges.get(id) ?? 0,
          }
        }),
        advisers: (p.adviserSessionIds ?? []).map(id => ({ sessionId: id, title: titleById.get(id) ?? null })),
      }))
      const byCwd = (cwd) => summary.filter(p => p.cwd === cwd).map(p => ({ id: p.id, name: p.name, captainSessionId: p.captainSessionId, memberCount: Math.max(0, p.members.length - 1) }))
      const workspaces = workspaceList.map(ws => ({ id: ws.id, title: ws.title, path: ws.path, sessionCount: (ws.sessionIds ?? []).length, projects: byCwd(ws.path) }))
      const advisers = [
        ...adviserIds().map(id => ({ sessionId: id, scope: 'global' })),
        ...[...projects.entries()].flatMap(([id, p]) => (p.adviserSessionIds ?? []).map(a => ({ sessionId: a, scope: id }))),
      ]
      return { ok: true, readOnly: true, advisers, workspaceCount: workspaces.length, workspaces, projectCount: summary.length, projects: summary, openMemos: state.memos.filter(m => m.status === 'open') }
    },
  )

  registerTool(
    'adviser_memo',
    'Adviser memo: add a warning/question/answer/drift, list, or close. A global adviser notifies the Admiral; a project adviser notifies its Captain.',
    { type: 'object', properties: {
      action: { type: 'string', enum: ['add', 'list', 'close'], description: 'Defaults to list.' },
      kind: { type: 'string', enum: ['warning', 'question', 'answer', 'drift'] },
      title: { type: 'string' },
      body: { type: 'string' },
      project_id: { type: 'string' },
      status: { type: 'string', enum: ['open', 'all'] },
      limit: { type: 'integer' },
      id: { type: 'string' },
    } },
    async (args, exec) => {
      const caller = requireAgent(exec, 'adviser_memo')
      const callerRole = roleOf(caller.id)
      const action = args.action ?? 'list'
      if (callerRole !== 'adviser' && callerRole !== 'director') throw new Error('only an adviser or the Admiral may use memos')
      if (action === 'add' && callerRole !== 'adviser') throw new Error('only an adviser may add memos')
      if (action === 'add') {
        const kind = args.kind ?? 'warning'
        const title = String(args.title ?? '').trim()
        const body = String(args.body ?? '').trim()
        if (!title) throw new Error('title is required')
        if (kind === 'warning' || kind === 'drift') {
          const now = Date.now()
          const last = state.lastUnsolicitedAt.get(caller.id) ?? 0
          if (now - last < 6 * 3600 * 1000) return { ok: false, reason: 'one unsolicited memo (warning/drift) per 6 hours; send a question or wait' }
          state.lastUnsolicitedAt.set(caller.id, now)
        }
        const id = `memo-${randomUUID()}`
        const scope = adviserScopeOf(caller.id)
        const memo = { id, at: new Date().toISOString(), sessionId: caller.id, scope, kind, title, body: body.slice(0, 4000), projectId: args.project_id ?? (scope && scope !== 'global' ? scope : null), status: 'open' }
        state.memos.push(memo)
        await domain.global.set({ ...domain.global.get(), memos: state.memos })
        let recipient = null
        if (scope === 'global') recipient = state.directorSessionId ?? null
        else if (scope) { const p = projects.get(scope); recipient = p?.captainSessionId ?? null }
        const delivered = recipient ? await deliver(recipient, `[Adviser] ${kind}: ${title}\n\n${body}`) : { ok: false, reason: 'no recipient' }
        return { ok: true, id, delivered }
      }
      if (action === 'close') {
        const memo = state.memos.find(m => m.id === args.id)
        if (!memo) throw new Error('memo not found')
        memo.status = 'closed'
        memo.closedAt = new Date().toISOString()
        await domain.global.set({ ...domain.global.get(), memos: state.memos })
        return { ok: true, id: memo.id, status: memo.status }
      }
      const status = args.status === 'all' ? null : 'open'
      const limit = Math.max(1, Math.min(100, args.limit ?? 20))
      const list = state.memos.filter(m => !status || m.status === status).slice(-limit).reverse()
      return { ok: true, memos: list }
    },
  )

  registerTool(
    'adviser_decisions',
    'Decision records: add/list/update (title, decision, rationale, owner, reviewAt, status).',
    { type: 'object', properties: {
      action: { type: 'string', enum: ['add', 'list', 'update'], description: 'Defaults to list.' },
      id: { type: 'string' },
      title: { type: 'string' },
      decision: { type: 'string' },
      rationale: { type: 'string' },
      owner: { type: 'string' },
      project_id: { type: 'string' },
      reviewAt: { type: 'string' },
      status: { type: 'string', enum: ['active', 'superseded'] },
      limit: { type: 'integer' },
    } },
    async (args, exec) => {
      const caller = requireAgent(exec, 'adviser_decisions')
      const role = roleOf(caller.id)
      if (role !== 'adviser' && role !== 'director') throw new Error('only an adviser or the Admiral may use the decision log')
      const action = args.action ?? 'list'
      if (action === 'add') {
        const title = String(args.title ?? '').trim()
        const decision = String(args.decision ?? '').trim()
        if (!title || !decision) throw new Error('title and decision are required')
        const id = `decision-${randomUUID()}`
        const rec = { id, at: new Date().toISOString(), projectId: args.project_id ?? null, title, decision, rationale: String(args.rationale ?? ''), owner: String(args.owner ?? ''), reviewAt: args.reviewAt ?? null, status: 'active' }
        state.decisions.push(rec)
        await domain.global.set({ ...domain.global.get(), decisions: state.decisions })
        return { ok: true, decision: rec }
      }
      if (action === 'update') {
        const rec = state.decisions.find(d => d.id === args.id)
        if (!rec) throw new Error('decision not found')
        if (args.status) rec.status = args.status
        if (args.reviewAt !== undefined) rec.reviewAt = args.reviewAt
        await domain.global.set({ ...domain.global.get(), decisions: state.decisions })
        return { ok: true, decision: rec }
      }
      const limit = Math.max(1, Math.min(100, args.limit ?? 20))
      return { ok: true, decisions: state.decisions.slice(-limit).reverse() }
    },
  )

  registerTool(
    'adviser_ask',
    'Ask the adviser a question (Admiral only); the adviser replies with an adviser_memo answer.',
    { type: 'object', properties: { question: { type: 'string' }, project_id: { type: 'string' } }, required: ['question'] },
    async (args, exec) => {
      const caller = requireAgent(exec, 'adviser_ask')
      if (roleOf(caller.id) !== 'director') throw new Error('only the Admiral may ask the adviser')
      const question = String(args.question ?? '').trim()
      if (!question) throw new Error('question is required')
      const targets = args.project_id ? [...(projects.get(args.project_id)?.adviserSessionIds ?? [])] : adviserIds()
      if (targets.length === 0) return { ok: false, reason: 'no adviser is designated' }
      const delivered = await Promise.all(targets.slice(0, 2).map(id => deliver(id, `[Admiral question] ${question}`)))
      return { ok: true, delivered }
    },
  )

  registerTool(
    'captain_list_sessions',
    'List workspace sessions (id, title, live, project role).',
    { type: 'object', properties: {
      cwd: { type: 'string', description: 'Workspace directory to list; defaults to the caller session directory.' },
      limit: { type: 'integer', description: 'Max sessions to return, 1..200; defaults to 15.' },
      live_only: { type: 'boolean', description: 'Only sessions currently live.' },
      unassigned_only: { type: 'boolean', description: 'Only sessions not yet in any project (role "none").' },
      exclude_auto: { type: 'boolean', description: 'Exclude scheduled/automated sessions (daily briefs, audits).' },
    } },
    async (args, exec) => {
      const caller = requireAgent(exec, 'captain_list_sessions')
      const sq = ctx.get('sessionQuery')
      if (!sq) return { ok: false, reason: 'session listing is unavailable in this deployment' }
      const limit = args.limit ?? 15
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200) throw new Error('limit must be an integer from 1 through 200')
      const cwd = args.cwd ?? caller.session.header.cwd
      const records = await sq.listSessions()
      let list = records.filter(r => r.header.cwd === cwd && r.header.origin !== 'subagent')
      if (args.live_only) list = list.filter(r => r.live)
      if (args.unassigned_only) list = list.filter(r => roleOf(r.header.id) === 'none')
      const titleById = await readTitles(list.map(r => r.header.id))
      if (args.exclude_auto) list = list.filter(r => !isAutoTitle(titleById.get(r.header.id)))
      const total = list.length
      const page = list.slice(0, limit)
      return {
        ok: true,
        cwd,
        total,
        sessions: page.map(r => ({
          sessionId: r.header.id,
          title: titleById.get(r.header.id) ?? null,
          live: r.live,
          role: roleOf(r.header.id),
        })),
      }
    },
  )

  registerTool(
    'captain_config',
    'Read or set plugin settings (time budgets, loop, attempts). Omit settings to read.',
    { type: 'object', properties: {
      settings: { type: 'object', additionalProperties: true, description: 'Partial settings to set, e.g. {"loopThreshold": 4, "avoidLooping": true}.' },
    } },
    async (args, exec) => {
      const caller = requireAgent(exec, 'captain_config')
      requireNotAdviser(caller, 'captain_config')
      requireMode(caller, 'workspace-write')
      if (args.settings === undefined) return { ok: true, settings: { ...cfg } }
      const editor = ctx.get('configEditor')
      const entry = ctx.fiber?.entry
      if (!editor || entry === undefined) throw new Error('configuration cannot be saved in this profile')
      const changes = {}
      for (const [key, value] of Object.entries(args.settings)) if (key in cfg) changes[key] = value
      await editor.edit(entry, current => ({ ...current, ...changes }))
      return { ok: true, applied: true, settings: changes, note: 'the plugin reloads to apply the new settings' }
    },
  )

  // ---- Captain / Director tools ----

  registerTool(
    'captain_status',
    'Live project status: Executor activity, budgets, attempts, loop warnings.',
    { type: 'object', properties: { project_id: { type: 'string', description: 'Project id; defaults to any project where the caller is Captain.' } } },
    async (args, exec) => {
      const caller = requireAgent(exec, 'captain_status')
      const role = roleOf(caller.id)
      let projectId = args.project_id
      if (projectId === undefined) {
        const owned = state.captainProjects.get(caller.id)
        if (owned && owned.size === 1) projectId = [...owned][0]
        else if (owned && owned.size > 1) throw new Error('caller is Captain of several projects — pass project_id')
        else if (role !== 'director') throw new Error('caller is not a Captain or Director')
      }
      const p = projects.get(projectId)
      if (!p) throw new Error(`project "${projectId}" not found`)
      if (role !== 'director' && p.captainSessionId !== caller.id) {
        throw new Error('only the project Captain (or the Director) may read its status')
      }
      const memberIds = [p.captainSessionId, ...(p.memberSessionIds ?? [])]
      const titleById = await readTitles(memberIds)
      const members = memberIds.map(id => {
        const agent = liveAgent(id)
        return {
          sessionId: id,
          title: titleById.get(id) ?? null,
          role: id === p.captainSessionId ? 'captain' : 'executor',
          live: !!agent,
          running: agent ? agent.status === 'running' : false,
          attempts: state.attempts.get(id) ?? 0,
          approachChanges: state.approachChanges.get(id) ?? 0,
          sessionRunMs: state.sessionRunMs.get(id) ?? 0,
        }
      })
      return { ok: true, project: p.name, members }
    },
    whenCaptain,
  )

  registerTool(
    'captain_progress',
    'What each project member is doing: last text, last tool, idle time.',
    { type: 'object', properties: {
      project_id: { type: 'string', description: 'Project id; defaults to any project where the caller is Captain.' },
      limit: { type: 'integer', description: 'Max members to detail, 1..50; defaults to 15.' },
    } },
    async (args, exec) => {
      const caller = requireAgent(exec, 'captain_progress')
      const role = roleOf(caller.id)
      let projectId = args.project_id
      if (projectId === undefined) {
        const owned = state.captainProjects.get(caller.id)
        if (owned && owned.size === 1) projectId = [...owned][0]
        else if (owned && owned.size > 1) throw new Error('caller is Captain of several projects — pass project_id')
        else if (role !== 'director') throw new Error('caller is not a Captain or Director')
      }
      const p = projects.get(projectId)
      if (!p) throw new Error(`project "${projectId}" not found`)
      if (role !== 'director' && p.captainSessionId !== caller.id) throw new Error('only the project Captain (or the Director) may read progress')
      const limit = Math.max(1, Math.min(50, args.limit ?? 15))
      const sq = ctx.get('sessionQuery')
      if (!sq) return { ok: false, reason: 'session progress is unavailable in this deployment' }
      const memberIds = [p.captainSessionId, ...(p.memberSessionIds ?? [])].slice(0, limit)
      const titleById = await readTitles(memberIds)
      const members = []
      for (const id of memberIds) {
        const agent = liveAgent(id)
        const progress = await sessionProgress(sq, id)
        const lastAt = Math.max(progress.lastAssistantAt ?? 0, progress.lastToolAt ?? 0) || null
        members.push({
          sessionId: id,
          title: titleById.get(id) ?? null,
          role: id === p.captainSessionId ? 'captain' : 'executor',
          live: !!agent,
          running: agent ? agent.status === 'running' : false,
          idleMs: lastAt ? Date.now() - lastAt : null,
          lastAssistantText: progress.lastAssistantText,
          lastToolName: progress.lastToolName,
        })
      }
      return { ok: true, project: p.name, members }
    },
    whenCaptain,
  )

  const ADMIRAL_EXECUTOR_IDLE_MS = 10 * 60 * 1000
  async function admiralMayTouchExecutor(caller, project, targetSessionId, emergency) {
    if (roleOf(caller.id) !== 'director') return { ok: true }
    if (project.captainSessionId === targetSessionId) return { ok: true }
    if (!(project.memberSessionIds ?? []).includes(targetSessionId)) return { ok: true }
    if (!project.captainSessionId) return { ok: true }
    const captain = liveAgent(project.captainSessionId)
    if (!captain) return { ok: true }
    const sq = ctx.get('sessionQuery')
    if (sq) {
      try {
        const progress = await sessionProgress(sq, project.captainSessionId)
        const lastAt = Math.max(progress.lastAssistantAt ?? 0, progress.lastToolAt ?? 0) || null
        const idleMs = lastAt ? Date.now() - lastAt : null
        if (idleMs !== null && idleMs > ADMIRAL_EXECUTOR_IDLE_MS) return { ok: true }
      } catch (e) { /* ignore */ }
    }
    if (emergency) return { ok: true }
    return { ok: false, reason: 'The Admiral manages project Captains. Direct contact with an Executor is reserved for emergencies: (a) no Captain or the Captain is not live, (b) the Captain has been unresponsive for more than 10 minutes, (c) the call passes emergency=true with a reason (safety, irreversible action, loop). Otherwise, message the project Captain.' }
  }

  registerTool(
    'captain_message',
    'Send a message to a project session. The Captain messages Executors; the Admiral normally messages Captains only.',
    { type: 'object', properties: {
      project_id: { type: 'string' },
      target_session_id: { type: 'string' },
      text: { type: 'string', description: 'Message content.' },
      emergency: { type: 'boolean', description: 'Admiral only: contact an Executor directly (emergency cases).' },
      reason: { type: 'string', description: 'Admiral only: short emergency reason recorded with the message.' },
    }, required: ['project_id', 'target_session_id', 'text'] },
    async (args, exec) => {
      const caller = requireAgent(exec, 'captain_message')
      requireNotAdviser(caller, 'captain_message')
      requireMode(caller, 'workspace-write')
      const p = projects.get(args.project_id)
      if (!p) throw new Error(`project "${args.project_id}" not found`)
      if (roleOf(caller.id) !== 'director' && p.captainSessionId !== caller.id) {
        throw new Error('only the project Captain (or the Director) may message members')
      }
      if (p.captainSessionId === caller.id && args.target_session_id === state.directorSessionId) {
        return deliver(args.target_session_id, `[Captain] ${args.text}`)
      }
      if (roleOf(caller.id) === 'director') {
        const gate = await admiralMayTouchExecutor(caller, p, args.target_session_id, args.emergency)
        if (!gate.ok) throw new Error(gate.reason)
      }
      const inProject = args.target_session_id === p.captainSessionId || (p.memberSessionIds ?? []).includes(args.target_session_id)
      if (!inProject && roleOf(caller.id) !== 'director') throw new Error('target session is not a member of this project')
      return deliver(args.target_session_id, `[Captain] ${args.text}`)
    },
    whenCaptainOrAdviser,
  )

  registerTool(
    'captain_interrupt',
    'Interrupt (stop the current turn of) an Executor session.',
    { type: 'object', properties: {
      target_session_id: { type: 'string' },
      reason: { type: 'string', description: 'Short reason recorded as the cancellation cause.' },
    }, required: ['target_session_id'] },
    async (args, exec) => {
      const caller = requireAgent(exec, 'captain_interrupt')
      requireNotAdviser(caller, 'captain_interrupt')
      requireMode(caller, 'danger-full-access')
      if (!(await approveCritical(exec, 'captain_interrupt', 'interrupt (stop) another session'))) {
        return { ok: false, denied: true, reason: 'interrupting a session requires approval and was not allowed' }
      }
      const role = roleOf(caller.id)
      if (role !== 'director' && role !== 'captain') throw new Error('caller is not a Captain or Director')
      if (role !== 'director') {
        const owned = [...(state.captainProjects.get(caller.id) ?? [])]
        const okMember = owned.some(id => {
          const p = projects.get(id)
          return p && (p.memberSessionIds ?? []).includes(args.target_session_id)
        })
        if (!okMember) throw new Error('target session is not an Executor of the caller\'s project')
      }
      return interrupt(args.target_session_id, args.reason)
    },
    whenCaptainOrAdviser,
  )

  registerTool(
    'captain_redirect',
    'Interrupt an Executor and inject a new instruction replacing the previous approach.',
    { type: 'object', properties: {
      target_session_id: { type: 'string' },
      instruction: { type: 'string' },
      emergency: { type: 'boolean', description: 'Admiral only: redirect an Executor directly (emergency).' },
      reason: { type: 'string', description: 'Admiral only: emergency reason.' },
    }, required: ['target_session_id', 'instruction'] },
    async (args, exec) => {
      const caller = requireAgent(exec, 'captain_redirect')
      requireNotAdviser(caller, 'captain_redirect')
      requireMode(caller, 'danger-full-access')
      if (!(await approveCritical(exec, 'captain_redirect', 'interrupt and redirect another session'))) {
        return { ok: false, denied: true, reason: 'redirecting a session requires approval and was not allowed' }
      }
      const role = roleOf(caller.id)
      if (role !== 'director' && role !== 'captain') throw new Error('caller is not a Captain or Director')
      if (role === 'director') {
        let project = null
        for (const p of projects.values()) {
          if (p.captainSessionId === args.target_session_id || (p.memberSessionIds ?? []).includes(args.target_session_id)) { project = p; break }
        }
        if (project) {
          const gate = await admiralMayTouchExecutor(caller, project, args.target_session_id, args.emergency)
          if (!gate.ok) throw new Error(gate.reason)
        }
      }
      return redirect(args.target_session_id, args.instruction)
    },
    whenCaptainOrAdviser,
  )

  registerTool(
    'captain_find_sessions',
    'Search existing sessions by query (prior work topic).',
    { type: 'object', properties: {
      query: { type: 'string' },
      limit: { type: 'integer', description: 'Max results, 1..20; defaults to 8.' },
    }, required: ['query'] },
    async (args, exec) => {
      requireAgent(exec, 'captain_find_sessions')
      const limit = args.limit ?? 8
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 20) throw new Error('limit must be an integer from 1 through 20')
      return findSessions(args.query, limit)
    },
    whenCaptain,
  )

  registerTool(
    'captain_delegate',
    'Assign a related task: reuse a matching session or create a named one, then add it as an Executor.',
    { type: 'object', properties: {
      project_id: { type: 'string' },
      query: { type: 'string', description: 'Topic of prior work used to find a reusable session.' },
      task: { type: 'string', description: 'The new related task to assign.' },
    }, required: ['project_id', 'query', 'task'] },
    async (args, exec) => {
      const caller = requireAgent(exec, 'captain_delegate')
      requireNotAdviser(caller, 'captain_delegate')
      requireMode(caller, 'workspace-write')
      const p = projects.get(args.project_id)
      if (!p) throw new Error(`project "${args.project_id}" not found`)
      if (roleOf(caller.id) !== 'director' && p.captainSessionId !== caller.id) {
        throw new Error('only the project Captain (or the Director) may delegate')
      }
      const found = await findSessions(args.query, 1)
      if (found.ok && found.results.length > 0) {
        const hit = found.results[0]
        const hitCwd = await sessionCwdOf(hit.sessionId)
        if (hitCwd && p.cwd && hitCwd !== p.cwd) return { ok: false, reason: `session ${hit.sessionId} belongs to workspace ${hitCwd}, not ${p.cwd}` }
        if (!(p.memberSessionIds ?? []).includes(hit.sessionId) && hit.sessionId !== p.captainSessionId) {
          const next = { ...p, memberSessionIds: [...(p.memberSessionIds ?? []), hit.sessionId], updatedAt: new Date().toISOString() }
          await projects.put(p.id, next)
          rebuildIndex()
        }
        const delivered = await deliver(hit.sessionId, args.task)
        return { ok: true, reused: true, ...delivered, sessionId: hit.sessionId, matchedTitle: hit.title }
      }
      const cwd = p.cwd ?? caller.session.header.cwd
      const model = caller.model.current()
      return createSession(shortTitle(args.task), args.task, cwd, model)
    },
    whenCaptainOrAdviser,
  )

  // ---- Executor tool ----

  registerTool(
    'executor_report',
    'Report progress/result to the Captain. Include stage and progress (0-100).',
    { type: 'object', properties: {
      text: { type: 'string' },
      stage: { type: 'string', description: 'Current task stage, e.g. analysis / edits / verification / done.' },
      progress: { type: 'number', description: 'Estimated progress 0..100.' },
      project_id: { type: 'string', description: 'Project id; required only when the caller is an Executor of several projects.' },
    }, required: ['text'] },
    async (args, exec) => {
      const caller = requireAgent(exec, 'executor_report')
      requireNotAdviser(caller, 'executor_report')
      requireMode(caller, 'workspace-write')
      if (args.stage || typeof args.progress === 'number') {
        if (args.stage) state.stage.set(caller.id, String(args.stage).slice(0, 120))
        if (typeof args.progress === 'number' && Number.isFinite(args.progress)) state.progress.set(caller.id, Math.max(0, Math.min(100, Math.round(args.progress))))
        state.progressBySession[caller.id] = { stage: state.stage.get(caller.id) ?? null, progress: state.progress.get(caller.id) ?? null, at: new Date().toISOString() }
        await domain.global.set({ ...domain.global.get(), progress: state.progressBySession })
      }
      const owned = state.memberProjects.get(caller.id)
      if (!owned || owned.size === 0) throw new Error('caller is not an Executor of any project')
      let projectId = args.project_id
      if (projectId === undefined) {
        if (owned.size === 1) projectId = [...owned][0]
        else throw new Error('caller is an Executor of several projects — pass project_id')
      }
      if (!owned.has(projectId)) throw new Error('caller is not an Executor of that project')
      const p = projects.get(projectId)
      if (!p) throw new Error('project not found')
      return deliver(p.captainSessionId, `[Executor report]${args.stage ? ' [' + args.stage + ']' : ''}${typeof args.progress === 'number' ? ' (' + Math.round(args.progress) + '%)' : ''} ${String(args.text).slice(0, 1500)}${String(args.text).length > 1500 ? ' … (truncated)' : ''}`)
    },
    whenExecutorOrAdviser,
  )

  // ---- Director tools ----

  registerTool(
    'director_report',
    'Admiral report: every workspace and project, Captains, members, live state, attempts, loop warnings.',
    { type: 'object', properties: {} },
    async () => {
      const registry = ctx.get('workspaceRegistry')
      const workspaceList = registry ? registry.list() : []
      const allIds = []
      for (const [, p] of projects.entries()) allIds.push(p.captainSessionId, ...(p.memberSessionIds ?? []))
      const titleById = await readTitles([...new Set(allIds)])
      const summary = [...projects.entries()].map(([, p]) => ({
        id: p.id,
        name: p.name,
        cwd: p.cwd ?? null,
        captainSessionId: p.captainSessionId,
        members: [p.captainSessionId, ...(p.memberSessionIds ?? [])].map(id => {
          const agent = liveAgent(id)
          return {
            sessionId: id,
            title: titleById.get(id) ?? null,
            role: id === p.captainSessionId ? 'captain' : 'executor',
            live: !!agent,
            running: agent ? agent.status === 'running' : false,
            attempts: state.attempts.get(id) ?? 0,
            approachChanges: state.approachChanges.get(id) ?? 0,
          }
        }),
      }))
      const byCwd = (cwd) => summary.filter(p => p.cwd === cwd).map(p => ({ id: p.id, name: p.name, captainSessionId: p.captainSessionId, memberCount: Math.max(0, p.members.length - 1) }))
      const workspaces = workspaceList.map(ws => ({
        id: ws.id,
        title: ws.title,
        path: ws.path,
        sessionCount: (ws.sessionIds ?? []).length,
        projects: byCwd(ws.path),
      }))
      const knownPaths = new Set(workspaces.map(w => w.path))
      const projectsOutsideWorkspaces = summary.filter(p => p.cwd && !knownPaths.has(p.cwd)).map(p => ({ id: p.id, name: p.name, cwd: p.cwd, captainSessionId: p.captainSessionId }))
      return { ok: true, workspaceCount: workspaces.length, workspaces, projectsOutsideWorkspaces, projectCount: summary.length, projects: summary }
    },
    whenDirector,
  )

  registerTool(
    'director_delegate',
    'Admiral find-or-create: search all sessions by query; reuse or create in a workspace, then assign the task.',
    { type: 'object', properties: {
      query: { type: 'string' },
      task: { type: 'string' },
      workspace: { type: 'string', description: 'Workspace directory (absolute path) to create the session in; defaults to the Admiral\'s directory.' },
    }, required: ['query', 'task'] },
    async (args, exec) => {
      const caller = requireAgent(exec, 'director_delegate')
      requireMode(caller, 'workspace-write')
      const found = await findSessions(args.query, 1)
      if (found.ok && found.results.length > 0) {
        const hit = found.results[0]
        return { ok: true, reused: true, ...await deliver(hit.sessionId, args.task), sessionId: hit.sessionId, matchedTitle: hit.title }
      }
      const cwd = args.workspace ?? caller.session.header.cwd
      const model = caller.model.current()
      return createSession(shortTitle(args.task), args.task, cwd, model)
    },
    whenDirector,
  )

  // -------------------------------------------------------------------------
  // Guidance
  // -------------------------------------------------------------------------

  // GUI endpoints (loopback only): read/update settings, and make a session the Captain.
  const webServer = ctx.get('webServer')
  if (webServer) {
    const entry = ctx.fiber?.entry
    const sendJson = (res, status, payload) => {
      res.statusCode = status
      res.setHeader('content-type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(payload))
    }
    const isLoopback = (req) => {
      const addr = req.socket?.remoteAddress ?? ''
      return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1' || addr === '::ffff:7f00:1'
    }
    const readBody = async (req) => {
      let body = ''
      for await (const chunk of req) body += chunk
      return body
    }
    // TEMP diagnostics: capture client console errors to a log file.
    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: '/session-captain/client-diag',
      handler: async (req, res) => {
        if (!isLoopback(req)) { sendJson(res, 403, { ok: false }); return }
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false }); return }
        try {
          const text = await readBody(req)
          appendFileSync(join(tmpdir(), 'session-captain-client-errors.log'), new Date().toISOString() + ' ' + String(text).slice(0, 24000) + '\n')
          sendJson(res, 200, { ok: true })
        } catch (e) { sendJson(res, 400, { ok: false }) }
      },
    }))
    async function resolveSessionCwd(sessionId) {
      const live = ctx.agents.get(sessionId)?.session.header.cwd
      if (live) return live
      const sq = ctx.get('sessionQuery')
      if (!sq) return null
      try {
        const snap = await sq.readSession(sessionId)
        return snap?.session?.cwd ?? null
      } catch (e) { return null }
    }
    async function ensureProjectForCwd(cwd, captainSessionId) {
      for (const [id, p] of projects.entries()) if (p.cwd === cwd) return { id, project: p }
      const registry = ctx.get('workspaceRegistry')
      let title = null
      if (registry) { try { const ws = await registry.resolveByPath(cwd); title = ws?.title ?? null } catch (e) { /* ignore */ } }
      const id = `project-${randomUUID()}`
      const now = new Date().toISOString()
      const record = {
        id,
        name: title ?? (cwd.split(/[\\/]/).filter(Boolean).pop() || 'project'),
        cwd,
        captainSessionId,
        memberSessionIds: [],
        createdAt: now,
        updatedAt: now,
      }
      await projects.put(id, record)
      rebuildIndex()
      return { id, project: record }
    }

    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: '/session-captain/config',
      handler: async (req, res) => {
        if (!isLoopback(req)) { sendJson(res, 403, { ok: false, reason: 'loopback only' }); return }
        if (req.method === 'GET') { sendJson(res, 200, { ok: true, settings: { ...cfg } }); return }
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
        let parsed
        try { parsed = JSON.parse((await readBody(req)) || '{}') } catch { sendJson(res, 400, { ok: false, reason: 'invalid json' }); return }
        const editor = ctx.get('configEditor')
        if (!editor || entry === undefined) { sendJson(res, 503, { ok: false, reason: 'config cannot be saved in this profile' }); return }
        const changes = {}
        for (const [key, value] of Object.entries(parsed?.settings ?? {})) {
          if (!(key in cfg)) continue
          if (key === 'hierarchyTheme' && !THEME_VALUES.includes(value)) continue
          if (key === 'familyChild' && !['random', 'boy', 'girl'].includes(value)) continue
          changes[key] = value
        }
        try {
          await editor.edit(entry, current => ({ ...current, ...changes }))
          for (const [key, value] of Object.entries(changes)) cfg[key] = value
          if (['maxEnabled', 'tgEnabled', 'maxToken', 'tgToken', 'maxAllowedUsers', 'tgAllowedUsers', 'maxSessionId', 'tgSessionId'].some(k => k in changes)) {
            stopChannel('max')
            stopChannel('tg')
            startChannels()
          }
          sendJson(res, 200, { ok: true, applied: true, settings: changes })
        } catch (error) {
          sendJson(res, 500, { ok: false, reason: String(error) })
        }
      },
    }))

    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: '/session-captain/channels',
      handler: async (req, res) => {
        if (!isLoopback(req)) { sendJson(res, 403, { ok: false, reason: 'loopback only' }); return }
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
        let parsed
        try { parsed = JSON.parse((await readBody(req)) || '{}') } catch { sendJson(res, 400, { ok: false, reason: 'invalid json' }); return }
        const channel = parsed?.channel === 'max' ? 'max' : (parsed?.channel === 'tg' ? 'tg' : null)
        if (!channel) { sendJson(res, 400, { ok: false, reason: 'channel must be max or tg' }); return }
        const enable = parsed?.action === 'enable'
        const tokenKey = channel === 'max' ? 'maxToken' : 'tgToken'
        const enabledKey = channel === 'max' ? 'maxEnabled' : 'tgEnabled'
        if (enable && !String(cfg[tokenKey] ?? '').trim()) {
          sendJson(res, 400, { ok: false, reason: 'сначала укажи токен бота и сохрани настройки' })
          return
        }
        const editor = ctx.get('configEditor')
        if (editor && entry !== undefined) {
          try { await editor.edit(entry, current => ({ ...current, [enabledKey]: enable })) }
          catch (error) { sendJson(res, 500, { ok: false, reason: String(error) }); return }
        }
        cfg[enabledKey] = enable
        if (enable) startChannel(channel)
        else stopChannel(channel)
        sendJson(res, 200, { ok: true, channel, enabled: enable })
      },
    }))

    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: '/session-captain/diag',
      handler: async (req, res) => {
        if (!isLoopback(req)) { sendJson(res, 403, { ok: false, reason: 'loopback only' }); return }
        const id = 'session-61911fc0-c6e8-4fb0-b953-f761b55e5249'
        const out = { ok: true }
        try {
          const access = ctx.get('remoteAccess')
          out.access = access ? !!access.allows({ kind: 'session', id }) : 'no-service'
        } catch (e) { out.accessErr = String(e) }
        try {
          const sq = ctx.get('sessionQuery')
          const records = await sq.listSessions()
          const rec = records.find(r => r.header.id === id)
          out.recordCount = records.length
          out.record = rec ? { live: rec.live, persisted: rec.persisted, formatStatus: rec.formatStatus, cwd: rec.header.cwd, agentPreset: rec.header.agentPreset } : null
        } catch (e) { out.queryErr = String(e) }
        try {
          const sq = ctx.get('sessionQuery')
          const obs = await sq.observeSession(id, { projectionMode: 'all' })
          out.projBlank = obs.projections?.values?.sessionListMetadata ?? null
          try { out.title = await sq.readTitle(id) } catch (e2) { out.titleErr = String(e2) }
          obs.dispose?.()
        } catch (e) { out.obsErr = String(e) }
        sendJson(res, 200, out)
      },
    }))

    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: '/session-captain/session-revive',
      handler: async (req, res) => {
        if (!isLoopback(req)) { sendJson(res, 403, { ok: false, reason: 'loopback only' }); return }
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
        let parsed
        try { parsed = JSON.parse((await readBody(req)) || '{}') } catch { sendJson(res, 400, { ok: false, reason: 'invalid json' }); return }
        const sessionId = typeof parsed?.sessionId === 'string' ? parsed.sessionId : ''
        if (!sessionId) { sendJson(res, 400, { ok: false, reason: 'sessionId is required' }); return }
        try {
          let agent = liveAgent(sessionId)
          let resumed = false
          if (!agent) {
            const presets = ctx.get('agentPresets')
            const handle = await ctx.agents.resume({
              resumeSessionId: sessionId,
              ...(presets ? { setup: async (agentCtx, revived) => {
                try { await presets.mount(agentCtx, presets.presetForSession(revived.session) ?? undefined) } catch { /* preset unavailable */ }
              } } : {}),
            })
            agent = handle.agent
            resumedAgents.set(sessionId, handle)
            resumed = true
          }
          sendJson(res, 200, { ok: true, sessionId, resumed })
        } catch (error) {
          sendJson(res, 500, { ok: false, reason: String(error) })
        }
      },
    }))

    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: '/session-captain/session-unarchive',
      handler: async (req, res) => {
        if (!isLoopback(req)) { sendJson(res, 403, { ok: false, reason: 'loopback only' }); return }
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
        let parsed
        try { parsed = JSON.parse((await readBody(req)) || '{}') } catch { sendJson(res, 400, { ok: false, reason: 'invalid json' }); return }
        const sessionId = parsed?.sessionId
        if (!sessionId || typeof sessionId !== 'string') { sendJson(res, 400, { ok: false, reason: 'sessionId is required' }); return }
        const registry = ctx.get('workspaceRegistry')
        if (!registry) { sendJson(res, 500, { ok: false, reason: 'workspaceRegistry unavailable' }); return }
        try {
          await registry.unarchiveSession(sessionId)
          sendJson(res, 200, { ok: true, sessionId })
        } catch (error) {
          sendJson(res, 500, { ok: false, reason: String(error) })
        }
      },
    }))

    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: '/session-captain/state',
      handler: (req, res) => {
        if (!isLoopback(req)) { sendJson(res, 403, { ok: false, reason: 'loopback only' }); return }
        if (req.method !== 'GET') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
        sendJson(res, 200, {
          ok: true,
          director: state.directorSessionId ?? null,
          advisers: [
            ...adviserIds().map(id => ({ sessionId: id, scope: 'global' })),
            ...[...projects.entries()].flatMap(([id, p]) => (p.adviserSessionIds ?? []).map(a => ({ sessionId: a, scope: id }))),
          ],
          projects: [...projects.entries()].map(([id, p]) => ({ id, name: p.name, captainSessionId: p.captainSessionId, memberSessionIds: p.memberSessionIds ?? [] })),
        })
      },
    }))

    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: '/session-captain/captain',
      handler: async (req, res) => {
        if (!isLoopback(req)) { sendJson(res, 403, { ok: false, reason: 'loopback only' }); return }
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
        let parsed
        try { parsed = JSON.parse((await readBody(req)) || '{}') } catch { sendJson(res, 400, { ok: false, reason: 'invalid json' }); return }
        const sessionId = parsed?.sessionId
        if (!sessionId || typeof sessionId !== 'string') { sendJson(res, 400, { ok: false, reason: 'sessionId is required' }); return }
        const cwd = await resolveSessionCwd(sessionId)
        if (!cwd) { sendJson(res, 404, { ok: false, reason: 'session not found' }); return }
        if (parsed?.dryRun) {
          let existing = null
          for (const [, x] of projects.entries()) if (x.cwd === cwd) { existing = x; break }
          const captain = existing?.captainSessionId ?? null
          sendJson(res, 200, {
            ok: true,
            dryRun: true,
            project: existing ? { id: existing.id, name: existing.name } : null,
            hasCaptain: !!captain,
            captainSessionId: captain,
            sameAsSession: captain === sessionId,
          })
          return
        }
        let projectId = null
        let project = null
        for (const [id, p] of projects.entries()) {
          if (p.cwd === cwd) { projectId = id; project = p; break }
        }
        if (!project) {
          const created = await ensureProjectForCwd(cwd, sessionId)
          projectId = created.id
          project = created.project
        }
        const previousCaptain = project.captainSessionId
        const members = new Set(project.memberSessionIds ?? [])
        if (previousCaptain !== sessionId) members.add(previousCaptain)
        members.delete(sessionId)
        const next = { ...project, captainSessionId: sessionId, memberSessionIds: [...members], updatedAt: new Date().toISOString() }
        await projects.put(projectId, next)
        rebuildIndex()
        sendJson(res, 200, {
          ok: true,
          project: { id: projectId, name: project.name },
          previousCaptain: previousCaptain === sessionId ? null : previousCaptain,
        })
      },
    }))

    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: '/session-captain/member',
      handler: async (req, res) => {
        if (!isLoopback(req)) { sendJson(res, 403, { ok: false, reason: 'loopback only' }); return }
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
        let parsed
        try { parsed = JSON.parse((await readBody(req)) || '{}') } catch { sendJson(res, 400, { ok: false, reason: 'invalid json' }); return }
        const sessionId = parsed?.sessionId
        const action = parsed?.action
        if (!sessionId || typeof sessionId !== 'string') { sendJson(res, 400, { ok: false, reason: 'sessionId is required' }); return }
        if (action !== 'add' && action !== 'remove') { sendJson(res, 400, { ok: false, reason: 'action must be add or remove' }); return }
        const cwd = await resolveSessionCwd(sessionId)
        if (!cwd) { sendJson(res, 404, { ok: false, reason: 'session not found' }); return }
        let projectId = null
        let project = null
        for (const [id, p] of projects.entries()) {
          if (p.cwd === cwd) { projectId = id; project = p; break }
        }
        if (!project) { sendJson(res, 404, { ok: false, reason: 'no project in this workspace — make a session the Captain first' }); return }
        if (project.captainSessionId === sessionId) { sendJson(res, 400, { ok: false, reason: 'the Captain cannot be added or removed as an Executor' }); return }
        if (action === 'add') {
          const memberCwd = await sessionCwdOf(sessionId)
          if (memberCwd && project.cwd && memberCwd !== project.cwd) { sendJson(res, 400, { ok: false, reason: 'session belongs to another workspace' }); return }
        }
        const members = new Set(project.memberSessionIds ?? [])
        if (action === 'add') members.add(sessionId); else members.delete(sessionId)
        const next = { ...project, memberSessionIds: [...members], updatedAt: new Date().toISOString() }
        await projects.put(projectId, next)
        rebuildIndex()
        sendJson(res, 200, { ok: true, action, sessionId })
      },
    }))

    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: '/session-captain/admiral',
      handler: async (req, res) => {
        if (!isLoopback(req)) { sendJson(res, 403, { ok: false, reason: 'loopback only' }); return }
        if (req.method !== 'POST') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
        let parsed
        try { parsed = JSON.parse((await readBody(req)) || '{}') } catch { sendJson(res, 400, { ok: false, reason: 'invalid json' }); return }
        const sessionId = parsed?.sessionId
        const action = parsed?.action || 'set'
        if (action === 'set') {
          if (!sessionId || typeof sessionId !== 'string') { sendJson(res, 400, { ok: false, reason: 'sessionId is required' }); return }
          const cwd = await resolveSessionCwd(sessionId)
          if (!cwd) { sendJson(res, 404, { ok: false, reason: 'session not found' }); return }
          try {
            await domain.global.set({ ...domain.global.get(), directorSessionId: sessionId })
            state.directorSessionId = sessionId
            sendJson(res, 200, { ok: true, action: 'set', sessionId })
          } catch (err) { sendJson(res, 500, { ok: false, reason: 'failed to save the Admiral designation: ' + String(err) }) }
        } else if (action === 'clear') {
          try {
            await domain.global.set({ ...domain.global.get(), directorSessionId: undefined })
            state.directorSessionId = undefined
            sendJson(res, 200, { ok: true, action: 'clear' })
          } catch (err) { sendJson(res, 500, { ok: false, reason: 'failed to clear the Admiral designation: ' + String(err) }) }
        } else {
          sendJson(res, 400, { ok: false, reason: 'action must be set or clear' })
        }
      },
    }))

    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: '/session-captain/progress',
      handler: async (req, res) => {
        if (!isLoopback(req)) { sendJson(res, 403, { ok: false, reason: 'loopback only' }); return }
        if (req.method !== 'GET') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
        const url = new URL(req.url ?? '/', 'http://127.0.0.1')
        const sessionId = url.searchParams.get('sessionId')
        if (!sessionId) { sendJson(res, 400, { ok: false, reason: 'sessionId is required' }); return }
        const sq = ctx.get('sessionQuery')
        const agent = liveAgent(sessionId)
        let progress = null
        if (sq) { try { progress = await sessionProgress(sq, sessionId) } catch (e) { /* ignore */ } }
        const lastAt = progress ? (Math.max(progress.lastAssistantAt ?? 0, progress.lastToolAt ?? 0) || null) : null
        const budget = budgetFor(sessionId)
        const stage = state.stage.get(sessionId) ?? progress?.reportStage ?? null
        const reported = (typeof state.progress.get(sessionId) === 'number') ? state.progress.get(sessionId) : (typeof progress?.reportProgress === 'number' ? progress.reportProgress : null)
        let pct = reported
        if (pct === null) {
          const st = String(stage || '').toLowerCase()
          if (/done|готов|заверш|complete/.test(st)) pct = 100
          else if (/verif|провер/.test(st)) pct = 80
          else if (/edit|правк|fix|исправ/.test(st)) pct = 50
          else if (/analy|анализ|research|исслед/.test(st)) pct = 15
        }
        const runMs = (state.sessionRunMs.get(sessionId) ?? 0) + (agent?.status === 'running' && state.attemptStart.get(sessionId)?.startedAt ? Date.now() - state.attemptStart.get(sessionId).startedAt : 0)
        const ageMs = progress?.createdAt ? Math.max(0, Date.now() - progress.createdAt) : 0
        const elapsedMs = runMs > 0 ? runMs : ageMs
        let remainingMs = null
        if (elapsedMs > 0 && typeof pct === 'number' && pct > 0 && pct < 100) remainingMs = Math.round(elapsedMs * (100 - pct) / pct)
        sendJson(res, 200, {
          ok: true,
          sessionId,
          role: roleOf(sessionId),
          stage,
          progress: pct,
          reportedProgress: reported ?? null,
          elapsedMs,
          remainingMs,
          live: !!agent,
          running: agent ? agent.status === 'running' : false,
          idleMs: lastAt ? Date.now() - lastAt : null,
          lastAssistantText: progress?.lastAssistantText ?? null,
          lastToolName: progress?.lastToolName ?? null,
          attempts: state.attempts.get(sessionId) ?? 0,
          approachChanges: state.approachChanges.get(sessionId) ?? 0,
        })
      },
    }))

    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: '/session-captain/overview',
      handler: async (req, res) => {
        if (!isLoopback(req)) { sendJson(res, 403, { ok: false, reason: 'loopback only' }); return }
        if (req.method !== 'GET') { sendJson(res, 405, { ok: false, reason: 'method not allowed' }); return }
        const sq = ctx.get('sessionQuery')
        const allIds = []
        for (const [, p] of projects.entries()) allIds.push(p.captainSessionId, ...(p.memberSessionIds ?? []))
        const titleById = await readTitles([...new Set(allIds)])
        const out = []
        for (const [id, p] of projects.entries()) {
          const members = []
          for (const sid of [p.captainSessionId, ...(p.memberSessionIds ?? [])]) {
            const agent = liveAgent(sid)
            let progress = null
            if (sq) { try { progress = await sessionProgress(sq, sid) } catch (e) { /* ignore */ } }
            const lastAt = progress ? (Math.max(progress.lastAssistantAt ?? 0, progress.lastToolAt ?? 0) || null) : null
            members.push({
              sessionId: sid,
              title: titleById.get(sid) ?? null,
              role: sid === p.captainSessionId ? 'captain' : 'executor',
              stage: state.stage.get(sid) ?? null,
              live: !!agent,
              running: agent ? agent.status === 'running' : false,
              idleMs: lastAt ? Date.now() - lastAt : null,
              lastToolName: progress?.lastToolName ?? null,
              attempts: state.attempts.get(sid) ?? 0,
            })
          }
          out.push({ id, name: p.name, captainSessionId: p.captainSessionId, members })
        }
        sendJson(res, 200, { ok: true, projects: out })
      },
    }))
  }

  ctx.systemPrompt.section({
    name: 'session-captain:policy',
    order: ctx.systemPrompt.getSectionOrder('TEAM_POLICY'),
    text: ({ agent }) => {
      const role = roleOf(agent?.id)
      if (role === 'captain') return 'You are the Captain of an orchestration project. Use captain_status, captain_message, captain_interrupt, captain_redirect, captain_find_sessions, and captain_delegate to monitor and control your Executor sessions. Wait for Executor results before finalising the project outcome.'
      if (role === 'director') return 'You are the workspace Admiral: commander over ALL projects and their Captains. Use director_report to see every workspace and project, director_delegate (with the workspace path) to assign work anywhere, and captain_message/captain_redirect to talk to a Captain. Do NOT contact Executors directly except in an emergency (no/unresponsive Captain, imminent irreversible action, or explicit escalation) — then set emergency=true with a short reason. Before production or cross-project decisions, ask the adviser via adviser_ask.'
      if (role === 'executor') return 'You are an Executor in an orchestration project. Report progress and results to your Captain with executor_report — always include stage (analysis / edits / verification / done) and progress (0-100). If you detect that you are repeating the same actions without progress, change your approach and try a different solution.'
      if (role === 'adviser') return 'You are the Adviser — keeper of direction. You see projects but change nothing. Your work: compare facts with the decision log, notice drift, warn. You do not give orders, assign tasks, or touch membership. Tools: adviser_overview, adviser_memo, adviser_decisions.'
      return ''
    },
  })

  // -------------------------------------------------------------------------
  // Engine: time budgets, loop avoidance, attempt limits
  // -------------------------------------------------------------------------

  ctx.on('agent/status', ({ agent, status }) => {
    const id = agent.id
    const budget = budgetFor(id)
    if (!budget) return
    if (status === 'running') {
      const startedAt = Date.now()
      state.attemptStart.set(id, { startedAt })
      const attempt = ctx.timer.timeout(() => {
        if (state.attemptStart.get(id)?.startedAt !== startedAt) return
        steer(agent, 'Your attempt time budget is nearly exhausted. Wrap up now and report your best result.', 'attempt time budget reached')
      }, budget.attemptMs)
      const hard = ctx.timer.timeout(() => {
        if (state.attemptStart.get(id)?.startedAt !== startedAt) return
        cancel(agent, 'session-captain: attempt time budget exceeded')
      }, budget.attemptMs + 45000)
      state.timers.set(id, { attempt, hard, startedAt })
    } else if (status === 'idle') {
      notifyUp(id)
      const t = state.timers.get(id)
      if (t) { t.attempt(); t.hard(); state.timers.delete(id) }
      const s = state.attemptStart.get(id)
      if (s) {
        state.attemptStart.delete(id)
        const total = (state.sessionRunMs.get(id) ?? 0) + (Date.now() - s.startedAt)
        state.sessionRunMs.set(id, total)
        const attempts = (state.attempts.get(id) ?? 0) + 1
        state.attempts.set(id, attempts)
        if (total >= budget.sessionMs) {
          if (!state.budgetNotified.has(id)) {
            state.budgetNotified.add(id)
            steer(agent, 'Your total time budget for this task is exhausted. Deliver your current result and stop.', 'session time budget reached')
          }
        } else if (attempts >= (cfg.maxAttempts ?? 5)) {
          const changes = state.approachChanges.get(id) ?? 0
          if (changes < (cfg.maxApproachChanges ?? 2)) {
            state.approachChanges.set(id, changes + 1)
            steer(agent, `You have used ${attempts} attempts without a satisfactory result. Change your approach and try a different solution instead of repeating the same steps.`, 'approach change required')
          } else {
            cancel(agent, 'session-captain: too many attempts without progress')
          }
        }
      }
    }
  })

  ctx.on('agent/pre-step', ({ agent, messages }, next) => {
    if (messages.some(m => m.source?.kind === 'user')) {
      state.attempts.delete(agent.id)
      state.approachChanges.delete(agent.id)
      state.ownerDirect.set(agent.id, true)
      state.lastHumanAt.set(agent.id, Date.now())
      state.loopChains.delete(agent)
      state.textChains.delete(agent)
    } else if (messages.some(m => m.source?.kind === 'session-captain')) {
      // A plugin relay (captain push, notice, channel) — the owner is no longer driving this session.
      state.ownerDirect.set(agent.id, false)
    }
    return next()
  })

  // Tool-call loop detection: advisory reminders (like the shipped repeat-tool-reminder).
  ctx.on('tools/post-execute', async (exec, _result, next) => {
    let reminder
    const agent = exec.agent
    if (agent && roleOf(agent.id) !== 'none' && (cfg.avoidLooping ?? true)
      && exec.arguments !== undefined && exec.arguments !== null) {
      const key = JSON.stringify([exec.name, canonicalize(exec.arguments)])
      const chain = state.loopChains.get(agent)
      const count = chain !== undefined && chain.key === key ? chain.count + 1 : 1
      state.loopChains.set(agent, { key, count })
      const threshold = cfg.loopThreshold ?? 3
      if (count === threshold) {
        reminder = notice(
          `You are repeating the exact same tool call (${exec.name}) with identical arguments. This is not making progress. Analyze the latest result and change your approach: use different arguments, a different tool, or conclude the task with the evidence you have.`,
          `loop detected: ${exec.name} × ${count}`,
        )
      }
    }
    const downstream = await next()
    if (!reminder) return downstream
    return { ...downstream, additionalContexts: [reminder, ...(downstream.additionalContexts ?? [])] }
  })

  // Assistant-output loop detection: repeated identical text changes the approach.
  ctx.on('agent/assistant-stream', ({ agent, frame }) => {
    const id = agent.id
    if (roleOf(id) === 'none' || !(cfg.avoidLooping ?? true)) return
    if (frame.type === 'start') { state.assistantText.set(id, ''); return }
    if (frame.type === 'chunk' && frame.chunk?.type === 'text-delta') {
      state.assistantText.set(id, (state.assistantText.get(id) ?? '') + frame.chunk.text)
      return
    }
    if (frame.type === 'end') {
      const text = (state.assistantText.get(id) ?? '').trim()
      state.assistantText.delete(id)
      if (!text) return
      const key = text.length > 160 ? text.slice(0, 160) : text
      const chain = state.textChains.get(agent)
      const count = chain !== undefined && chain.key === key ? chain.count + 1 : 1
      state.textChains.set(agent, { key, count })
      const threshold = cfg.loopThreshold ?? 3
      if (count === threshold) {
        steer(agent, 'You have produced the same answer repeatedly without progress. Change your approach and try a different solution.', 'repeated output detected')
      } else if (count >= threshold + 2) {
        cancel(agent, 'session-captain: repeated identical output')
      }
    }
  })

  // Самообновление из GitHub: проверка релизов/тегов, баннер в интерфейсе
  // («вышла новая версия — обновить?»), установка архива тега и hot reload.
  createPluginUpdater(ctx, {
    id: 'session-captain',
    title: 'Капитан (dsh-session-captain-seologia)',
    packageName: 'dsh-session-captain-seologia',
    repo: 'vsduh/dsh-session-captain-seologia',
    packageDir: dirname(fileURLToPath(import.meta.url)),
    version: '0.8.0',
    routes: '/session-captain/update',
    toolPrefix: 'captain',
    config: cfg,
  })
}
