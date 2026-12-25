// Replays fix commits: the final tests run against the old code and the new code, twice each,
// with no network. Writes one JSON result per line.
// Usage: node prove.ts <candidates.jsonl> <clones dir> <work dir> <out.jsonl> [jobs]
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { check, installPlan, Skip, type SideRun } from "../lib/project.ts";
import { run, type RunResult } from "../lib/sandbox.ts";

export interface Candidate {
  repo: string; commit: string; parent: string; date: string; author: string; subject: string;
  lockfile: string; tests: string[]; source: string[]; lines: number;
}
export type Outcome = "verified" | "rejected" | "skipped";

const [candidatesFile, clones, work, out, jobsArg = "3"] = process.argv.slice(2) as [string, string, string, string, string?];
if (!candidatesFile || !clones || !work || !out) throw new Error("usage: prove.ts <candidates> <clones> <work> <out> [jobs]");
mkdirSync(work, { recursive: true });

async function prove(c: Candidate) {
  const id = `${c.repo.replace("/", "-")}-${c.commit.slice(0, 7)}`.toLowerCase();
  const jobWork = join(work, id);
  rmSync(jobWork, { recursive: true, force: true });
  mkdirSync(join(jobWork, "tmp"), { recursive: true });
  const dir = join(jobWork, "repo");
  const git = (...args: string[]) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 });
  const finish = (outcome: Outcome, reason: string, extra: object = {}) => ({ id, outcome, reason, ...c, ...extra });
  try {
    execFileSync("git", ["clone", "-q", "--shared", "--no-checkout", join(clones, c.repo.replace("/", "_")), dir]);
    git("checkout", "-q", "--detach", c.parent);
    const plan = await installPlan(work, dir, c.lockfile);
    const runnable = c.tests.filter((t) => plan.runtime.startsWith("python") ? /(^|\/)test_[^/]+\.py$/.test(t) : /\.(test|spec)\.[cm]?tsx?$|(^|\/)tests?\/[^/]+\.ts$/.test(t));
    const inFix = git("ls-tree", "-r", "--name-only", c.commit).split("\n");
    const finalTests = runnable.filter((t) => inFix.includes(t));
    if (!finalTests.length) throw new Skip("no runnable test file left");
    const install = await run(plan.install, { cwd: dir, work, network: true, timeoutMs: 180_000 });
    if (install.exitCode !== 0) return finish("skipped", "install failed", { log: install.output.slice(-600) });
    const existing = finalTests.filter((t) => existsSync(join(dir, t)));
    const original = existing.length ? await check(work, dir, jobWork, plan.exec, existing) : undefined;
    const side = async () => [await check(work, dir, jobWork, plan.exec, finalTests), await check(work, dir, jobWork, plan.exec, finalTests)];
    git("checkout", "-q", c.commit, "--", ...c.tests.filter((t) => inFix.includes(t)));
    const before = await side();
    git("checkout", "-q", "-f", c.commit);
    const after = await side();
    const strip = ({ raw, ...rest }: SideRun & { raw: RunResult }) => rest;
    const proof = {
      command: [...plan.exec, ...finalTests], install: plan.install, runtime: plan.runtime,
      before: before.map(strip), after: after.map(strip), failure: before[0]!.raw.output.slice(-3000),
    };
    const kept = new Set([...after[0]!.passed, ...after[0]!.failed]);
    const gone = [...(original?.passed ?? []), ...(original?.failed ?? [])].filter((name) => !kept.has(name));
    if (before.every((r) => r.exitCode === 0) && existsSync(join(dir, "tsconfig.json"))) {
      // Tests that pass on both sides may still hold a type error that only the compiler sees.
      const tsc = () => run(["node_modules/.bin/tsc", "--noEmit"], { cwd: dir, work, network: false });
      const fresh = [await tsc(), await tsc()];
      if (fresh.every((r) => r.exitCode === 0)) {
        git("checkout", "-q", "-f", c.parent);
        git("checkout", "-q", c.commit, "--", ...c.tests.filter((t) => inFix.includes(t)));
        const old = [await tsc(), await tsc()];
        const side = (r: RunResult): SideRun => ({ exitCode: r.exitCode, ms: r.ms, passed: [], failed: [] });
        if (old.every((r) => r.exitCode !== 0 && !r.timedOut)) return finish("verified", "the type check fails twice on the old code and passes twice on the new code", {
          ...proof, kind: "types", command: ["npx", "tsc", "--noEmit"], before: old.map(side), after: fresh.map(side), failure: old[0]!.output.slice(-3000),
        });
      }
    }
    if (before.some((r) => r.exitCode === 0)) return finish("rejected", before.every((r) => r.exitCode === 0) ? "the final tests already pass on the old code" : "flaky: the old code passed once and failed once", proof);
    if (after.some((r) => r.exitCode !== 0)) return finish("rejected", after.every((r) => r.exitCode !== 0) ? "the final tests still fail on the new code" : "flaky: the new code passed once and failed once", { ...proof, afterFailure: after[0]!.raw.output.slice(-1500) });
    if (gone.length) return finish("rejected", `${gone.length} test(s) disappeared between the two runs`, { ...proof, gone });
    if (!before[0]!.failed.length) return finish("skipped", "the old code fails to load the tests, so no single test turned red", proof);
    if (String(before[0]!.failed) !== String(before[1]!.failed)) return finish("rejected", "flaky: different tests failed on each run of the old code", proof);
    return finish("verified", "fails twice on the old code and passes twice on the new code", proof);
  } catch (error) {
    return finish("skipped", error instanceof Skip ? error.message : String(error).slice(0, 400));
  } finally {
    rmSync(jobWork, { recursive: true, force: true });
  }
}

const done = new Set(existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).commit) : []);
const queue: Candidate[] = readFileSync(candidatesFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((c) => !done.has(c.commit));
await Promise.all(Array.from({ length: Number(jobsArg) }, async () => {
  for (let c = queue.shift(); c; c = queue.shift()) {
    const result = await prove(c);
    appendFileSync(out, JSON.stringify(result) + "\n");
    console.log(result.outcome.padEnd(9), result.id, "-", result.reason);
  }
}));
