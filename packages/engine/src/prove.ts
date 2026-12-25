import type { Proof, Run } from "@cairn/format";
import type { Bench, CheckRun } from "./bench.js";
import { Rejected } from "./errors.js";
import { missingTests } from "./report.js";
import { tail } from "./repo.js";
import { sandboxMethod } from "./sandbox.js";
import { count } from "./tests.js";
import { engineVersion } from "./toolchain.js";

export interface ProveInput {
  /** The old code with its own old tests. */
  original: string;
  /** The old code with the final tests. */
  old: string;
  /** The fixed code. Null for an open record. */
  fresh: string | null;
}

export interface ProveResult {
  proof: Proof;
  logs: Map<string, string>;
  /** Files of the tests that failed on the old code. */
  failingFiles: string[];
  failure: string | null;
  rejection: Rejected | null;
}

const NETWORK_ERROR =
  /\b(?:ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH)\b|getaddrinfo|Could not resolve host|Temporary failure in name resolution|nodename nor servname|NameResolutionError|Network is unreachable|connect EPERM/;
const LOG_HEAD = 16_000;
const LOG_TAIL = 48_000;

/**
 * Runs the check on both sides, twice each, and decides.
 * It keeps the runs it made even when the answer is no, so a rejection can show its evidence.
 */
export async function prove(bench: Bench, input: ProveInput, log: (line: string) => void = () => {}): Promise<ProveResult> {
  const { kind } = await bench.plan(input.fresh ?? input.old);
  const runs: Array<{ run: Run; check: CheckRun }> = [];
  const logs = new Map<string, string>();
  const warnings: string[] = [];

  const go = async (side: Run["side"], attempt: number, tree: string): Promise<CheckRun> => {
    const check = await bench.run(tree);
    const path = `proof/${side}-${attempt}.log`;
    logs.set(path, trimLog(check.output));
    const run = { side, attempt, exit_code: check.exitCode, timed_out: check.timedOut, duration_ms: check.durationMs, tests: check.report?.counts ?? null, log: path };
    runs.push({ run, check });
    log(`${side} ${attempt}: exit ${check.exitCode}${check.report ? `, ${check.report.counts.passed} of ${count(check.report.counts.total, "test")} passed` : ""} (${(check.durationMs / 1000).toFixed(1)}s)`);
    return check;
  };

  let rejection: Rejected | null = null;
  try {
    await decide(input, kind, go, warnings);
  } catch (error) {
    if (!(error instanceof Rejected)) throw error;
    rejection = error;
  }

  const old = runs.filter(({ run }) => run.side === "old").map(({ check }) => check);
  const failingFiles = [...new Set(old.flatMap((check) => (check.report?.results ?? []).filter((test) => test.outcome === "failed" && test.file).map((test) => test.file!)))];
  const failed = old.find((check) => check.exitCode !== 0);
  // The version is only known once the runtime is in place, so read it now.
  const proof: Proof = {
    ran_at: new Date().toISOString(),
    engine: await engineVersion(),
    platform: `${process.platform}-${process.arch}`,
    runtime: bench.tools.runtime,
    isolation: { network: "denied", method: sandboxMethod() },
    runs: runs.map(({ run }) => run),
    warnings: [...bench.tools.warnings, ...warnings],
  };
  return { proof, logs, failingFiles, failure: failed ? excerpt(failed.output) : null, rejection };
}

type Go = (side: Run["side"], attempt: number, tree: string) => Promise<CheckRun>;

async function decide(input: ProveInput, kind: string, go: Go, warnings: string[]): Promise<void> {
  if (input.fresh === null) {
    mustFail(await go("old", 1, input.old));
    mustFail(await go("old", 2, input.old));
    return;
  }

  // The fixed side goes first: if it fails, nothing else matters.
  const fresh = await go("new", 1, input.fresh);
  if (fresh.exitCode !== 0) {
    const again = await go("new", 2, input.fresh);
    if (again.exitCode === 0) throw new Rejected("unstable", "The check failed once and passed once on the same fixed code.");
    throw whyNewFails(fresh);
  }
  if (kind === "test") {
    if (!fresh.report) warnings.push("The runner's test list could not be read, so only the written test cases were compared.");
    else if (fresh.report.counts.passed === 0) throw new Rejected("no_tests_ran", "The check passed without running a single test.");
  }

  const old = await go("old", 1, input.old);
  mustFail(old);
  keepTests("The old code", old, fresh);

  if (input.original !== input.old) {
    const original = await go("original", 1, input.original);
    keepTests("The old code with its own tests", original, fresh);
  }

  const secondOld = await go("old", 2, input.old);
  if (secondOld.exitCode === 0) throw new Rejected("unstable", "The check failed once and passed once on the same old code.");
  mustFail(secondOld);
  const secondFresh = await go("new", 2, input.fresh);
  if (secondFresh.exitCode !== 0) throw new Rejected("unstable", "The check passed once and failed once on the same fixed code.", tail(secondFresh.output));
}

function mustFail(run: CheckRun): void {
  if (run.timedOut) throw new Rejected("timed_out", "The check ran out of time on the old code.");
  if (run.exitCode === 0) throw new Rejected("old_passes", "The final check already passes on the old code, so it does not show the problem.");
  if (run.ready && (run.exitCode === 126 || run.exitCode === 127)) {
    throw new Rejected("check_not_runnable", "On the old code the command could not start, which is not the same as failing.", tail(run.output));
  }
}

function whyNewFails(run: CheckRun): Rejected {
  const details = tail(excerpt(run.output) || run.output);
  if (run.timedOut) return new Rejected("timed_out", "The check ran out of time on the fixed code.", details);
  if (!run.ready) return new Rejected("setup_failed", "A setup command failed on the fixed code.", details);
  if (run.exitCode === 126 || run.exitCode === 127) return new Rejected("check_not_runnable", "The command could not start.", details);
  // npx looks for a tool online when the project does not have it.
  if (/ENOTCACHED|could not determine executable to run/.test(run.output)) return new Rejected("check_not_runnable", "The command is not one of the project's installed tools.", details);
  if (NETWORK_ERROR.test(run.output)) return new Rejected("needs_network", "The check fails on the fixed code because it needs a network.", details);
  return new Rejected("new_fails", "The check fails on the fixed code.", details);
}

function keepTests(side: string, before: CheckRun, after: CheckRun): void {
  if (!before.report || !after.report) return;
  const { gone, skipped } = missingTests(before.report, after.report);
  if (gone.length > 0) throw new Rejected("test_case_removed", `${side} ran tests that the fixed code did not.`, gone.slice(0, 50));
  if (skipped.length > 0) throw new Rejected("test_skipped", `${side} ran tests that the fixed code skips.`, skipped.slice(0, 50));
}

function trimLog(text: string): string {
  if (text.length <= LOG_HEAD + LOG_TAIL) return text;
  return `${text.slice(0, LOG_HEAD)}\n[${text.length - LOG_HEAD - LOG_TAIL} characters cut]\n${text.slice(-LOG_TAIL)}`;
}

/** The part of a failure worth reading and searching: its last lines, without the package manager's own noise. */
export function excerpt(output: string): string {
  const lines = output
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => !/^\s*(?:npm (?:ERR!|error|notice|warn)|ELIFECYCLE|ERR_PNPM|error Command failed|info Visit|JSON report written|- generated xml file)/i.test(line))
    .filter((line) => !/^\s*(?:Start at|Duration|Time:)\s/.test(line));
  const text = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return text.split("\n").slice(-45).join("\n").slice(-3500).trim();
}
