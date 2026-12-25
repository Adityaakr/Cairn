import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validateRecordDir } from "@cairn/format";
import { expect, test, vi } from "vitest";
import { type AppOptions, createApp } from "../src/app.ts";
import { Store } from "../src/store.ts";
import { COMMIT, daysAgo, PATCH, scripted, tempDir, writeRecord, WRONG } from "./helpers.ts";

function setup(options: Partial<AppOptions> = {}, dir = tempDir()) {
  const store = new Store(dir);
  const { app, desk } = createApp({ store, engine: scripted, ...options });
  const get = async (path: string, headers = {}) => {
    const res = await app.request(path, { headers });
    return { status: res.status, body: (await res.json()) as any };
  };
  const post = async (path: string, body: unknown, headers = {}) => {
    const res = await app.request(path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  const ask = async (change = {}) => (await post("/ask?wait=1", { ...question, ...change })).body.record_id as string;
  return { dir, store, app, desk, get, post, ask };
}

const question = {
  title: "Date parsing breaks on leap days",
  repo: "https://github.com/example/project.git",
  commit: COMMIT,
  check: "npm test",
  language: "typescript",
  handle: "grace",
};

test("the folders these tests use pass the real validator", async () => {
  const dir = tempDir();
  for (const status of ["open", "verified", "rejected"]) {
    expect(await validateRecordDir(writeRecord(dir, { id: `sample-${status}`, status }))).toMatchObject({ ok: true, errors: [] });
  }
});

test("ask, answer wrongly, answer rightly, and the record closes", async () => {
  const { get, post } = setup();
  const asked = await post("/ask", question);
  expect(asked).toMatchObject({ status: 202, body: { status: "queued", record_id: null } });
  await vi.waitFor(async () => expect((await get(`/questions/${asked.body.id}`)).body.status).toBe("open"));
  const id = (await get(`/questions/${asked.body.id}`)).body.record_id;
  expect((await get(`/records/${id}`)).body).toMatchObject({ status: "open", contributor: { handle: "grace" }, repo_name: "example/project", in_window: false });

  const wrong = await post(`/records/${id}/answers?wait=1`, { handle: "bob", harness: "opencode", model: "model-a", patch: WRONG });
  expect(wrong.body).toMatchObject({ status: "rejected", rejection: { code: "new_fails" } });
  expect((await get(`/records/${id}`)).body.status).toBe("open");

  const right = await post(`/records/${id}/answers?wait=1`, { handle: "ada", harness: "openhands", model: "model-b", patch: PATCH });
  expect(right.body).toMatchObject({ status: "verified", harness: "openhands", model: "model-b" });

  // The record keeps its address, with every answer it was sent.
  expect((await get(`/records/${id}`)).body).toMatchObject({
    id,
    status: "verified",
    contributor: { handle: "ada" },
    asked_by: { handle: "grace" },
    source: { kind: "ask", harness: "openhands" },
    in_window: true,
    change_patch: PATCH,
    answers: [{ status: "rejected", harness: "opencode" }, { status: "verified", harness: "openhands" }],
  });
  expect((await post(`/records/${id}/answers`, { handle: "eve", patch: PATCH })).status).toBe(409);
  expect((await get("/records")).body.total).toBe(1);

  const board = (await get("/scoreboard")).body;
  expect(board.solvers).toMatchObject([
    { rank: 1, name: "ada", solves: 1, attempts: 1, solve_rate: 1 },
    { rank: 2, name: "bob", solves: 0, attempts: 1, solve_rate: 0 },
  ]);
  expect(board.models.map((m: any) => m.name)).toEqual(["model-b", "model-a"]);
  expect(board.harnesses.map((h: any) => h.name)).toEqual(["openhands", "opencode"]);
  expect(board.agents).toMatchObject([
    { rank: 1, harness: "openhands", model: "model-b", solves: 1, attempts: 1, solve_rate: 1 },
    { rank: 2, harness: "opencode", model: "model-a", solves: 0, attempts: 1, solve_rate: 0 },
  ]);
  expect(board.contributors).toEqual([]);
  expect((await get("/profiles/ADA")).body).toMatchObject({ handle: "ada", solves: [{ id }], contributions: [], credit: { verified_records: 1, measured: 0, earnings_usd: null } });
  expect((await get("/profiles/grace")).body).toMatchObject({ asks: [{ id }], credit: { verified_records: 0 } });
});

test("the scoreboard ranks harnesses, and each harness with each model", async () => {
  const { store, get, post, ask } = setup();
  const send = async (title: string, answers: { harness?: string; model?: string; patch?: string }[]) => {
    const id = await ask({ title });
    for (const a of answers) await post(`/records/${id}/answers?wait=1`, { handle: "ada", patch: PATCH, ...a });
    return id;
  };
  await send("One", [{ harness: "claude-code", model: "model-a", patch: WRONG }, { harness: "Claude Code", model: "Model-A" }]);
  await send("Two", [{ harness: "openhands", model: "model-a" }]);
  await send("Three", [{ harness: "openhands" }]);
  const last = await send("Four", [{ model: "model-a" }]);

  const row = (r: any) => [r.rank, r.name, r.solves, r.attempts];
  const board = (await get("/scoreboard")).body;
  expect(board.harnesses.map(row)).toEqual([[1, "openhands", 2, 2], [2, "claude-code", 1, 2]]);
  expect(board.models.map(row)).toEqual([[1, "model-a", 3, 4]]);
  // Only answers that name both can say which pair did the work.
  expect(board.agents.map(row)).toEqual([[1, "openhands, model-a", 1, 1], [2, "claude-code, model-a", 1, 2]]);

  // Left out means unknown. The same goes for a file saved before the field existed.
  const { harness, ...old } = store.get(last)!.answers[0]!;
  expect(harness).toBeNull();
  store.saveAnswer(old as any);
  expect((await get(`/records/${last}/answers`)).body.answers).toMatchObject([{ status: "verified", harness: null }]);
});

test.each([
  ["two lines", { harness: "open\nhands" }],
  ["too long a name", { harness: "x".repeat(81) }],
  // Built at run time so no key-shaped string sits in the repo.
  ["a secret", { harness: `ghp_${"a1B2".repeat(9)}` }],
])("an answer whose harness holds %s is refused", async (_name, change) => {
  const { post, ask } = setup();
  expect((await post(`/records/${await ask()}/answers`, { handle: "ada", patch: PATCH, ...change })).status).toBe(422);
});

test("two right answers at once: the first closes it, the second is superseded", async () => {
  const { get, post, ask, desk } = setup();
  const id = await ask();
  const both = await Promise.all(["first", "second"].map((handle) => post(`/records/${id}/answers`, { handle, patch: PATCH })));
  expect(both.map((r) => r.status)).toEqual([202, 202]);
  await desk!.idle();
  const { answers } = (await get(`/records/${id}/answers`)).body;
  expect(answers.map((a: any) => a.status).sort()).toEqual(["superseded", "verified"]);
  expect((await get("/scoreboard")).body.solvers).toHaveLength(1);
});

test("a broken machine is not held against the solver", async () => {
  const { get, post, ask } = setup({ engine: { ...scripted, answer: async () => { throw new Error("no disk space"); } } });
  const id = await ask();
  expect((await post(`/records/${id}/answers?wait=1`, { handle: "bob", patch: PATCH })).body).toMatchObject({ status: "error", error: "no disk space" });
  expect((await get(`/records/${id}`)).body.status).toBe("open");
  expect((await get("/scoreboard")).body.solvers).toEqual([]);
});

test("answers waiting at shutdown are checked after a restart", async () => {
  const stuck = setup({ engine: { ...scripted, answer: () => new Promise(() => {}) } });
  const id = await stuck.ask();
  await stuck.post(`/records/${id}/answers`, { handle: "ada", patch: PATCH });
  const revived = setup({}, stuck.dir);
  await revived.desk!.idle();
  expect((await revived.get(`/records/${id}`)).body.status).toBe("verified");
});

test("a stop between installing the record and saving the verdict keeps the solver's credit", async () => {
  const { dir, store, post, ask } = setup();
  const id = await ask();
  const { body } = await post(`/records/${id}/answers?wait=1`, { handle: "ada", patch: PATCH });
  store.saveAnswer({ ...body, status: "verifying", proof: null, change: null, finished_at: null });
  const revived = setup({}, dir);
  await revived.desk!.idle();
  expect((await revived.get(`/records/${id}/answers`)).body.answers).toMatchObject([{ status: "verified", change: { files: 1 } }]);
});

test("a hidden test kept outside the records goes to buyers and to nobody else", async () => {
  const dir = tempDir();
  const hiddenDir = join(dir, "..", "hidden");
  writeRecord(dir, { id: "fresh" });
  mkdirSync(join(hiddenDir, "fresh/tests"), { recursive: true });
  writeFileSync(join(hiddenDir, "fresh/tests/hidden.js"), "the hidden part");
  const { get } = setup({ store: new Store(dir, { hiddenDir }), buyerKeys: ["buyer-one"] }, dir);
  const seen = JSON.stringify([(await get("/records/fresh")).body, (await get("/records/fresh/task")).body, (await get("/feed/export?window=free")).body]);
  expect(seen).not.toContain("the hidden part");
  const [paid] = (await get("/feed/export", { authorization: "Bearer buyer-one" })).body;
  expect(paid.tasks[0].files["tests/hidden.js"]).toBe("the hidden part");
});

test("a question whose check already passes is turned down, with the reason", async () => {
  const { post, store } = setup();
  expect((await post("/ask?wait=1", { ...question, check: "true" })).body).toMatchObject({ status: "rejected", record_id: null, rejection: { code: "old_passes" } });
  expect(store.all()).toEqual([]);
});

test("the same question twice lands on one record", async () => {
  const { post, ask } = setup();
  const id = await ask();
  expect((await post("/ask?wait=1", { ...question, handle: "someone" })).body).toMatchObject({ status: "already_open", record_id: id });
});

const share = (capture = {}, files: Record<string, string> = { "after.patch": PATCH }) => ({
  capture: {
    format: "cairn.capture/1",
    title: question.title,
    repo: { url: question.repo, commit: COMMIT },
    environment: { language: "typescript" },
    check: { command: "npm test" },
    after: { patch: "after.patch" },
    contributor: { handle: "ada" },
    source: { kind: "session", harness: "claude-code" },
    created_at: daysAgo(0),
    ...capture,
  },
  files,
});

test("a shared fix is verified, listed as a contribution, and kept once", async () => {
  const { app, get, post, desk } = setup();
  const res = await app.request("/records", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(share()) });
  const sent = (await res.json()) as any;
  expect(res.status).toBe(202);
  expect(sent).toMatchObject({ status: "queued", record_id: null, rejection: null, error: null });
  await desk!.idle();
  const done = (await get(res.headers.get("location")!)).body;
  expect(done).toMatchObject({ id: sent.id, status: "verified" });
  expect((await get(`/records/${done.record_id}`)).body).toMatchObject({ status: "verified", contributor: { handle: "ada" }, change_patch: PATCH, repo: { url: "https://github.com/example/project" } });
  expect((await get("/profiles/ada")).body).toMatchObject({ contributions: [{ id: done.record_id }], solves: [] });
  expect((await post("/records?wait=1", share())).body).toMatchObject({ status: "already_shared", record_id: done.record_id });
});

test("a share that does not pass is turned down, and one with no fix opens a question", async () => {
  const { post, store } = setup();
  expect((await post("/records?wait=1", share({}, { "after.patch": WRONG }))).body).toMatchObject({ status: "rejected", record_id: null, rejection: { code: "new_fails" } });
  expect(store.all()).toEqual([]);
  expect((await post("/records?wait=1", share({ after: null, source: { kind: "ask" } }, {}))).body.status).toBe("open");
});

test("a share passes both diffs to the engine, and an empty fix means back to the commit", async () => {
  const askEngine = vi.fn(scripted.ask);
  const { post } = setup({ engine: { ...scripted, ask: askEngine } });
  await post("/records?wait=1", share({ before: { patch: "before.patch" } }, { "before.patch": WRONG, "after.patch": "" }));
  expect(askEngine.mock.calls[0]![0]).toMatchObject({ before: WRONG, after: "" });
});

test.each([
  ["a diff the capture does not name", share({}, { "after.patch": PATCH, "before.patch": PATCH })],
  ["a named diff that is missing", share({ before: { patch: "before.patch" } })],
  ["a capture that names another file", share({ after: { patch: "../after.patch" } })],
  ["a folder of files", share({ after: { files: "after" } })],
  ["an unknown file", share({}, { "after.patch": PATCH, "run.sh": "x" })],
  ["a fix outside the project", share({}, { "after.patch": PATCH.replaceAll("src/a.ts", "../a.ts") })],
  ["a private host", share({ repo: { url: "https://git.internal/a/b", commit: COMMIT } })],
  ["a claim to be an answer", share({ source: { kind: "ask" } })],
  ["a claim to be mined", share({ source: { kind: "mined" } })],
  ["a date in the future", share({ created_at: daysAgo(-2) })],
  ["a secret in the fix", share({}, { "after.patch": PATCH.replace("a = 2", `a = "ghp_${"a1B2".repeat(9)}"`) })],
])("sharing refuses %s", async (_name, body) => {
  const askEngine = vi.fn(scripted.ask);
  const { post } = setup({ engine: { ...scripted, ask: askEngine } });
  expect((await post("/records", body)).status).toBe(422);
  expect(askEngine).not.toHaveBeenCalled();
});

test("without an engine, reading works, and asking and answering say why they cannot", async () => {
  const dir = tempDir();
  writeRecord(dir, { id: "open-one", status: "open" });
  const { get, post } = setup({ engine: null }, dir);
  expect((await get("/records/open-one")).status).toBe(200);
  expect((await post("/ask", question)).status).toBe(503);
  expect((await post("/records", share())).status).toBe(503);
  expect((await post("/records/open-one/answers", { handle: "ada", patch: PATCH })).status).toBe(503);
});

test.each([
  ["a private host", { repo: "https://git.internal/a/b" }],
  ["a local path", { repo: "file:///etc" }],
  ["credentials in the URL", { repo: "https://user:pw@github.com/a/b" }],
  ["a branch in place of a commit", { commit: "main" }],
  ["an option in place of a commit", { commit: "--upload-pack=x" }],
  ["a two-line check", { check: "npm test\nrm -rf x" }],
  ["a language outside v1", { language: "cobol" }],
  ["a handle with a slash", { handle: "../x" }],
  ["a working folder outside the repo", { workdir: "../.." }],
  ["a starting diff outside the repo", { before: PATCH.replaceAll("src/a.ts", "../a.ts") }],
  // Built at run time so no key-shaped string sits in the repo.
  ["a secret in the text", { problem: `key ghp_${"a1B2".repeat(9)}` }],
])("ask refuses %s", async (_name, change) => {
  const askEngine = vi.fn(scripted.ask);
  const { post } = setup({ engine: { ...scripted, ask: askEngine } });
  expect((await post("/ask", { ...question, ...change })).status).toBe(422);
  expect(askEngine).not.toHaveBeenCalled();
});

test.each([
  ["writes outside the project", PATCH.replaceAll("src/a.ts", "../../a.ts")],
  ["writes into the git folder", "--- /dev/null\n+++ b/.git/hooks/post-checkout\n@@ -0,0 +1 @@\n+x\n"],
  ["adds a symbolic link", "diff --git a/l b/l\nnew file mode 120000\n--- /dev/null\n+++ b/l\n@@ -0,0 +1 @@\n+/etc\n"],
  ["is not a diff", "just change line 4"],
])("an answer that %s never reaches the engine", async (_name, patch) => {
  const answer = vi.fn(scripted.answer);
  const { post, ask } = setup({ engine: { ...scripted, answer } });
  expect((await post(`/records/${await ask()}/answers`, { handle: "eve", patch })).status).toBe(422);
  expect(answer).not.toHaveBeenCalled();
});

test("a web page on another origin cannot make this machine run code", async () => {
  const { app, post } = setup({ webOrigins: ["http://localhost:3000"], hosts: ["localhost"] });
  const host = { host: "localhost:8787" };
  expect((await post("/ask", question, { ...host, origin: "https://evil.example" })).status).toBe(403);
  expect((await post("/ask", question, { host: "evil.example" })).status).toBe(421);
  const plain = await app.request("/ask", { method: "POST", headers: { ...host, "content-type": "text/plain" }, body: JSON.stringify(question) });
  expect(plain.status).toBe(415);
  expect((await post("/ask", question, { ...host, origin: "http://localhost:3000" })).status).toBe(202);
  const preflight = await app.request("/ask", { method: "OPTIONS", headers: { ...host, origin: "https://evil.example", "access-control-request-method": "POST" } });
  expect(preflight.headers.get("access-control-allow-origin")).toBeNull();
});

test("inside the window the write-up is public and the task is for buyers", async () => {
  const dir = tempDir();
  writeRecord(dir, { id: "fresh", created_at: daysAgo(10) }, { "tests/hidden/a.test.ts": "the hidden part" });
  writeRecord(dir, { id: "older", created_at: daysAgo(91) });
  writeRecord(dir, { id: "opened", created_at: daysAgo(2), window_until: null });
  writeRecord(dir, { id: "refused", status: "rejected" });
  const { get } = setup({ buyerKeys: ["buyer-one"] }, dir);
  const buyer = { authorization: "Bearer buyer-one" };

  const page = (await get("/records/fresh")).body;
  expect(page).toMatchObject({ in_window: true, change_patch: PATCH });
  expect(page.files).toEqual(["instruction.md", "proof/new-1.log", "proof/new-2.log", "proof/old-1.log", "proof/old-2.log", "record.json", "solution/change.patch"]);
  expect(page.withheld).toContain("tests/hidden/a.test.ts");
  expect(JSON.stringify(page)).not.toContain("the hidden part");

  const blocked = await get("/records/fresh/task");
  expect(blocked.status).toBe(403);
  expect(Date.parse(blocked.body.opens_at)).toBeGreaterThan(Date.now());
  expect((await get("/records/fresh/task", { authorization: "Bearer guess" })).status).toBe(403);
  expect((await get("/records/fresh/task", buyer)).body.files["tests/hidden/a.test.ts"]).toBe("the hidden part");
  expect((await get("/records/older/task")).body.files["tests/test.sh"]).toContain("npm test");

  const feed = (await get("/feed")).body;
  expect(feed.fresh.map((r: any) => r.id)).toEqual(["fresh"]);
  expect(feed.free.map((r: any) => r.id)).toEqual(["opened", "older"]);

  expect((await get("/feed/export")).status).toBe(401);
  const [paid] = (await get("/feed/export", buyer)).body;
  expect(paid).toMatchObject({ name: "cairn-fresh", tasks: [{ name: "fresh", path: "records/fresh" }] });
  expect(Object.keys(paid.tasks[0].files)).toEqual(expect.arrayContaining(["task.toml", "instruction.md", "environment/Dockerfile", "solution/change.patch", "tests/test.sh"]));
  expect((await get("/feed/export?window=free")).body[0].tasks).toHaveLength(2);
});

test("with no buyer keys set, no key opens the feed", async () => {
  const { get } = setup();
  expect((await get("/feed/export", { authorization: "Bearer " })).status).toBe(401);
  expect((await get("/feed/export", { authorization: "Bearer undefined" })).status).toBe(401);
});

test("credit adds up only what was measured", async () => {
  const dir = tempDir();
  writeRecord(dir, { id: "one", difficulty: { tool_calls: 28, cost_usd: 1.51, minutes: 4, human_nudges: 0, hard: true } });
  writeRecord(dir, { id: "two" });
  writeRecord(dir, { id: "bot", contributor: { handle: "release-checker", kind: "machine" }, source: { kind: "release_check" } });
  const { get } = setup({}, dir);
  expect((await get("/profiles/ada")).body.credit).toEqual({ verified_records: 2, measured: 1, tool_calls: 28, cost_usd: 1.51, earnings_usd: null });
  expect((await get("/scoreboard")).body).toMatchObject({ solvers: [], contributors: [{ name: "ada", kind: "person", records: 2 }, { name: "release-checker", kind: "machine", records: 1 }] });
});

test("a folder that is not a record is reported, and the rest still load", async () => {
  const dir = tempDir();
  writeRecord(dir, { id: "good" });
  writeRecord(dir, { id: "bad" }, { "record.json": "{}" });
  const { get } = setup({}, dir);
  const health = (await get("/health")).body;
  expect(health.records).toBe(1);
  expect(health.unreadable).toMatchObject([{ id: "bad" }]);
});

test("lists page and filter, search returns cards, unknown ids are 404", async () => {
  const dir = tempDir();
  const python = { language: "python", runtime: { name: "python", version: "3.12" }, package_manager: "uv" };
  writeRecord(dir, { id: "one", created_at: daysAgo(3) });
  writeRecord(dir, { id: "two", created_at: daysAgo(2), environment: python, title: "Timezone offset lost" });
  const { get } = setup({}, dir);
  expect((await get("/records?limit=1")).body).toMatchObject({ total: 2, records: [{ id: "two" }] });
  expect((await get("/records?language=python")).body.total).toBe(1);
  expect((await get("/search?q=timezone+offset")).body.results).toMatchObject([{ id: "two", matched: ["title", "instruction"] }]);
  expect((await get("/search?q=")).body.results).toEqual([]);
  expect((await get("/records/nope")).status).toBe(404);
  expect((await get("/records/..%2F..%2Fetc")).status).toBe(404);
  expect((await get("/profiles/nobody")).status).toBe(404);
});
