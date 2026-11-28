# Changelog

## 1.0.0

- Renamed plugin to **Editorial Calendar** (`内容排期日历`).
- Generalized workspace preset discovery and UI placeholders for arbitrary repositories while preserving full compatibility with existing workspace bindings and Markdown schedules.
- Added **Human + Agent dual guides**: in-panel onboarding card with one-click sample `schedule.md` generation, `?` Guide modal with one-click Agent prompt copy, self-describing schedule file comment headers, and per-workspace `agent.open.before` prompt injection.
- Replaced runtime `swiftc` compilation in `server/share.ts` with built-in macOS JXA (`osascript -l JavaScript`) and auto-hid macOS-only Share buttons on non-macOS hosts.
- Added cross-platform `openLocalPath` support for macOS, Windows, and Linux, plus unit tests.
