# Coverage for ChatGPT and Claude

One folder, two packages: the Coverage connector (`/api/mcp`) plus seven skills that work the same in both apps.

| File | Used by |
|---|---|
| `skills/` | both |
| `plugin.json`, `mcp.json`, `assets/` | ChatGPT and Codex (Agent Plugins format, with the listing and review cases) |
| `.claude-plugin/plugin.json`, `.mcp.json` | Claude Code and Cowork |

**Skills:** get-started, daily-plan, prep-for-a-chat, log-a-chat, write-outreach, check-applications, weekly-review.

Just want to connect your account? You don't need this folder: see https://banker-dashboard-three.vercel.app/connectors.

Install in Claude Code:

```
/plugin marketplace add Nathangong-coder/banker-dashboard
/plugin install coverage@recruitify
```

**Make the upload files:** `npm run pack:chat` checks every limit and writes `dist/coverage-chatgpt-<version>.zip` and
`dist/coverage-claude-<version>.zip`. Add the demo video with `npm run pack:chat -- --demo-url https://…`. Steps and
paste-in answers for both directories: `docs/store-submissions.md`.

Working on the tracker spreadsheet itself, on your computer? That's the separate `recruitify` plugin.
