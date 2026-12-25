/** Text handling shared by the index and by queries, so both sides agree. */

const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

/**
 * Drop the parts of an error that differ between two machines hitting the same
 * problem: colours, absolute paths, line and column numbers, addresses, timings.
 */
export function normaliseError(text: string): string {
  return text
    .replace(ANSI, "")
    .replace(/\b[a-z]:\\[^\s:'"()]+/gi, (p) => p.split("\\").pop() ?? "")
    .replace(/(?:file:\/\/)?(?:\/[\w.@+-]+){2,}/g, (p) => p.split("/").pop() ?? "")
    .replace(/0x[0-9a-f]+/gi, " ")
    .replace(/[:(]\d+(?:[:,]\d+)?\)?/g, " ")
    .replace(/\b\d+(?:\.\d+)?\s?(?:ms|s|sec|seconds)\b/gi, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

const STOP = new Set(
  "a an and are as at be but by for from has have if in into is it its of on or that the their then there this to was were will with you your not no can cannot error failed".split(" "),
);

/** Whole identifiers plus their parts: `ERR_MODULE_NOT_FOUND` also yields `module`. */
export function tokenise(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.match(/[A-Za-z0-9_$@][\w$@./-]*/g) ?? []) {
    const word = raw.replace(/[./-]+$/, "");
    if (!word) continue;
    out.push(word);
    const parts = word
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .split(/[^A-Za-z0-9]+/)
      .filter((p) => p.length > 1);
    if (parts.length > 1) out.push(...parts);
  }
  return out;
}

export function processTerm(term: string): string | null {
  const t = term.toLowerCase();
  return t.length < 2 || STOP.has(t) ? null : t;
}

export function terms(text: string): string[] {
  return [...new Set(tokenise(text).map(processTerm).filter((t): t is string => t !== null))];
}
