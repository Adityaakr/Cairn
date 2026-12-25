import {
  RECORD_FORMAT,
  recordId,
  recordSchema,
  renderDockerfile,
  renderInstruction,
  renderSolveScript,
  renderTaskToml,
  renderTestScript,
  scanSecrets,
  windowEnd,
  type CairnRecord,
  type Rejection,
} from "@cairn/format";
import { Bench, type BenchOptions } from "./bench.js";
import { Rejected } from "./errors.js";
import { harden, type HardenOptions } from "./harden.js";
import { detectLicence } from "./licence.js";
import { prove, type ProveResult } from "./prove.js";
import { Repo } from "./repo.js";
import { answerSource, openSource, type Answer, type Source } from "./source.js";
import { compareTests, isDocPath, isTestPath, type TestComparison } from "./tests.js";
import type { GeneratedLock } from "./toolchain.js";

export interface VerifyOptions extends BenchOptions {
  /** Adds a hidden test. Off unless a provider is given. */
  harden?: HardenOptions;
}

export type FileMap = Map<string, string | Buffer>;

export interface VerifyResult {
  status: CairnRecord["status"];
  rejection: Rejection | null;
  /** Null only when the repo could not even be opened. */
  record: CairnRecord | null;
  /** The record folder, ready to write. */
  files: FileMap;
  /** The hidden test, kept apart so nobody publishes it by accident during the buyer window. */
  hidden: FileMap;
}

/** Rebuilds a capture or a record and proves it. */
export async function verify(dir: string, options: VerifyOptions = {}): Promise<VerifyResult> {
  return verifySource(await openSource(dir), options);
}

/** Tries an answer on an open record. If it holds, the result is the same record, now verified. */
export async function verifyAnswer(openRecordDir: string, answer: Answer, options: VerifyOptions = {}): Promise<VerifyResult> {
  return verifySource(await answerSource(openRecordDir, answer), options);
}

interface Trees {
  original: string;
  /** The original code with the final scripts. This is what before.patch holds. */
  before: string;
  /** The same, with the final tests. */
  old: string;
  fresh: string | null;
  comparison: TestComparison;
}

/** Builds the sides from the captured states, and rejects if the final state lost a test. */
export async function buildTrees(bench: Bench, original: string, fresh: string | null): Promise<Trees> {
  const { repo } = bench;
  const base = await repo.baseTree();
  if (fresh === null) {
    const changes = await repo.changes(base, original);
    const held = changes.filter((change) => change.status !== "D" && isTestPath(change.path)).map((change) => change.path);
    return { original, before: original, old: original, fresh: null, comparison: { held, removed: [] } };
  }
  const changes = await repo.changes(original, fresh);
  const comparison = await compareTests(repo, original, fresh, changes);
  if (!changes.some((change) => !isTestPath(change.path) && !isDocPath(change.path))) {
    throw new Rejected("no_code_change", "Nothing but tests or docs changed between the two runs.");
  }

  const before = await withFinalScripts(bench, original, fresh);
  const old = await repo.copyPaths(fresh, before, [...comparison.held, ...comparison.removed]);
  // Tests written before the check first failed belong to the record too.
  const written = (await repo.changes(base, fresh)).filter((change) => change.status !== "D" && isTestPath(change.path)).map((change) => change.path);
  return { original, before, old, fresh, comparison: { ...comparison, held: [...new Set([...comparison.held, ...written])] } };
}

/** The final version of the check includes the package.json scripts it goes through. */
async function withFinalScripts(bench: Bench, original: string, fresh: string): Promise<string> {
  const now = await bench.scripts(fresh);
  const was = await bench.scripts(original);
  if (!now || !was || now.path !== was.path) return original;
  const { scripts: names } = await bench.plan(fresh);
  const changed = names.filter((name) => was.json.scripts?.[name] !== now.json.scripts[name]);
  if (changed.length === 0) return original;
  const scripts = { ...was.json.scripts, ...Object.fromEntries(changed.map((name) => [name, now.json.scripts[name]])) };
  const indent = /^([ \t]+)"/m.exec(was.text)?.[1] ?? "  ";
  const content = Buffer.from(`${JSON.stringify({ ...was.json, scripts }, null, indent)}\n`);
  bench.tools.warnings.push(`The final version of these scripts was used on both sides: ${changed.join(", ")}.`);
  return bench.repo.writeFiles(original, new Map([[was.path, { content, executable: false }]]));
}

async function verifySource(source: Source, options: VerifyOptions): Promise<VerifyResult> {
  const log = options.log ?? (() => {});
  const layout = await Bench.layout(options);
  let bench: Bench | null = null;
  let trees: Trees | null = null;
  try {
    log(`fetching ${source.repo.url} at ${source.repo.commit.slice(0, 10)}`);
    const repo = await Repo.fetch(layout.root, source.repo.url, source.repo.commit, options.fetchFrom);
    const { original, fresh } = await source.load(repo);
    bench = await Bench.open(layout, repo, fresh ?? original, source.wanted, { command: source.check.command, timeoutSec: source.check.timeout_sec }, options);
    trees = await buildTrees(bench, original, fresh);
    await bench.useLock(trees.old, source.locks.old);
    if (trees.fresh) await bench.useLock(trees.fresh, source.locks.fresh);

    const result = await prove(bench, trees, log);
    if (result.rejection) return await assemble(source, bench, trees, result, result.rejection);
    if (!options.harden || !trees.fresh) return await assemble(source, bench, trees, result, null);

    log("writing a hidden test");
    const hardened = await harden(bench, { old: trees.old, fresh: trees.fresh }, { title: source.title, problem: source.problem, failure: result.failure }, options.harden, log);
    if (hardened.rejection) return await assemble(source, bench, trees, result, hardened.rejection);
    return await assemble({ ...source, hardening: hardened.hardening }, bench, trees, result, null, hardened.files);
  } catch (error) {
    if (!(error instanceof Rejected)) throw error;
    if (bench) return await assemble(source, bench, trees, null, error);
    return { status: "rejected", rejection: toRejection(error), record: null, files: new Map(), hidden: new Map() };
  } finally {
    if (bench) await bench.close();
    else await Bench.discard(layout, options);
  }
}

function toRejection(error: Rejected): Rejection {
  return { code: error.code, message: error.message, details: error.details };
}

async function assemble(source: Source, bench: Bench, trees: Trees | null, proven: ProveResult | null, rejected: Rejected | null, hidden: FileMap = new Map()): Promise<VerifyResult> {
  const { repo } = bench;
  const base = await repo.baseTree();
  const entries = trees ? await repo.entries(trees.old) : new Map<string, { mode: string }>();
  const plan = await bench.plan(trees?.fresh ?? trees?.original ?? base);
  const change = trees?.fresh ? await repo.stat(trees.old, trees.fresh) : null;
  const changePatch = trees?.fresh ? await repo.diff(trees.old, trees.fresh) : "";
  const { workdir } = bench.tools.environment;
  const failing = (proven?.failingFiles ?? []).flatMap((path) => [path, `${workdir}/${path}`]).filter((path) => entries.has(path));
  const held = [...new Set([...(trees?.comparison.held ?? []), ...failing])]
    // Tests that live inside the changed code stay with the change. A link has no content to hold.
    .filter((path) => !change?.paths.includes(path) && entries.get(path)?.mode !== "120000")
    .sort();
  const clean = (rejection: Rejection): Rejection => ({ ...rejection, details: rejection.details.slice(0, 50).map((line) => bench.clean(line).slice(0, 500)) });

  const build = (rejection: Rejection | null): CairnRecord =>
    recordSchema.parse({
      format: RECORD_FORMAT,
      id: source.id ?? recordId({ title: source.title, repo: source.repo.url, commit: source.repo.commit, command: source.check.command, change: changePatch }),
      title: source.title,
      status: rejection ? "rejected" : trees!.fresh ? "verified" : "open",
      rejection,
      repo: source.repo,
      licence: source.licence ?? "NOASSERTION",
      environment: bench.tools.environment,
      check: { command: source.check.command, kind: source.check.kind ?? plan.kind, timeout_sec: source.check.timeout_sec, held_files: held, removed_files: trees?.comparison.removed ?? [] },
      failure: proven?.failure ?? null,
      change,
      difficulty: source.difficulty,
      proof: proven && proven.proof.runs.length > 0 ? proven.proof : null,
      hardening: source.hardening,
      contributor: source.contributor,
      asked_by: source.asked_by,
      source: source.source,
      tags: source.tags,
      created_at: source.created_at,
      window_until: source.window_until !== undefined ? source.window_until : source.window ? windowEnd(source.created_at) : null,
    });

  if (!source.licence) source.licence = await detectLicence(repo, base);
  let record = build(rejected && clean(toRejection(rejected)));
  const files: FileMap = new Map();
  files.set("instruction.md", renderInstruction(record, source.problem));
  files.set("environment/before.patch", trees ? await repo.diff(base, trees.before) : "");
  files.set("tests/test.sh", renderTestScript(record));
  for (const path of held) files.set(`tests/files/${path}`, (await repo.readBytes(trees!.old, path))!);
  for (const [path, text] of proven?.logs ?? []) files.set(path, text);

  const oldLock = trees ? await bench.generatedLock(trees.old) : null;
  const newLock = trees?.fresh ? await bench.generatedLock(trees.fresh) : null;
  files.set("environment/Dockerfile", renderDockerfile(record, oldLock ? [oldLock.name] : []));
  // Without a saved list the pip Dockerfile would have nothing to install from.
  if (oldLock) files.set(`environment/${oldLock.name}`, oldLock.content);
  else if (record.environment.package_manager === "pip") files.set("environment/requirements.lock", "");
  if (change) {
    files.set("solution/change.patch", changePatch);
    files.set("solution/solve.sh", renderSolveScript(record));
    if (newLock && newLock.content !== oldLock?.content) files.set(`solution/${newLock.name}`, newLock.content);
  }

  const secrets = findSecrets(files, record);
  if (secrets.length > 0) {
    record = build({ code: "secret_found", message: "Something in the record looks like a key, so it cannot be published.", details: secrets });
    // Drop everything that came from the capture, so the key does not travel with the rejection.
    return { status: "rejected", rejection: record.rejection, record: { ...record, failure: null }, files: new Map(), hidden: new Map() };
  }
  files.set("task.toml", renderTaskToml(record));
  files.set("record.json", `${JSON.stringify(record, null, 2)}\n`);
  return { status: record.status, rejection: record.rejection, record, files, hidden };
}

function findSecrets(files: FileMap, record: CairnRecord): string[] {
  const all: Array<[string, string]> = [...files].map(([path, content]) => [path, content.toString("utf8")]);
  all.push(["record.json", JSON.stringify(record)]);
  return all.flatMap(([path, text]) => scanSecrets(text).map((finding) => `${path}:${finding.line}: ${finding.rule} (${finding.preview})`));
}

export interface RebuildResult {
  folder: string;
  runtime: string;
  environment: CairnRecord["environment"];
}

/** Builds one side into a folder with its dependencies installed, so a person can look at it. */
export async function rebuild(dir: string, side: "old" | "new", target: string, options: BenchOptions = {}): Promise<RebuildResult> {
  const source = await openSource(dir);
  const layout = await Bench.layout(options);
  let bench: Bench | null = null;
  try {
    const repo = await Repo.fetch(layout.root, source.repo.url, source.repo.commit, options.fetchFrom);
    const { original, fresh } = await source.load(repo);
    if (side === "new" && !fresh) throw new Rejected("rebuild_failed", "An open record has no fixed code yet.");
    bench = await Bench.open(layout, repo, fresh ?? original, source.wanted, { command: source.check.command, timeoutSec: source.check.timeout_sec }, options);
    const trees = await buildTrees(bench, original, fresh);
    await bench.useLock(trees.old, source.locks.old);
    if (trees.fresh) await bench.useLock(trees.fresh, source.locks.fresh);
    await bench.exportTo(side === "new" ? trees.fresh! : trees.old, target);
    return { folder: target, runtime: bench.tools.runtime, environment: bench.tools.environment };
  } finally {
    if (bench) await bench.close();
    else await Bench.discard(layout, options);
  }
}
