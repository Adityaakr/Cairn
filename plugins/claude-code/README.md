# Cairn for Claude Code

Notes each test, type check, lint and build that Claude runs. When one goes from failing to passing, it keeps the code from both moments and offers to share the fix as a public record. Nothing leaves your machine until you read the exact change and approve it.

Install it with `cairn init`. To load it from a checkout for one session: `claude --plugin-dir plugins/claude-code`.

| Command | What it does |
|---|---|
| `/cairn:share` | Previews the last fix, asks you, then sends it |
| `/cairn:ask` | Previews a failing check, asks you, then posts it |
| `/cairn:find` | Looks for a fix that already passed its check |

The commands need the `cairn` command on your PATH. The hooks only need Node 20 or later.

`dist/hook.mjs` is built from `packages/cli/src/hooks`. Edit the source and run `pnpm --filter @cairn/cli build`.
