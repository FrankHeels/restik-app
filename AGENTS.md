<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Порядок работы над Restik

1. Перед началом работы изучи [спецификацию](docs/restik-spec.md) и [план реализации](docs/restik-plan.md). Сверь требования, текущие отметки, зависимости и критерии приёмки.
2. Выполняй задачи и подзадачи по порядку номеров. Начни с первой открытой подзадачи, для которой выполнены зависимости. Если работа заблокирована, оставь пункт открытым, укажи причину в плане и переходи к следующей независимой подзадаче.
3. После проверки каждой подзадачи сразу замени `[ ]` на `[x]` в плане и кратко укажи, чем подтверждён результат. Непроверенные пункты оставляй открытыми.
4. Отметь задачу выполненной, когда закрыты все её подзадачи. Отметь этап выполненным, когда закрыты все его задачи и пройдена приёмка. При регрессии снова открой затронутый пункт и его родительские пункты по [правилам ведения плана](docs/restik-plan.md#как-вести-план).

## Интерфейс и UI SDK

- Перед использованием UI SDK следуй навыку ui-sdk, если он установлен. Если нет, прочитай node_modules/@ui-sdk/core/skills/ui-sdk/SKILL.md.
- Прочитай node_modules/@ui-sdk/react/docs/llms.txt и документацию используемых компонентов этой версии.
- Перед созданием нового компонента найди нужные разделы по заголовкам в node_modules/@ui-sdk/react/docs/core.md и прочитай node_modules/@ui-sdk/react/docs/rendering.md.
- Для интерактивных элементов сначала проверь готовые компоненты UI SDK. Импортируй их из отдельных модулей, например @ui-sdk/react/dialog. Не используй корневой импорт @ui-sdk/react. Для простой разметки используй семантический HTML.
- В Next.js ставь "use client" на границе компонентов с состоянием, обработчиками или доступом к window. Проверяй сенсорное управление, фокус, клавиатуру, контраст, длинный русский текст и безопасные отступы Telegram.
