// Lists fix commits in bare clones that change both source and test files.
// Usage: node candidates.ts <dir of bare clones named owner_repo> > candidates.jsonl
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const LOCKFILES = ["pnpm-lock.yaml", "package-lock.json", "yarn.lock", "uv.lock"];
const TEST = /(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\.[cm]?tsx?$|(^|\/)test_[^/]+\.py$/;
const RUNNABLE = /\.(test|spec)\.[cm]?tsx?$|(^|\/)test_[^/]+\.py$|(^|\/)tests?\/[^/]+\.ts$/;
const SOURCE = /\.(ts|tsx|mts|cts|py)$/;
const FIX = /\b(fix|fixes|fixed|bug|correct|handle|prevent|avoid|regression|support|allow|ensure)\b/i;
const MAX_SOURCE_LINES = 150;

const root = process.argv[2];
if (!root) throw new Error("usage: candidates.ts <clones dir>");

for (const name of readdirSync(root).sort()) {
  const dir = join(root, name);
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
  const log = git("log", "--no-merges", "--numstat", "--no-renames", "--format=%x01%H%x02%P%x02%aI%x02%an%x02%s");
  for (const entry of log.split("\x01").slice(1)) {
    const [head = "", ...rows] = entry.split("\n");
    const [commit, parents = "", date, author, subject = ""] = head.split("\x02");
    if (!parents || parents.includes(" ") || !FIX.test(subject)) continue;
    const files = rows.filter(Boolean).map((row) => {
      const [added, removed, path = ""] = row.split("\t");
      return { path, lines: Number(added) + Number(removed) };
    });
    const tests = files.filter((f) => TEST.test(f.path)).map((f) => f.path);
    const source = files.filter((f) => SOURCE.test(f.path) && !TEST.test(f.path));
    const lines = source.reduce((sum, f) => sum + f.lines, 0);
    if (!source.length || !(lines <= MAX_SOURCE_LINES) || !tests.some((t) => RUNNABLE.test(t))) continue;
    let tree: string;
    try {
      tree = git("ls-tree", "--name-only", parents);
    } catch {
      continue; // the parent sits outside the shallow clone
    }
    const lockfile = LOCKFILES.find((l) => tree.split("\n").includes(l));
    if (!lockfile) continue;
    console.log(JSON.stringify({
      repo: name.replace("_", "/"), commit, parent: parents, date, author, subject, lockfile,
      tests, source: source.map((f) => f.path), lines,
    }));
  }
}
