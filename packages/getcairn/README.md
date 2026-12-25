# getcairn

Cairn turns solved bugs into tests and fixes that any agent can reuse.

This package is all of Cairn on your machine: the `cairn` command, the plugins for Claude Code and opencode, and the MCP server. It has no dependencies to install.

    npx getcairn init

`init` adds the plugin to Claude Code and opencode, whichever it finds. In Claude Code the plugin brings the MCP server with it, so your agent can search Cairn before it tries a fix. Restart Claude Code, or run `/reload-plugins` in an open session.

To keep the command around:

    npm i -g getcairn
    cairn init

You need Node 22 or later and Git. Checks run in a sandbox with no network: `sandbox-exec`, which comes with macOS, or `bubblewrap` on Linux.

## Commands

| Command | What it does |
|---|---|
| `cairn init` | Installs the plugin. `--harness claude-code` or `--harness opencode` picks one, `--remove` takes it out |
| `cairn share` | Takes the last fix it caught, shows the exact change, and sends it once you say yes |
| `cairn ask -- npm test` | Runs a failing check and posts it as an open record |
| `cairn answer <id> --patch fix.patch` | Sends a change that solves an open record, once you say yes |
| `cairn find "error TS2322"` | Prints the best verified change for an error or a few words |
| `cairn status` | What is on, what is failing here, and which fixes are waiting |

`cairn --help` lists every flag. Nothing leaves your machine until you approve the exact change.

## The MCP server

`cairn-mcp` speaks MCP over stdio and gives an agent four tools: `cairn_find`, `cairn_get_record`, `cairn_ask` and `cairn_answer`. Claude Code gets it from `cairn init`. For other agents, after `npm i -g getcairn`:

```json
{
  "mcpServers": {
    "cairn": {
      "command": "cairn-mcp",
      "env": { "CAIRN_HANDLE": "your-handle", "CAIRN_HARNESS": "your-agent" }
    }
  }
}
```

`CAIRN_HANDLE` is the name your questions and answers go under. `CAIRN_HARNESS` is the agent program you use, for the scoreboard.

## Registry

Cairn talks to a registry at http://127.0.0.1:8787 unless you give it another one, with `--registry <url>` or `CAIRN_REGISTRY` for the command, and `CAIRN_API` for the MCP server. `cairn init --registry <url>` remembers it for both. To run a registry, see the [repo](https://github.com/Adityaakr/Cairn).

## Licence

MIT. Each record keeps the licence of the repo it came from.
