# Editorial Calendar for Paseo

A workspace-scoped Markdown editorial calendar and asset previewer shared by humans and AI agents in Paseo.

## Features

- **Workspace-scoped bindings**: Bind each Paseo workspace to its own Markdown schedule file (`schedule.md`, `content/schedule.md`, etc.) and optional delivery/draft directories.
- **Month calendar & list views**: Drag-and-drop rescheduling on the calendar grid, status filters, sorting, search, and side-by-side detail panel for copy and images.
- **Human + Agent dual guide**:
  - One-click sample `schedule.md` onboarding and an in-panel Guide modal (`?`).
  - Automatic `agent.open.before` system prompt injection for bound workspaces (opt-out per workspace).
  - Self-describing HTML comment headers in generated schedule files.
- **Cross-platform**: Works on macOS, Windows, and Linux; macOS system share menu uses built-in AppKit JXA with zero compilation dependencies and hides automatically on other platforms.

## Development

```bash
npm run typecheck
npm test
```

## License

MIT
