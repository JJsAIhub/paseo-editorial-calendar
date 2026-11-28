Workspace-scoped Markdown editorial calendar and asset previewer for humans and AI agents.

## Features

- **Per-workspace binding**: Bind each workspace independently to a Markdown schedule file (such as `schedule.md`) and optional delivery/draft directories.
- **Month & list views**: Drag cards across dates to reschedule, filter by status, sort by date, and search by title, platform, or notes.
- **Detail preview**: Read linked Markdown copy, inspect images, open local folders, and share images via the macOS system share menu.
- **Human & agent guides**: Built-in `Guide` modal (English and Chinese), one-click sample `schedule.md` creation, comment headers in generated schedule files, and optional `agent.open.before` rule injection for bound workspaces.

## Markdown Format

Both English and Chinese table headers are supported. Surrounding Markdown content is preserved on save:

```markdown
| Title | Platform | Status | Planned | Published | Delivery | Content | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Release notes v1.2 | Blog | ready | 2026-12-01 |  | deliveries/release-v12 |  | Final review done |
| Quickstart guide | YouTube | planned | 2026-12-04 |  |  | drafts/quickstart | Outline ready |
```

- **Dates**: `YYYY-MM-DD`
- **Statuses**: `planned`, `in_progress`, `ready`, `scheduled`, `published`

## Platform Support

- macOS, Windows, and Linux for calendar, Markdown sync, copy/image preview, and folder reveal.
- System image sharing uses built-in macOS JXA and hides automatically on non-macOS hosts.
