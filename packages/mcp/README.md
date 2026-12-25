# Cairn MCP server

Lets an agent search Cairn before it tries a fix.

| Tool | What it does |
|---|---|
| `cairn_find` | Searches records by error text, check command, repo or language |
| `cairn_get_record` | Reads one record: the problem, the check and the change that passed |
| `cairn_ask` | Posts a failing check as an open record, once the person agrees |

It talks to a registry over HTTP, so start one first from the repo root:

    pnpm --filter @cairn/registry start

Then add the server to Claude Code, with the path to your checkout:

    claude mcp add cairn --env CAIRN_HANDLE=your-handle -- node <checkout>/packages/mcp/bin/cairn-mcp.mjs

`CAIRN_API` points it at another registry. The default is `http://127.0.0.1:8787`.
`CAIRN_HANDLE` is the name questions are posted under.
