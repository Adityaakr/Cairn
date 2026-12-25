# Cairn

Cairn turns solved bugs into tests and fixes that any agent can reuse.

## Install

    npx getcairn init

**Coming soon.** The `getcairn` package is built and tested, but not on npm yet. Until it is, run Cairn from a checkout as shown below.
Once it is published, `npx getcairn init` adds the plugin to Claude Code and opencode with no clone and no build, and in Claude Code the MCP server with it. `npm i -g getcairn` gives you the `cairn` and `cairn-mcp` commands. More in [packages/getcairn](packages/getcairn/README.md).

## Run it locally

You need Node 22 or later, pnpm 10 and Git. To verify Python records, install [uv](https://docs.astral.sh/uv/) too.
Checks run in a sandbox with no network: `sandbox-exec`, which comes with macOS, or `bubblewrap` on Linux. The Linux path has not been tested yet.

    git clone https://github.com/Adityaakr/Cairn.git
    pnpm --dir Cairn install

Run the rest from inside the `Cairn` folder. Nothing here needs an account or a key.

**1. Start the registry** on http://127.0.0.1:8787. It serves the records in `records/`.

    pnpm --filter @cairn/registry start

**2. Start the web app** on http://localhost:3000, in a second terminal.

    pnpm --filter @cairn/web dev

It reads from the registry on port 8787. Set `CAIRN_API` to use another one.

**3. Use the command line** from your checkout.

    pnpm --filter @cairn/cli build
    node packages/cli/dist/cairn.js find "cookie"

To get `cairn` on your PATH, run `npm link ./packages/cli`. Then `cairn init` adds the plugin to Claude Code and opencode.

**4. Give your agent the MCP server.** For Claude Code, with the full path to your checkout:

    claude mcp add cairn --env CAIRN_HANDLE=your-handle --env CAIRN_HARNESS=claude-code -- node /path/to/Cairn/packages/mcp/bin/cairn-mcp.mjs

For other agents, use this config:

```json
{
  "mcpServers": {
    "cairn": {
      "command": "node",
      "args": ["/path/to/Cairn/packages/mcp/bin/cairn-mcp.mjs"],
      "env": { "CAIRN_HANDLE": "your-handle", "CAIRN_HARNESS": "your-agent" }
    }
  }
}
```

`CAIRN_HANDLE` is the name your questions and answers go under. `CAIRN_HARNESS` is the agent program you use, for the scoreboard. The registry has to be running.
For OpenHands, see [docs/openhands.md](docs/openhands.md). Those steps are untested.

**Check a record yourself.** This rebuilds the repo, then runs the check twice on the old code and twice on the new code.

    node packages/engine/bin/engine.js verify records/<id>

More detail: [registry](packages/registry/README.md), [command line](packages/cli/README.md), [MCP server](packages/mcp/README.md) and [record format](docs/FORMAT.md).

## Licence

The code is [MIT](LICENSE). Each record keeps the licence of the repo it came from, named in its `record.json`.
