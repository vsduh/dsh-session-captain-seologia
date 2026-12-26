# dsh-session-captain-seologia

A [DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Harness) plugin that orchestrates sessions as a project.

Author: **Viacheslav D**

Website: [www.SEOlogia.pro](https://www.SEOlogia.pro)

Within a project, one session is the **Captain** and the rest are **Executors**. The Captain sees and controls the Executors' progress through two-way messaging, interruption, and redirection. A workspace **Admiral** (the former "Director") commands every project's Captain with aggregated reports. A read-only **Adviser** watches projects against a decision log, writes memos, and never changes state. The plugin enforces **time budgets**, **loop avoidance**, and **attempt limits**, and can **find sessions that already worked on a topic** to reuse them — or **create new, correctly named sessions** when none exist.

## Install

**Local directory (easiest):** open **Plugins → Add plugin → local directory** in the Web GUI and select the `dsh-session-captain` folder (the one containing `package.json`).

**From a GitHub release:** download the latest release asset (`dsh-session-captain-seologia-<version>.zip`), unzip it, then use **Plugins → Add plugin → local directory** on the unzipped folder.

**Published package:** after `npm publish`, install it by name from the Plugins page or the Discover tab.

## Publish

The package is a plain npm package with no build step. To publish it to a registry so others can install it:

```
cd dsh-session-captain-seologia
npm publish
```

The package name is `dsh-session-captain-seologia` (lowercase, as npm requires); author **Viacheslav D**.

## Configuration

Profile-level defaults (editable in `cordis.patch.yml`):

| Key | Default | Meaning |
| --- | --- | --- |
| `captainAttemptBudgetMinutes` | 20 | Captain wall-clock minutes per attempt (turn) |
| `executorAttemptBudgetMinutes` | 10 | Executor wall-clock minutes per attempt |
| `captainSessionBudgetMinutes` | 240 | Captain total minutes across attempts |
| `executorSessionBudgetMinutes` | 120 | Executor total minutes across attempts |
| `avoidLooping` | true | Enable loop detection |
| `loopThreshold` | 3 | Consecutive identical tool calls / answers that declare a loop |
| `maxApproachChanges` | 2 | "Change approach" interventions before a hard interrupt |
| `maxAttempts` | 5 | Attempts before a session must change approach |

Per-project overrides are set through `captain_project_update` `settings`.

## Tools

- Management: `captain_project_create`, `captain_project_list`, `captain_project_update`, `captain_project_delete`, `captain_set_director`, `captain_set_adviser`, `captain_list_sessions`, `captain_config`
- Captain/Admiral: `captain_status`, `captain_progress`, `captain_message`, `captain_interrupt`, `captain_redirect`, `captain_find_sessions`, `captain_delegate`
- Executor: `executor_report`
- Admiral: `director_report`, `director_delegate`
- Adviser: `adviser_overview`, `adviser_memo`, `adviser_decisions`, `adviser_ask`

## How it works

- Project state and the Admiral designation are stored in a durable Cordis **storage domain** (`sessioncaptain`).
- Control runs over live agents (`ctx.agents`): messaging via `agent.followup`, interruption via `agent.cancel`, and monitoring via `agent/status`.
- Session reuse uses the host `sessionQuery` service (`searchSessions` + `readTitleSnapshots`); new sessions are created with `ctx.agents.create` and attached to the project's workspace.
- **Realtime push**: on an Executor turn end the Captain is woken with a progress note, and on a Captain turn end the Admiral is woken (throttled by `realtimePushThrottleSec`, toggled by `realtimePush`).

## MAX media attachments

The MAX channel accepts not only text but also photos, videos, audio messages and files:

- **Image** → saved with `ctx.attachments.saveImage` and sent to the agent as an `ImageBlock` (deepseek-flash accepts images).
- **Audio** → the original is saved as a `FileBlock`; transcription comes from MAX's `transcription` field when present, otherwise from local `faster-whisper` (CUDA, falls back to CPU) and is added to the message text.
- **Video** → direct URL via `GET /videos/{token}`, original saved as `FileBlock`, audio transcribed with Whisper, and up to `maxMediaFrames` keyframes (default 4) attached as images.
- **File** → saved verbatim as a `FileBlock`; the model sees the usual read-only attachment path.
- **Forwarded messages** (`link.type = forward`) → text and attachments are read from `link.message` (MAX leaves `body` empty for forwards).

Media settings (all optional): `mediaEnabled` (true), `maxMediaMb` (50), `maxVideoSec` (300), `maxMediaFrames` (4), `mediaTimeoutSec` (300), `mediaPython` (auto-detected venv). Diagnostics go to `%TEMP%\\session-captain-media.log`. Video frames and transcription need the Python env with `faster-whisper`, `av` and Pillow (`Maximus_AI_Assistent\\.venv-win` by default).

## Settings GUI

Open **Settings → Session captain** in the Web GUI to view and change the plugin settings (time budgets, loop avoidance, attempt limits) and to see the role/tool reference and the website link. The form reads and writes the plugin config through a loopback-only endpoint; it falls back to a reference when the endpoint is unavailable.

## Permissions & safety

Every action is gated by the session's permission preset, mirroring the harness's own sandbox modes:

| Required mode | Actions |
| --- | --- |
| `read-only` | `captain_project_list`, `captain_status`, `captain_find_sessions`, `director_report` |
| `workspace-write` | project management, `captain_set_director`, `captain_message`, `executor_report`, `captain_delegate`, `director_delegate` |
| `danger-full-access` | `captain_interrupt`, `captain_redirect`, `captain_project_delete` |

Critical (destructive) actions — interrupting, redirecting, or deleting a project — additionally ask for approval through the harness approval service before they run.

## Limitations

- A Captain can only control **live** sessions; archived sessions must be opened/resumed first.
- The Settings page is informational; interactive control happens through the agent tools in chat.

## Self-update from GitHub

Starting with 0.8.0 the plugin checks GitHub for a newer version: about 10 seconds after start and then every 6 hours it reads the releases of https://github.com/vsduh/dsh-session-captain-seologia (falling back to the highest semver tag when there are no releases) and compares the newest version with its own `package.json` version using semver.

- When a newer version exists, an in-app banner appears: «Доступно обновление плагина «Капитан (dsh-session-captain-seologia)»: вышла новая версия X — обновиться?» with **Обновить** and **Позже** buttons and a "Что нового" link (the release body). "Позже" hides the notice until the next version.
- **Обновить** downloads the tag archive from codeload.github.com, verifies `package.json` name/version inside it, replaces the plugin files (identical files are skipped; local files such as `memory/*.local.md` are never deleted) and calls DSH HMR (`ctx.hmr.runExclusive(() => hmr.reconcileProfile())`) to hot-reload the plugin. If HMR is unavailable, the banner asks to restart DeepSeek Harness.
- Agent tools `captain_update_status` and `captain_update_install` expose the same check/install; the model is told about an available update through a short system-prompt section. Installation is only started with the user's consent.

Optional config keys in the `session-captain` block: `updateCheckEnabled` (default `true`), `updateCheckIntervalMinutes` (`360`, minimum 5), `updateCheckStartDelaySec` (`10`), `githubToken` (private repositories / API limits). State and log: `%USERPROFILE%\.dsh\plugin-updates\`.

To publish a version: bump `version` in `package.json`, commit, tag `vX.Y.Z`, push the tag and create a GitHub Release with that tag; its body is shown as "Что нового". Users who already have 0.8.0+ need no manual action; users of older versions must install the updated release once by hand (release zip → Plugins → Add plugin → local directory).

## Disclaimer

The plugin is provided as is. The author assumes no obligations for the consequences the user may incur as a result of any scenarios of its use.

## License

MIT
