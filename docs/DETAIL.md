# Session captain

Coordinate DeepSeek Harness sessions as a project.

Author: Viacheslav D — [www.SEOlogia.pro](https://www.SEOlogia.pro)

## What it does

- A **project** is a named group of sessions: one **Captain** and several **Executors**.
- The **Captain** monitors Executors (live/running state, attempts, loop warnings) and controls them — send messages, interrupt, or redirect to a new approach. Communication is two-way: Executors report back with `executor_report`.
- A workspace **Director** orchestrates every project with an aggregated report and can delegate work globally.
- **Time budgets** — separately for the Captain and for Executors, per attempt and per session.
- **Loop avoidance** — a session that repeats the same tool calls or the same answer is nudged to change approach, then interrupted if it keeps looping.
- **Attempt limits** — after a configured number of attempts a session must change approach.
- **Find or create** — `captain_delegate` / `director_delegate` search sessions that already worked on a topic and reuse them, or create a new, correctly named session.
- **List sessions** — `captain_list_sessions` shows session ids, titles, live state, and project roles (filters: live only, unassigned only, exclude automated sessions).
- **Progress** — `captain_progress` shows each member's last assistant text, last tool call, and idle time.
- **Settings** — `captain_config` reads or changes global settings; the Settings → Session captain page provides a GUI form for the same values.

## Usage

1. In a session, call `captain_project_create` — it becomes the Captain of a new project.
2. Add Executors with `captain_project_update` (`member_session_ids`); use `captain_list_sessions` to see session ids, titles, and roles.
3. Delegate with `captain_delegate` (reuses a matching session or creates a named one).
4. Optionally designate a Director with `captain_set_director`.
5. Tune budgets and loop/attempt settings in the plugin configuration or per project.

All tools are listed in the Settings → Session captain page.

## Permissions

Actions respect the session's permission preset, mirroring the harness sandbox modes:

- Read-only: list, status, find, and the Director report.
- Workspace write: project management, messaging, delegation, and session creation.
- Full access: interrupt, redirect, and project deletion.

Critical (destructive) actions additionally ask for approval before they run.

## Notes

- Control targets **live** sessions: a session must be open (or resumed) for the Captain to message or interrupt it.
- New sessions are created in the project's directory and attached to its workspace.
- Project state is stored in a durable domain and survives restarts.
