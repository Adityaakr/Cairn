import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { loadEngine } from "./engine.ts";
import { harborDataset, split } from "./feed.ts";
import { Store } from "./store.ts";

const HELP = `cairn-registry serve  [--records <dir>] [--port 8787] [--host 127.0.0.1]
cairn-registry export --out <dir> [--window free|fresh] [--records <dir>]

serve   Runs the HTTP API over a folder of records.
export  Writes record folders and a Harbor registry.json, ready to hand to a buyer.

Environment
  CAIRN_RECORDS      records folder, if --records is not given
  CAIRN_HIDDEN       folder of hidden tests, outside the public repo
  CAIRN_BUYER_KEYS   comma-separated keys that open the fresh feed over HTTP
  CAIRN_WEB_ORIGINS  comma-separated browser origins allowed to ask and answer
`;

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const list = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    records: { type: "string" },
    port: { type: "string" },
    host: { type: "string", default: "127.0.0.1" },
    out: { type: "string" },
    window: { type: "string", default: "free" },
    help: { type: "boolean", short: "h" },
  },
});
const command = positionals[0] ?? "serve";
const records = resolve(values.records ?? process.env.CAIRN_RECORDS ?? join(repoRoot, "records"));

if (values.help) {
  console.log(HELP);
} else if (command === "serve") {
  await serveCommand();
} else if (command === "export") {
  exportCommand();
} else {
  console.error(HELP);
  process.exitCode = 2;
}

function openStore(): Store {
  return new Store(records, { hiddenDir: process.env.CAIRN_HIDDEN ?? null });
}

async function serveCommand() {
  const port = Number(values.port ?? process.env.PORT ?? 8787);
  const host = values.host;
  const { engine, reason } = await loadEngine();
  const local = ["127.0.0.1", "localhost", "::1"].includes(host);
  const { app } = createApp({
    store: openStore(),
    engine,
    buyerKeys: list(process.env.CAIRN_BUYER_KEYS),
    webOrigins: process.env.CAIRN_WEB_ORIGINS ? list(process.env.CAIRN_WEB_ORIGINS) : ["http://localhost:3000", "http://127.0.0.1:3000"],
    hosts: local ? ["127.0.0.1", "localhost", "[::1]"] : [],
  });
  const server = serve({ fetch: app.fetch, port, hostname: host }, (info) => {
    console.log(`Cairn registry on http://${host}:${info.port}, reading ${records}`);
    if (!engine) console.log(`Asking and answering are off: ${reason}`);
  });
  server.on("error", (err: NodeJS.ErrnoException) => {
    console.error(err.code === "EADDRINUSE" ? `Port ${port} is taken. Pass --port to use another.` : err.message);
    process.exit(1);
  });
}

function exportCommand() {
  if (!values.out || !["free", "fresh"].includes(values.window)) {
    console.error(HELP);
    process.exitCode = 2;
    return;
  }
  const store = openStore();
  const chosen = split(store.all())[values.window as "free" | "fresh"];
  const out = resolve(values.out);
  const dataset = harborDataset(store, chosen, `cairn-${values.window}`, values.window === "free" ? "Cairn records past their 90-day window, open to everyone." : "Cairn records from the last 90 days.");
  mkdirSync(out, { recursive: true });
  for (const task of dataset[0]!.tasks) {
    for (const [path, content] of Object.entries(task.files)) {
      const target = join(out, task.path, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content, { mode: path.endsWith(".sh") ? 0o755 : 0o644 });
    }
  }
  const registry = dataset.map((d) => ({ ...d, tasks: d.tasks.map(({ name, path }) => ({ name, path })) }));
  writeFileSync(join(out, "registry.json"), `${JSON.stringify(registry, null, 2)}\n`);
  console.log(`${chosen.length} ${chosen.length === 1 ? "task" : "tasks"} written to ${out}`);
}
