/** Reads a unified diff, as Git writes it, into files, hunks and lines. */

export interface DiffLine {
  type: "context" | "add" | "del";
  text: string;
  oldNo: number | null;
  newNo: number | null;
  /** The character ranges that differ from the line it replaces. */
  marks: [number, number][];
}

export interface Hunk {
  heading: string;
  oldStart: number;
  newStart: number;
  lines: DiffLine[];
}

export interface DiffFile {
  path: string;
  oldPath: string | null;
  kind: "changed" | "added" | "deleted" | "renamed";
  binary: boolean;
  additions: number;
  deletions: number;
  hunks: Hunk[];
}

/** Git quotes a path that holds quotes, control characters or non-ASCII bytes. */
function unquote(path: string): string {
  if (!path.startsWith('"')) return path;
  const bytes: number[] = [];
  const body = path.slice(1, -1);
  const escapes: Record<string, number> = { n: 10, t: 9, r: 13, '"': 34, "\\": 92, a: 7, b: 8, f: 12, v: 11 };
  for (let i = 0; i < body.length; i++) {
    if (body[i] !== "\\") {
      bytes.push(...new TextEncoder().encode(body[i]!));
      continue;
    }
    const octal = body.slice(i + 1, i + 4);
    if (/^[0-7]{3}$/.test(octal)) {
      bytes.push(Number.parseInt(octal, 8));
      i += 3;
    } else {
      bytes.push(escapes[body[i + 1]!] ?? body.charCodeAt(i + 1));
      i++;
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

const side = (raw: string): string | null => {
  const path = unquote(raw.replace(/\t.*$/, ""));
  return path === "/dev/null" ? null : path.replace(/^[ab]\//, "");
};

export function parseDiff(patch: string): DiffFile[] {
  const files: DiffFile[] = [];
  let file: DiffFile | null = null;
  let hunk: Hunk | null = null;
  let oldNo = 0;
  let newNo = 0;
  let oldLeft = 0;
  let newLeft = 0;

  const start = (path: string) => {
    file = { path, oldPath: null, kind: "changed", binary: false, additions: 0, deletions: 0, hunks: [] };
    files.push(file);
    hunk = null;
  };

  for (const line of patch.replace(/\r\n/g, "\n").split("\n")) {
    const f = file as DiffFile | null;
    const h = hunk as Hunk | null;
    // Inside a hunk the counts in its header decide what a line is, so a
    // removed line that reads "-- a/x" is not taken for a new file.
    if (f && h && (oldLeft > 0 || newLeft > 0)) {
      const mark = line[0];
      const text = line.slice(1);
      if (mark === "+") {
        h.lines.push({ type: "add", text, oldNo: null, newNo: newNo++, marks: [] });
        f.additions++;
        newLeft--;
      } else if (mark === "-") {
        h.lines.push({ type: "del", text, oldNo: oldNo++, newNo: null, marks: [] });
        f.deletions++;
        oldLeft--;
      } else if (mark === " " || mark === undefined) {
        h.lines.push({ type: "context", text, oldNo: oldNo++, newNo: newNo++, marks: [] });
        oldLeft--;
        newLeft--;
      }
      continue;
    }

    if (line.startsWith("diff --git ")) {
      const rest = line.slice(11);
      const m = rest.match(/^"?a\/(.+?)"? "?b\/(.+?)"?$/);
      start(m ? m[2]! : rest);
    } else if (line.startsWith("--- ")) {
      if (!f || f.hunks.length) start("");
      const path = side(line.slice(4));
      if (path) {
        file!.oldPath = path;
        file!.path ||= path;
      } else file!.kind = "added";
    } else if (!f) {
      continue;
    } else if (line.startsWith("+++ ")) {
      const path = side(line.slice(4));
      if (path) f.path = path;
      else f.kind = "deleted";
    } else if (line.startsWith("new file mode")) f.kind = "added";
    else if (line.startsWith("deleted file mode")) f.kind = "deleted";
    else if (line.startsWith("rename from ")) {
      f.kind = "renamed";
      f.oldPath = unquote(line.slice(12));
    } else if (line.startsWith("rename to ")) f.path = unquote(line.slice(10));
    else if (line.startsWith("Binary files ") || line === "GIT binary patch") f.binary = true;
    else {
      const m = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/);
      if (!m) continue;
      oldNo = Number(m[1]);
      newNo = Number(m[3]);
      oldLeft = m[2] === undefined ? 1 : Number(m[2]);
      newLeft = m[4] === undefined ? 1 : Number(m[4]);
      hunk = { heading: m[5] ?? "", oldStart: oldNo, newStart: newNo, lines: [] };
      f.hunks.push(hunk);
    }
  }
  for (const f of files) for (const h of f.hunks) markChanges(h.lines);
  return files;
}

/** Pairs each removed line with the added line that replaced it, and marks what differs. */
function markChanges(lines: DiffLine[]): void {
  for (let i = 0; i < lines.length; ) {
    if (lines[i]!.type !== "del") {
      i++;
      continue;
    }
    let j = i;
    while (lines[j]?.type === "del") j++;
    let k = j;
    while (lines[k]?.type === "add") k++;
    // Only equal-sized blocks pair up line by line with any confidence.
    if (k - j === j - i) {
      for (let n = 0; n < j - i; n++) {
        const [a, b] = wordDiff(lines[i + n]!.text, lines[j + n]!.text);
        lines[i + n]!.marks = a;
        lines[j + n]!.marks = b;
      }
    }
    i = Math.max(k, i + 1);
  }
}

const words = (s: string) => s.match(/[\p{L}\p{N}_$]+|\s+|[^\p{L}\p{N}_$\s]/gu) ?? [];

/** The ranges that differ between two lines. Empty when they share too little for marks to help. */
export function wordDiff(a: string, b: string): [[number, number][], [number, number][]] {
  const x = words(a);
  const y = words(b);
  if (x.length * y.length > 40_000) return [[], []];
  const table = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      table[i]![j] = x[i] === y[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  const push = (to: [number, number][], from: number, len: number) => {
    const last = to.at(-1);
    if (last && last[1] === from) last[1] = from + len;
    else to.push([from, from + len]);
  };
  let i = 0;
  let j = 0;
  let p = 0;
  let q = 0;
  let same = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      if (x[i]!.trim()) same += x[i]!.length;
      p += x[i++]!.length;
      q += y[j++]!.length;
    } else if (j >= y.length || (i < x.length && table[i + 1]![j]! >= table[i]![j + 1]!)) {
      push(left, p, x[i]!.length);
      p += x[i++]!.length;
    } else {
      push(right, q, y[j]!.length);
      q += y[j++]!.length;
    }
  }
  const solid = Math.max(a.replace(/\s/g, "").length, b.replace(/\s/g, "").length);
  return same / Math.max(solid, 1) < 0.35 ? [[], []] : [left, right];
}

export interface SplitRow {
  left: DiffLine | null;
  right: DiffLine | null;
}

/** Lines up a hunk for the two-column view. */
export function splitRows(lines: DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = [];
  for (let i = 0; i < lines.length; ) {
    const line = lines[i]!;
    if (line.type === "context") {
      rows.push({ left: line, right: line });
      i++;
      continue;
    }
    const dels: DiffLine[] = [];
    const adds: DiffLine[] = [];
    while (lines[i]?.type === "del") dels.push(lines[i++]!);
    while (lines[i]?.type === "add") adds.push(lines[i++]!);
    for (let n = 0; n < Math.max(dels.length, adds.length); n++) rows.push({ left: dels[n] ?? null, right: adds[n] ?? null });
  }
  return rows;
}
