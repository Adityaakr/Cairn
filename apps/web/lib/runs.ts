import type { RecordSummary, Run } from "./types";

export const passed = (r: Run) => r.exitCode === 0 && !r.timedOut;

/** What one run came to, in a few words. */
export function tally(r: Run): string {
  if (r.timedOut) return "timed out";
  // A check can fail with every test green, when a whole file did not load.
  if (!r.tests || (!passed(r) && !r.tests.failed)) return `exit ${r.exitCode}`;
  return r.tests.failed ? `${r.tests.failed} of ${r.tests.total} failed` : `${r.tests.passed} of ${r.tests.total} passed`;
}

/** The runs that decide a record: the final test on the old code, then on the new code. */
export const sides = (r: Pick<RecordSummary, "proof">) => ({
  old: r.proof?.runs.filter((x) => x.side === "old") ?? [],
  fresh: r.proof?.runs.filter((x) => x.side === "new") ?? [],
});
