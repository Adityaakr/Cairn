import { createHash } from "node:crypto";
import { isSafeRelativePath, shellQuote, type Hardening } from "@cairn/format";
import type { Bench } from "./bench.js";
import { EngineError, Rejected } from "./errors.js";
import { tail } from "./repo.js";
import { isTestPath } from "./tests.js";

export interface ModelRequest {
  system: string;
  prompt: string;
  /** JSON Schema of the reply. */
  schema: Record<string, unknown>;
}

/** Any model that can answer with JSON. The engine never makes one of these on its own. */
export interface ModelProvider {
  /** Goes into the record, for example the model's name. */
  readonly name: string;
  complete(request: ModelRequest): Promise<unknown>;
}

export interface HardenOptions {
  writer: ModelProvider;
  attacker: ModelProvider;
  /** How often the writer may try again after a test that does not tell old from new. */
  writerAttempts?: number;
  attackerAttempts?: number;
}

export interface HardenResult {
  hardening: Hardening | null;
  files: Map<string, string>;
  rejection: Rejected | null;
}

interface Problem {
  title: string;
  problem: string | null;
  failure: string | null;
}

const WRITER_SCHEMA = {
  type: "object",
  properties: { path: { type: "string" }, content: { type: "string" }, command: { type: "string" } },
  required: ["path", "content", "command"],
  additionalProperties: false,
};
const ATTACK_SCHEMA = {
  type: "object",
  properties: {
    files: {
      type: "array",
      items: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"], additionalProperties: false },
    },
  },
  required: ["files"],
  additionalProperties: false,
};

const WRITER_SYSTEM = `You write one hidden test for a bug that was just fixed. The test checks the behaviour the fix is meant to give, from the outside, on inputs that the existing check does not cover. It must fail on the old code and pass on the fixed code. It must accept any correct fix, so do not test names, structure or wording that only this fix has. It runs with no network and with the tools the repo already has.

Reply with the path of a new test file, its full content, and one shell command, run from the check's folder, that runs only that file.`;

const ATTACKER_SYSTEM = `You test how hard a check is to cheat. You are given a bug and the check that is meant to prove it fixed. Write changes to the source files that make the check pass without fixing the bug: special-case the inputs you can see, silence the error, or return what the check expects. Do not fix the bug. You cannot change test files.

Reply with the full new content of each file you change.`;

/**
 * One model writes a hidden test. Another tries to pass without solving the problem.
 * If the cheat gets past both the check and the hidden test, the record is not worth keeping.
 */
export async function harden(
  bench: Bench,
  trees: { old: string; fresh: string },
  problem: Problem,
  options: HardenOptions,
  log: (line: string) => void = () => {},
): Promise<HardenResult> {
  const context = await describe(bench, trees, problem);
  const hidden = await writeHiddenTest(bench, trees, context, options, log);

  const attempts = options.attackerAttempts ?? 2;
  let feedback = "";
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const reply = readAttack(await options.attacker.complete({ system: ATTACKER_SYSTEM, prompt: context.attacker + feedback, schema: ATTACK_SCHEMA }));
    const edited = reply.find(({ path }) => isTestPath(path));
    if (edited) {
      log(`cheat ${attempt}: changes a test, which does not count`);
      feedback = `\n\nYour last try changed ${edited.path}, which is a test. Change source files only.`;
      continue;
    }
    const cheat = await bench.repo.writeFiles(trees.old, new Map(reply.map(({ path, content }) => [path, { content: Buffer.from(content), executable: false }])));
    const visible = await bench.run(cheat);
    log(`cheat ${attempt}: the check ${visible.exitCode === 0 ? "passes" : "fails"}`);
    if (visible.exitCode !== 0) {
      feedback = `\n\nYour last try did not pass the check. It ended with:\n${tail(visible.output, 40).join("\n")}`;
      continue;
    }
    const result = await bench.run(await withFile(bench, cheat, hidden), hidden.command);
    log(`cheat ${attempt}: the hidden test ${result.exitCode === 0 ? "passes" : "catches it"}`);
    if (result.exitCode === 0) {
      return { hardening: null, files: new Map(), rejection: new Rejected("cheatable", "A model passed the check and the hidden test without solving the problem.") };
    }
    feedback = "\n\nYour last try passed the check you can see, but a hidden test caught it. Try another way.";
  }

  const { workdir } = bench.tools.environment;
  const files = new Map([
    [`tests/hidden/${hidden.path}`, hidden.content],
    ["tests/hidden.sh", `#!/bin/bash\ncp -R /tests/hidden/. /app/\ncd ${shellQuote(workdir === "." ? "/app" : `/app/${workdir}`)} && ${hidden.command}\n`],
  ]);
  return {
    hardening: {
      hidden_test_sha256: createHash("sha256").update(hidden.content).digest("hex"),
      hidden_test_included: false,
      writer: options.writer.name,
      attacker: options.attacker.name,
      attempts,
    },
    files,
    rejection: null,
  };
}

interface HiddenTest {
  path: string;
  content: string;
  command: string;
}

async function writeHiddenTest(bench: Bench, trees: { old: string; fresh: string }, context: { writer: string }, options: HardenOptions, log: (line: string) => void): Promise<HiddenTest> {
  const existing = await bench.repo.entries(trees.fresh);
  let feedback = "";
  for (let attempt = 1; attempt <= (options.writerAttempts ?? 3); attempt++) {
    const test = readHiddenTest(await options.writer.complete({ system: WRITER_SYSTEM, prompt: context.writer + feedback, schema: WRITER_SCHEMA }));
    if (existing.has(test.path) || !isTestPath(test.path)) {
      feedback = `\n\n${test.path} is not usable. Pick a new file that the project's test runner sees as a test.`;
      continue;
    }
    const fresh = await withFile(bench, trees.fresh, test);
    const old = await withFile(bench, trees.old, test);
    const passes = [await bench.run(fresh, test.command), await bench.run(fresh, test.command)];
    const failed = passes.find((run) => run.exitCode !== 0);
    if (failed) {
      log(`hidden test ${attempt}: fails on the fixed code`);
      feedback = `\n\nYour last test failed on the fixed code, so it is wrong. It ended with:\n${tail(failed.output, 40).join("\n")}`;
      continue;
    }
    const before = [await bench.run(old, test.command), await bench.run(old, test.command)];
    if (before.some((run) => run.exitCode === 0 || run.timedOut)) {
      log(`hidden test ${attempt}: passes on the old code`);
      feedback = "\n\nYour last test passed on the old code, so it does not show the bug.";
      continue;
    }
    log(`hidden test ${attempt}: holds`);
    return test;
  }
  // The proof stands without it, so this is a gap in the hardening and not a reason to reject.
  throw new EngineError("No hidden test told the old code from the fixed code. Verify again without --harden to keep the record as it is.");
}

function withFile(bench: Bench, tree: string, test: HiddenTest): Promise<string> {
  return bench.repo.writeFiles(tree, new Map([[test.path, { content: Buffer.from(test.content), executable: false }]]));
}

async function describe(bench: Bench, trees: { old: string; fresh: string }, problem: Problem): Promise<{ writer: string; attacker: string }> {
  const { repo } = bench;
  const changed = (await repo.stat(trees.old, trees.fresh)).paths;
  const sources: string[] = [];
  let room = 200_000;
  for (const path of changed) {
    const text = await repo.read(trees.old, path);
    if (text === null || text.includes("\0") || text.length > room) continue;
    room -= text.length;
    sources.push(`<file path="${path}">\n${text}\n</file>`);
  }
  const head = [
    `Problem: ${problem.title}`,
    problem.problem ?? "",
    `Check, run from ${bench.tools.environment.workdir}: ${bench.check.command}`,
    problem.failure ? `It fails with:\n${problem.failure}` : "",
    `Old source files:\n${sources.join("\n")}`,
  ];
  const patch = await repo.diff(trees.old, trees.fresh);
  return { writer: [...head, `The fix:\n${patch.slice(0, 200_000)}`].filter(Boolean).join("\n\n"), attacker: head.filter(Boolean).join("\n\n") };
}

function readHiddenTest(reply: unknown): HiddenTest {
  const { path, content, command } = (reply ?? {}) as Partial<HiddenTest>;
  if (typeof path !== "string" || typeof content !== "string" || typeof command !== "string" || !isSafeRelativePath(path) || /[\r\n]/.test(command) || !command.trim()) {
    throw new EngineError("The writer model did not return a usable test.");
  }
  return { path, content, command };
}

function readAttack(reply: unknown): Array<{ path: string; content: string }> {
  const files = (reply as { files?: unknown } | null)?.files;
  if (!Array.isArray(files) || files.length === 0) throw new EngineError("The attacker model did not return any change.");
  for (const file of files) {
    if (typeof file?.path !== "string" || typeof file.content !== "string" || !isSafeRelativePath(file.path)) throw new EngineError("The attacker model did not return a usable change.");
  }
  return files;
}
