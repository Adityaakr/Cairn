/** Paths a unified diff touches. Throws when one would leave the checkout. */
export function patchPaths(patch: string): string[] {
  const found = new Set<string>();
  const add = (raw: string) => {
    let p = raw.replace(/\t.*$/, "").trim();
    if (p.startsWith('"')) throw new Error("the change uses quoted paths, which are not supported");
    if (p === "/dev/null") return;
    p = p.replace(/^[ab]\//, "");
    const parts = p.split("/");
    if (!p || p.startsWith("/") || p.includes("\\") || parts.includes("..") || parts.some((s) => s.toLowerCase() === ".git")) {
      throw new Error(`the change touches a path outside the project: ${p}`);
    }
    found.add(p);
  };
  // Hunk bodies are skipped by count, so a removed line reading "-- x" is never
  // mistaken for a file header.
  let oldLeft = 0;
  let newLeft = 0;
  for (const line of patch.split("\n")) {
    if (oldLeft > 0 || newLeft > 0) {
      if (line.startsWith("+")) newLeft--;
      else if (line.startsWith("-")) oldLeft--;
      else if (!line.startsWith("\\")) {
        oldLeft--;
        newLeft--;
      }
      continue;
    }
    const hunk = line.match(/^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/);
    if (hunk) {
      oldLeft = Number(hunk[1] ?? 1);
      newLeft = Number(hunk[2] ?? 1);
      continue;
    }
    const header = line.match(/^(?:---|\+\+\+) (.+)$/) ?? line.match(/^(?:rename|copy) (?:from|to) (.+)$/);
    if (header) add(header[1]!);
    // Mode changes, empty files and binary patches carry no ---/+++ lines.
    const git = line.match(/^diff --git a\/(.+) b\/(.+)$/);
    if (git) {
      add(git[1]!);
      add(git[2]!);
    }
    if (/^(?:new file mode|new mode) 120000/.test(line)) throw new Error("the change adds a symbolic link");
  }
  if (found.size === 0) throw new Error("the change is not a unified diff");
  return [...found].sort();
}
