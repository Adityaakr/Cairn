import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp, Store } from "@cairn/registry";
import { PATCH, scripted, WRONG } from "../../registry/test/helpers.ts";
import { serve } from "@hono/node-server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, expect, test } from "vitest";

// The real server over stdio, against the real registry over HTTP.
const BIN = fileURLToPath(new URL("../bin/cairn-mcp.mjs", import.meta.url));
const question = {
  title: "Date parsing breaks on leap days",
  repo: "https://github.com/example/project",
  commit: "0123456789abcdef0123456789abcdef01234567",
  check: "npm test",
  language: "typescript",
};

let dir: string;
let api: string;
let http: ReturnType<typeof serve>;
let client: Client;
let store: Store;

async function connect(env: Record<string, string>) {
  const c = new Client({ name: "test", version: "0" });
  await c.connect(new StdioClientTransport({ command: process.execPath, args: [BIN], env: { PATH: process.env.PATH ?? "", ...env } }));
  return c;
}

async function use(name: string, args: Record<string, unknown>, c = client) {
  const res: any = await c.callTool({ name, arguments: args });
  return { text: res.content[0].text as string, isError: res.isError === true };
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "cairn-mcp-"));
  store = new Store(join(dir, "records"));
  const { app } = createApp({ store, engine: scripted });
  http = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" });
  if (!http.listening) await new Promise((r) => http.once("listening", r));
  api = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  client = await connect({ CAIRN_API: api, CAIRN_HANDLE: "grace", CAIRN_HARNESS: "openhands" });
});

afterAll(async () => {
  await client?.close();
  http?.close();
  rmSync(dir, { recursive: true, force: true });
});

test("offers four tools and tells the agent to search first", async () => {
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name).sort()).toEqual(["cairn_answer", "cairn_ask", "cairn_find", "cairn_get_record"]);
  expect(client.getInstructions()).toContain("before you try a fix");
});

test("find nothing, ask, get solved, find the fix", async () => {
  expect((await use("cairn_find", { query: "expected 1 to be 2" })).text).toContain("No record matches");

  const asked = await use("cairn_ask", question);
  const id = asked.text.match(/open record: (\S+)/)![1]!;
  expect(store.get(id)?.record.contributor.handle).toBe("grace");
  expect((await use("cairn_ask", question)).text).toContain("already has a record");
  expect((await use("cairn_get_record", { id })).text).toContain("no passing change yet");

  const res = await fetch(`${api}/records/${id}/answers?wait=1`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ handle: "ada", patch: PATCH }),
  });
  expect(((await res.json()) as any).status).toBe("verified");

  const found = await use("cairn_find", { query: "AssertionError: expected 1 to be 2 at /srv/app/date.test.ts:9:3" });
  expect(found.text).toContain(id);
  expect(found.text).toContain("verified, the change passed");

  // The id the asker was given now holds the fix.
  const record = await use("cairn_get_record", { id });
  expect(record.text).toContain("+export const a = 2;");
  expect(record.text).toContain("Solved by: ada");
  // The instruction holds fenced code, so its own fence has to be longer.
  expect(record.text).toMatch(/`{4,}\n# Date parsing/);
});

test("an answer names its harness, and the scoreboard counts it", async () => {
  const id = (await use("cairn_ask", { ...question, title: "Leap seconds are lost" })).text.match(/open record: (\S+)/)![1]!;

  const wrong = await use("cairn_answer", { id, patch: WRONG, harness: "opencode", model: "model-a" });
  expect(wrong).toMatchObject({ isError: true, text: expect.stringContaining("Turned down. The check still fails.") });

  // With no harness in the call, the one the server was set up with is used.
  const right = await use("cairn_answer", { id, patch: PATCH, model: "model-b" });
  expect(right).toMatchObject({ isError: false, text: expect.stringContaining(`${id} is closed and credited to grace`) });
  expect(store.get(id)?.answers).toMatchObject([
    { status: "rejected", harness: "opencode", model: "model-a" },
    { status: "verified", harness: "openhands", model: "model-b", handle: "grace" },
  ]);
  expect((await use("cairn_get_record", { id })).text).toContain("Solved by: grace in openhands");

  const board: any = await (await fetch(`${api}/scoreboard`)).json();
  expect(board.agents.map((r: any) => [r.name, r.solves])).toEqual([["openhands, model-b", 1], ["opencode, model-a", 0]]);
  expect(await use("cairn_answer", { id, patch: PATCH })).toMatchObject({ isError: true, text: expect.stringContaining("This record is closed") });
});

test("a question that does not fail is not posted", async () => {
  expect(await use("cairn_ask", { ...question, check: "true" })).toMatchObject({ isError: true, text: "Not posted. The check passes." });
});

test("registry refusals reach the agent as readable errors", async () => {
  expect(await use("cairn_ask", { ...question, commit: "main" })).toMatchObject({ isError: true, text: expect.stringContaining("40-character") });
  expect(await use("cairn_get_record", { id: "../../etc" })).toMatchObject({ isError: true, text: "No record with that id." });
});

test("with no registry running, the agent is told to carry on", async () => {
  const lost = await connect({ CAIRN_API: "http://127.0.0.1:9" });
  try {
    const res = await use("cairn_find", { query: "anything" }, lost);
    expect(res.isError).toBe(true);
    expect(res.text).toContain("Carry on without it");
    expect((await use("cairn_ask", question, lost)).text).toContain("which handle");
  } finally {
    await lost.close();
  }
});
