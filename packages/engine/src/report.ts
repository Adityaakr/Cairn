import type { TestCounts } from "@cairn/format";
import type { Runner } from "./command.js";
import { countBy } from "./tests.js";

export type Outcome = "passed" | "failed" | "skipped";

export interface TestResult {
  name: string;
  /** Relative to the repo root, when the runner says. */
  file: string | null;
  outcome: Outcome;
}

export interface TestReport {
  counts: TestCounts;
  /** Null when only totals could be read. */
  results: TestResult[] | null;
}

function countResults(results: TestResult[]): TestCounts {
  const of = (outcome: Outcome) => results.filter((result) => result.outcome === outcome).length;
  return { total: results.length, passed: of("passed"), failed: of("failed"), skipped: of("skipped") };
}

/** Reads a report file written by the runner. Returns null if it is not one. */
export function readReport(runner: Runner, text: string, repoDir: string): TestReport | null {
  const results = runner === "pytest" ? readJunit(text) : readJestJson(text, repoDir);
  return results && { counts: countResults(results), results };
}

function readJestJson(text: string, repoDir: string): TestResult[] | null {
  let json: { testResults?: Array<{ name?: string; assertionResults?: Array<{ fullName?: string; title?: string; status?: string }> }> };
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(json?.testResults)) return null;
  return json.testResults.flatMap((file) =>
    (file.assertionResults ?? []).map((test) => ({
      name: (test.fullName ?? test.title ?? "").trim(),
      file: file.name?.startsWith(`${repoDir}/`) ? file.name.slice(repoDir.length + 1) : null,
      outcome: test.status === "passed" ? "passed" : test.status === "failed" ? "failed" : "skipped",
    })),
  );
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (text: string) =>
  text.replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, code: string) =>
    code.startsWith("#") ? String.fromCodePoint(Number(code.replace(/^#x/i, "0x").replace(/^#/, ""))) : (ENTITIES[code] ?? whole),
  );

function readJunit(text: string): TestResult[] | null {
  if (!/<testsuites?\b/.test(text)) return null;
  const results: TestResult[] = [];
  for (const match of text.matchAll(/<testcase\b((?:\s+[\w:.-]+="[^"]*")*)\s*(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const attributes = Object.fromEntries([...match[1]!.matchAll(/([\w:.-]+)="([^"]*)"/g)].map((item) => [item[1]!, decode(item[2]!)]));
    const body = match[2] ?? "";
    // A file that could not be loaded is reported as one odd test. It is not a test, and it will be gone once the file loads.
    if (/<error\b[^>]*message="collection failure"/.test(body)) continue;
    const group = (attributes.classname ?? "").split(".").filter((part) => /^[A-Z]/.test(part)).join(".");
    results.push({
      name: group ? `${group}.${attributes.name}` : (attributes.name ?? ""),
      file: attributes.file ?? null,
      outcome: /<(?:failure|error)\b/.test(body) ? "failed" : /<skipped\b/.test(body) ? "skipped" : "passed",
    });
  }
  return results;
}

/** Reads totals, and names where it can, from what a runner printed. */
export function readOutput(output: string): TestReport | null {
  const text = stripAnsi(output);
  const number = (pattern: RegExp) => Number(pattern.exec(text)?.[1] ?? 0);
  const totals = (passed: number, failed: number, skipped: number): TestReport => ({
    counts: { total: passed + failed + skipped, passed, failed, skipped },
    results: null,
  });

  // vitest and jest: "Tests  1 failed | 4 passed (5)" and "Tests: 1 failed, 4 passed, 5 total".
  const summary = /^\s*Tests:?\s+(.*(?:passed|failed|skipped|todo).*)$/m.exec(text)?.[1];
  if (summary) {
    const of = (word: string) => Number(new RegExp(`(\\d+) ${word}`).exec(summary)?.[1] ?? 0);
    return totals(of("passed"), of("failed"), of("skipped") + of("todo"));
  }
  // node --test, in both of its styles: "# tests 8" and "ℹ tests 8".
  if (/^(?:#|ℹ) tests \d+$/m.test(text)) {
    const of = (word: string) => number(new RegExp(`^(?:#|ℹ) ${word} (\\d+)$`, "m"));
    const report = totals(of("pass"), of("fail") + of("cancelled"), of("skipped") + of("todo"));
    const results = nodeNames(text);
    return results.length > 0 ? { ...report, results } : report;
  }
  // pytest: "=== 1 failed, 4 passed in 0.12s ===" with or without the rules.
  const pytest = /^=*\s*((?:\d+ [a-z]+(?:, )?)+) in [\d.]+s\b.*$/m.exec(text)?.[1];
  if (pytest) {
    const of = (word: string) => Number(new RegExp(`(\\d+) ${word}\\b`).exec(pytest)?.[1] ?? 0);
    return totals(of("passed") + of("xpassed"), of("failed") + of("errors?"), of("skipped") + of("xfailed"));
  }
  // unittest: "Ran 5 tests in 0.001s".
  if (/^Ran \d+ tests? in /m.test(text)) {
    const total = number(/^Ran (\d+) tests? in /m);
    const failed = number(/\bfailures=(\d+)/) + number(/\berrors=(\d+)/);
    const skipped = number(/\bskipped=(\d+)/);
    return totals(Math.max(0, total - failed - skipped), failed, skipped);
  }
  // mocha: "4 passing (12ms)".
  if (/^\s*\d+ passing\b/m.test(text)) return totals(number(/^\s*(\d+) passing\b/m), number(/^\s*(\d+) failing\b/m), number(/^\s*(\d+) pending\b/m));
  return null;
}

function nodeNames(text: string): TestResult[] {
  const body = text.split(/^✖ failing tests:$/m)[0]!;
  const results: TestResult[] = [];
  for (const line of body.split("\n")) {
    const spec = /^\s*(✔|✖|﹣) (.+?) \([\d.]+ms\)(.*)$/.exec(line);
    if (spec) results.push({ name: spec[2]!, file: null, outcome: spec[1] === "✔" ? "passed" : spec[1] === "✖" ? "failed" : "skipped" });
    const tap = /^\s*(not ok|ok) \d+ - (.+?)( # (?:SKIP|TODO).*)?$/.exec(line);
    if (tap) results.push({ name: tap[2]!, file: null, outcome: tap[3] ? "skipped" : tap[1] === "ok" ? "passed" : "failed" });
  }
  return results;
}

export interface MissingTests {
  gone: string[];
  skipped: string[];
}

/** Tests that ran in `before` and did not run in `after`. A test that only moved to another file still counts as there. */
export function missingTests(before: TestReport, after: TestReport): MissingTests {
  if (!before.results || !after.results) {
    const lost = before.counts.total - after.counts.total;
    const skipped = after.counts.skipped - before.counts.skipped;
    return {
      gone: lost > 0 ? [`${before.counts.total} tests before, ${after.counts.total} after`] : [],
      skipped: lost <= 0 && skipped > 0 && after.counts.total === before.counts.total ? [`${before.counts.skipped} skipped before, ${after.counts.skipped} after`] : [],
    };
  }
  const present = countBy(after.results.map((result) => caseName(result.name)));
  const active = countBy(after.results.filter((result) => result.outcome !== "skipped").map((result) => caseName(result.name)));
  const missing: MissingTests = { gone: [], skipped: [] };
  const wanted = countBy(before.results.map((result) => caseName(result.name)));
  const wantedActive = countBy(before.results.filter((result) => result.outcome !== "skipped").map((result) => caseName(result.name)));
  for (const [name, amount] of wanted) {
    if ((present.get(name) ?? 0) < amount) missing.gone.push(name);
    else if ((active.get(name) ?? 0) < (wantedActive.get(name) ?? 0)) missing.skipped.push(name);
  }
  return missing;
}

/** pytest puts parameter values in the name, and those can change without a test going away. Their number still counts. */
function caseName(name: string): string {
  return /^[\w.]+\[.*\]$/s.test(name) ? name.slice(0, name.indexOf("[")) : name;
}

export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007]*(?:\u0007|\u001b\\)|[@-Z\\-_])/g, "").replace(/\r\n/g, "\n");
}
