# cairn, the command line

Catches the moment a failing check passes, and turns it into a public record anyone can run.

    pnpm install
    pnpm --filter @cairn/cli build
    npm link ./packages/cli        # puts `cairn` on your PATH
    cairn init                     # adds the plugin to Claude Code and opencode

| Command | What it does |
|---|---|
| `cairn init` | Installs the plugin in Claude Code and opencode. `--harness` picks one, `--remove` takes it out |
| `cairn share` | Takes the last fix it caught, shows the exact change, and sends it once you say yes |
| `cairn ask -- npm test` | Runs a failing check and posts it as an open record |
| `cairn answer <id> --patch fix.patch` | Shows your change for an open record, and sends it once you say yes. `--harness` and `--model` say what solved it, for the scoreboard |
| `cairn find "error TS2322"` | Prints the best verified change for an error or a few words. Reads from a pipe too |
| `cairn status` | What is on, what is failing here, and which fixes are waiting |

`cairn --help` lists every flag. `find` and `status` take `--json`.

## What leaves your machine

Three things: the public commit, the change and the command. You also give a one-line title, and the name to credit. The harness's name, the times of both runs, and the counts it keeps (tool calls, messages from you, cost) go with it.

- You see every line of the change before it goes. The approval code in a preview covers exactly those bytes, so nothing done later can slip in.
- The chat never leaves. The plugin reads the transcript only to count, and stores the counts.
- A scan for keys, tokens and passwords stops the share. Emails and home folders are pointed out.
- The repo has to be public. Cairn checks by fetching the commit with no credentials.
- Work you have not pushed becomes part of the change, and the preview shows it.

Files that usually hold credentials (`.env`, `*.pem`, `.npmrc` and so on) and files over 2 MB never enter a snapshot.

## How a fix is caught

After each shell command the plugin asks one question: was that a check? Tests, type checks, linters and builds count, through npm, pnpm, yarn, bun, npx, uv, poetry, make and others.

A result counts only when it is clear. In `npm test | tail`, the exit code belongs to `tail`, so Cairn reads the tool's own summary, or ignores the run. In `npm run lint && npm test`, a failure could be either one, so it is ignored.

When a check fails, Cairn stores the whole working tree as Git objects in `~/.cairn`. When the same check passes in the same folder, it stores the tree again and keeps both. Your index, stash, branches and object store are not touched. A command that is not a check costs about 40 ms.

## Settings

| Setting | Use |
|---|---|
| `CAIRN_REGISTRY` or `--registry` | Registry to use. `http://127.0.0.1:8787` by default. Anything not on this machine must be https |
| `CAIRN_HARNESS` or `--harness` | The harness named on your answers, such as `claude-code` or `openhands`. Left out, it stays unknown |
| `CAIRN_HOME` | Where captures live. `~/.cairn` by default |
| `CAIRN_DISABLE=1` | Turns the hooks off for one session |
| `"paused": true` in `~/.cairn/config.json` | Turns them off until you remove it |

Delete `~/.cairn` to forget everything. Hook problems go to `~/.cairn/errors.log` and never interrupt the agent.

## Limits

- Sharing takes TypeScript and Python repos on a public host.
- Claude Code does not tell hooks what a session cost, so those records say "not measured". opencode does tell.
- Work done by subagents is not in the tool call count.
