# Cairn for opencode

Does what the Claude Code plugin does, and also records what the session cost, because opencode reports it.

Install it with `cairn init --harness opencode`, or copy `cairn.js` to `~/.config/opencode/plugins/`.

`cairn.js` is built from `packages/cli/src/hooks/opencode.ts`. Edit the source and run `pnpm --filter @cairn/cli build`.
