# Session captain

Coordinate DeepSeek Harness sessions as a project.

Author: Viacheslav D — [www.SEOlogia.pro](https://www.SEOlogia.pro)

## What it does

- A **project** is a named group of sessions: one **Captain** and several **Executors**.
- The **Captain** monitors Executors (live/running state, attempts, loop warnings) and controls them — send messages, interrupt, or redirect to a new approach. Communication is two-way: Executors report back with `executor_report`.
- A workspace **Admiral** commands every project's Captain with an aggregated report and can delegate work globally.
- An **Adviser** is a read-only role (global or per-project) that watches projects against a decision log, writes memos (`adviser_memo`), and never changes state. The Admiral designates advisers with `captain_set_adviser` and asks them questions with `adviser_ask`; `adviser_overview` is a read-only snapshot and `adviser_decisions` is the direction memory.
- **Time budgets** — separately for the Captain and for Executors, per attempt and per session.
- **Loop avoidance** — a session that repeats the same tool calls or the same answer is nudged to change approach, then interrupted if it keeps looping.
- **Attempt limits** — after a configured number of attempts a session must change approach.
- **Realtime push** — when an Executor finishes a turn, its Captain is woken with a short note; when a Captain finishes, the Admiral is woken. Throttled by `realtimePushThrottleSec` (default 60s) and toggled by `realtimePush`, so leaders do not sit idle while subordinates work.
- **Find or create** — `captain_delegate` / `director_delegate` search sessions that already worked on a topic and reuse them, or create a new, correctly named session.
- **List sessions** — `captain_list_sessions` shows session ids, titles, live state, and project roles (filters: live only, unassigned only, exclude automated sessions).
- **Progress** — `captain_progress` shows each member's last assistant text, last tool call, and idle time.
- **Settings** — `captain_config` reads or changes global settings; the Settings → Session captain page provides a GUI form for the same values.

## Usage

Everything happens in the normal chat — you tell the agent what you need, and it handles the technical part.

1. “Make this session the captain of the project” — it leads the existing project.
2. “Add sessions … to the project” — they become executors.
3. “Assign task …” — the agent finds a matching session or creates a new one.
4. “Show project status / stop session …” — the captain monitors and controls the team.
5. Need a new project? Say “Create project …”.
6. Tune budgets and loop/attempt settings in Settings → Session captain, or per project.

The exact tool names are listed in Settings → Session captain for advanced use.

## Permissions

Actions respect the session's permission preset, mirroring the harness sandbox modes:

- Read-only: list, status, find, and the Admiral report.
- Workspace write: project management, messaging, delegation, and session creation.
- Full access: interrupt, redirect, and project deletion.

Critical (destructive) actions additionally ask for approval before they run.

## Notes

- Control targets **live** sessions: a session must be open (or resumed) for the Captain to message or interrupt it.
- New sessions are created in the project's directory and attached to its workspace.
- Project state is stored in a durable domain and survives restarts.
