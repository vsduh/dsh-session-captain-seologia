# Memory — dsh-session-captain-seologia

Файл ключевых фактов и решений. Читать перед доработкой.

## Владелец / публикация

- Автор: **Viacheslav D**, сайт **www.SEOlogia.pro**.
- Репозиторий: https://github.com/vsduh/dsh-session-captain-seologia
- Пакет: `dsh-session-captain-seologia` (npm-имя строчными; бренд «SEOlogia» в описании/заголовке).
- Лицензия: MIT, дисклеймер «as is / no obligations» в README и в описании репозитория.

## Критическое ограничение платформы

Бандл, установленный в профиль (симлинк из рабочей папки), **не может импортировать** пакеты, лежащие в `app.asar` (`@deepseek-ai/*`, `zod`). Поэтому:

- никаких `import` из `@deepseek-ai/*` и `zod` в `index.js`;
- `defineTool` заменён ручной сборкой `ToolDefinition` (name/description/parameters JSON Schema/output.render/execute);
- `createUserMessage` заменён ручным `{ id, role:'user', content, source:{kind:'form'} }`;
- домен-спека строится вручную (`name`, `version`, `global`, `tables`), с zod-совместимыми валидаторами (`.parse`, `.safeParse`);
- `Config` (schemastery) не экспортируется → нет авто-формы настроек; конфиг через `captain_config` / `configEditor` / `cordis.patch.yml`.

## Архитектура

- Только `node:crypto` (randomUUID) + `ctx`-сервисы.
- Хранилище: `ctx.storageDomain.open(domainSpec)`, домен `sessioncaptain`, таблица `projects`, глобальный `director`.
- Индексы в памяти: `captainProjects` (sessionId→Set<projectId>), `memberProjects` (sessionId→Set<projectId>), `directorSessionId`.
- Движок: `agent/status` (таймеры, попытки), `tools/post-execute` (циклы вызовов), `agent/assistant-stream` (циклы текста), `agent/pre-step` (сброс).
- Контроль: `agent.followup` / `agent.steer` / `agent.cancel({kind:'hook',reason})`.
- Поиск/прогресс: `ctx.sessionQuery` (`listSessions`, `readTitleSnapshots`, `searchSessions`, `readSurface`).
- Создание сессии: `ctx.agents.create({sessionId, meta:{cwd}, agentOptions})` → `workspace.attachSession` → `sessionTitle.rename` → `followup`.
- GUI-конфиг: `webServer.register('/session-captain/config', exact)` — GET/POST, только loopback; запись через `configEditor.edit(ctx.fiber.entry, ...)`.

## Модель прав

- Читать/статус/список: `read-only`.
- Создать/обновить проект, сообщения, делегирование: `workspace-write`.
- Прервать/перенаправить/удалить: `danger-full-access` + `approval.request`.
- Режим читается из `ctx.get('permissionPresets').current(session).resolve(name).sandbox`.

## Операционное

- Хост-код меняется только после перезагрузки: `plugin_manager remove_bundle` + `install_bundle` (симлинк) или рестарт DSH.
- Клиентские изменения — при обновлении страницы (нет dev:web).
- Сессии на диске: `C:\Users\user\.dsh\sessions\<workspace>\<id>\session.v4.jsonl.zstd` (много zstd-фреймов; zstd CLI раскладывает все).
- Текущий профиль: `desktop`. Проект wb-analytics: капитан `session-0341d7e4-a7d1-4f3d-80d2-2f9b2817df58`.

## Стиль

- Код — plain ESM, без сборки; синтаксис проверять `node --check` (через `ELECTRON_RUN_AS_NODE=1` + `$env:DSH_NODE_EXECUTABLE`).
- После правок: syntax-check → commit/push → reload → проверка инструментов.
