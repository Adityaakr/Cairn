import { posix } from "node:path";
import picomatch from "picomatch";
import { Rejected } from "./errors.js";
import type { FileChange, Repo } from "./repo.js";

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|py)$/;
const TEST_NAME = /(?:\.(?:test|spec|test-d|e2e|cy)\.[cm]?[jt]sx?|(?:^|\/)test_[^/]*\.py|_test\.py|(?:^|\/)tests?\.(?:py|[cm]?[jt]sx?))$/;
const TEST_DIR = /(?:^|\/)(?:__tests__|tests?|specs?|e2e|testing|__snapshots__|__mocks__|__fixtures__|fixtures)\//;
const DOC = /(?:\.(?:md|mdx|rst|adoc|txt)$|(?:^|\/)(?:docs?|\.changeset|\.github|changelog\.d|newsfragments|news)\/|(?:^|\/)(?:licen[cs]e|changelog|authors|contributors)[^/]*$)/i;
const REQUIREMENTS = /(?:^|\/)(?:[^/]*requirements[^/]*|constraints[^/]*)\.txt$|(?:^|\/)requirements\/[^/]+\.txt$/;

/** A file that holds tests or that tests lean on: cases, helpers, fixtures and snapshots. */
export function isTestPath(path: string): boolean {
  return TEST_NAME.test(path) || TEST_DIR.test(path) || /\.snap$/.test(path) || /(?:^|\/)conftest\.py$/.test(path);
}

export function isDocPath(path: string): boolean {
  return DOC.test(path) && !REQUIREMENTS.test(path);
}

export interface TestCase {
  name: string;
  skipped: boolean;
}

/** Blanks out comments but keeps strings and line breaks, so a commented-out test is not a test. */
export function stripComments(source: string, python: boolean): string {
  let out = "";
  let i = 0;
  let lastCode = "";
  while (i < source.length) {
    const char = source[i]!;
    const pair = source.slice(i, i + 2);
    if (python ? char === "#" : pair === "//") {
      while (i < source.length && source[i] !== "\n") i++;
      continue;
    }
    if (!python && pair === "/*") {
      const end = source.indexOf("*/", i + 2);
      const body = source.slice(i, end === -1 ? source.length : end + 2);
      out += body.replace(/[^\n]/g, " ");
      i += body.length;
      continue;
    }
    if (python && (source.startsWith('"""', i) || source.startsWith("'''", i))) {
      const quote = source.slice(i, i + 3);
      const end = source.indexOf(quote, i + 3);
      const body = source.slice(i, end === -1 ? source.length : end + 3);
      out += body.replace(/[^\n]/g, " ");
      i += body.length;
      continue;
    }
    // A slash after an operator starts a regular expression, which may hold quotes.
    if (!python && char === "/" && /[(,=:[!&|?{};\n]|^$/.test(lastCode)) {
      const match = /^\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\//.exec(source.slice(i, i + 2000));
      if (match) {
        out += " ".repeat(match[0].length);
        i += match[0].length;
        lastCode = "/";
        continue;
      }
    }
    if (char === '"' || char === "'" || (char === "`" && !python)) {
      let end = i + 1;
      while (end < source.length && source[end] !== char && (char === "`" || source[end] !== "\n")) end += source[end] === "\\" ? 2 : 1;
      out += source.slice(i, end + 1);
      i = end + 1;
      lastCode = char;
      continue;
    }
    if (!/\s/.test(char)) lastCode = char;
    else if (char === "\n" && lastCode === "") lastCode = "\n";
    out += char;
    i++;
  }
  return out;
}

const JS_CASE = /(?<![.\w$])(it|test|fit|xit|xtest|specify|bench)((?:\.\w+)*)\s*(?:<[^>()]*>\s*)?\(\s*(["'`])((?:\\.|(?!\3)[\s\S])*?)\3/g;
/** test.each(table)("name") and test.skipIf(condition)("name"). */
const JS_CASE_AFTER_CALL = /(?<![.\w$])(it|test)((?:\.\w+)+)\s*(?:\([^`]*?\)|`[^`]*`)\s*\(\s*(["'`])((?:\\.|(?!\3)[\s\S])*?)\3/g;
const SKIP_WORD = /\.(?:skip|todo|fixme|fails)\b/;

/** The test cases written in a file, read without running it. */
export function readCases(path: string, source: string): TestCase[] {
  if (!CODE.test(path)) return [];
  const python = path.endsWith(".py");
  const code = stripComments(source, python);
  return python ? pythonCases(code) : scriptCases(code);
}

function scriptCases(code: string): TestCase[] {
  const found = new Map<number, TestCase>();
  for (const pattern of [JS_CASE, JS_CASE_AFTER_CALL]) {
    for (const match of code.matchAll(pattern)) {
      if (found.has(match.index)) continue;
      const skipped = match[1]!.startsWith("x") || SKIP_WORD.test(match[2]!);
      found.set(match.index, { name: match[4]!.replace(/\s+/g, " ").trim(), skipped });
    }
  }
  return [...found].sort(([a], [b]) => a - b).map(([, item]) => item);
}

function pythonCases(code: string): TestCase[] {
  const cases: TestCase[] = [];
  let decorators: string[] = [];
  let group: { name: string; indent: number; skipped: boolean } | null = null;
  for (const line of code.split("\n")) {
    if (line.trim() === "") continue;
    const indent = line.length - line.trimStart().length;
    const text = line.trim();
    if (text.startsWith("@")) {
      decorators.push(text);
      continue;
    }
    if (group && indent <= group.indent) group = null;
    const skipped = decorators.some((item) => /(?:mark\.|unittest\.|^@)(?:skip|xfail|expectedFailure)(?!if|If|Unless)\b/.test(item));
    const klass = /^class\s+(\w+)/.exec(text);
    const test = /^(?:async\s+)?def\s+(test\w*)\s*\(/.exec(text);
    if (klass) group = { name: klass[1]!, indent, skipped };
    if (test) cases.push({ name: group ? `${group.name}.${test[1]}` : test[1]!, skipped: skipped || (group?.skipped ?? false) });
    if (klass || /^(?:async\s+)?def\s/.test(text)) decorators = [];
    // A decorator can run over several lines, so keep it until the def it belongs to.
    else if (indent === 0 && !/^[)\]}]/.test(text)) decorators = [];
  }
  return cases;
}

/** Words that switch off a whole group or file. */
function blanketSkips(path: string, source: string): number {
  const code = stripComments(source, path.endsWith(".py"));
  const pattern = path.endsWith(".py")
    ? /^pytestmark\s*=.*\bskip\b(?!if)|^\s*pytest\.skip\([^)]*allow_module_level\s*=\s*True/gm
    : /(?<![.\w$])(?:(?:describe|suite|context)\.skip|xdescribe|xcontext|(?:describe|suite|context|it|test)\.only|fit|fdescribe)\b/g;
  return [...code.matchAll(pattern)].length;
}

const SETTINGS_FILE =
  /(?:^|\/)(?:package\.json|[jt]sconfig[^/]*\.json|[^/]*\.config\.(?:[cm]?[jt]s|json)|[^/]*\.workspace\.(?:[cm]?[jt]s|json)|\.(?:eslintrc|mocharc|c8rc|nycrc|taprc)[^/]*|biome\.jsonc?|deno\.jsonc?|project\.json|turbo\.json|pyproject\.toml|pytest\.(?:ini|toml)|setup\.cfg|tox\.(?:ini|toml)|noxfile\.py|tasks\.py|[Mm]akefile|[Jj]ustfile)$|(?:^|\/)scripts\//;
const EXCLUDE_KEY = /^(?:exclude\w*|ignore\w*|globalignores?|\w*ignorepatterns|norecursedirs|collect_ignore\w*|skip\w*)$/i;
const LIST_KEY = /^(?:testpaths|python_files|include\w*|files|roots|projects|paths|testdir|testmatch|dir|spec|allowdefaultproject)$/i;
const EXCLUDE_FLAG = /^(?:--?(?:exclude|ignore|ignore-glob|ignore-pattern|deselect|testPathIgnorePatterns|x))(?:=|$)/;

export interface TestList {
  /** Test files that the settings name, by path, folder or pattern. */
  listed: Set<string>;
  /** Test files that the settings leave out. */
  excluded: Set<string>;
}

/**
 * Reads which test files a settings file names. It works on any format, because it looks at
 * the strings and the key each one sits under, and not at what the tool would make of them.
 */
export function readTestList(path: string, source: string, testFiles: string[]): TestList {
  const list: TestList = { listed: new Set(), excluded: new Set() };
  const base = posix.dirname(path);
  for (const { key, value } of settingStrings(path, source)) {
    const words = /\s/.test(value) ? value.split(/\s+/) : [value];
    let flagged = false;
    for (const word of words) {
      const isFlag = EXCLUDE_FLAG.test(word);
      const target = word.replace(/^--?[\w-]+=/, "").replace(/^['"]|['"]$/g, "");
      const exclude = EXCLUDE_KEY.test(key) || isFlag || flagged || target.startsWith("!");
      flagged = isFlag && !word.includes("=");
      if (target === "" || target.startsWith("-")) continue;
      for (const file of matchTests(target.replace(/^!/, ""), base, testFiles, LIST_KEY.test(key) || EXCLUDE_KEY.test(key))) {
        (exclude ? list.excluded : list.listed).add(file);
      }
    }
  }
  return list;
}

function matchTests(raw: string, base: string, testFiles: string[], bareFolders: boolean): string[] {
  const target = posix.normalize(posix.join(base, raw.replace(/^<rootDir>\/?/, "").replace(/^\/(?!\/)/, "") || "."));
  if (/[*?{[]/.test(target)) {
    try {
      const matches = picomatch(target, { dot: true });
      return testFiles.filter((file) => matches(file));
    } catch {
      return [];
    }
  }
  const folder = `${target.replace(/\/$/, "")}/`;
  const isFolder = bareFolders || raw.includes("/");
  return testFiles.filter((file) => file === target || (isFolder && target !== "." && file.startsWith(folder)));
}

/** Every string in a settings file with the key of the list or value it sits in. */
function* settingStrings(path: string, source: string): Generator<{ key: string; value: string }> {
  if (/\.(?:ini|cfg)$/.test(path)) {
    let key = "";
    for (const line of source.split("\n")) {
      if (/^\s*[#;[]/.test(line)) continue;
      const pair = /^([\w-]+)\s*[=:]\s*(.*)$/.exec(line);
      if (pair) key = pair[1]!;
      const value = (pair ? pair[2]! : line).trim();
      if (value) yield { key, value };
    }
    return;
  }
  if (/(?:^|\/)(?:[Mm]akefile|[Jj]ustfile)$|\.sh$/.test(path)) {
    for (const line of source.split("\n")) if (!/^\s*#/.test(line) && line.trim()) yield { key: "", value: line.trim() };
    return;
  }
  const code = stripComments(source, /\.(?:py|toml)$/.test(path));
  const token = /(["'`])((?:\\.|(?!\1)[\s\S])*?)\1(\s*[:=](?![=>]))?|([A-Za-z_$][\w$.-]*)\s*(\?\s*)?[:=](?![=>])|([A-Za-z_$][\w$]*)\s*\(|[[\]{}(),]/g;
  const stack: string[] = [];
  let key = "";
  for (const match of code.matchAll(token)) {
    if (match[4] !== undefined) key = match[4].split(".").at(-1)!;
    else if (match[6] !== undefined) {
      stack.push(key);
      key = match[6];
    } else if (match[2] !== undefined) {
      if (match[3]) key = match[2];
      else yield { key: key || stack.at(-1) || "", value: match[2] };
    } else if (/[[{(]/.test(match[0])) stack.push(key);
    else if (/[\]})]/.test(match[0])) key = stack.pop() ?? "";
  }
}

export interface TestComparison {
  /** Test files whose final version is used on both sides. */
  held: string[];
  /** Test files the final version removed, with every case found elsewhere. */
  removed: string[];
}

/**
 * Compares the tests of two trees without running them, and rejects if any test went missing.
 * This is what catches a lint or type check that went green because its file list got shorter.
 */
export async function compareTests(repo: Repo, before: string, after: string, changes: FileChange[]): Promise<TestComparison> {
  const testChanges = changes.filter((change) => isTestPath(change.path));
  const read = async (tree: string, path: string) => (await repo.read(tree, path)) ?? "";

  const old = new Map<string, TestCase[]>();
  const fresh: TestCase[] = [];
  const blanket: string[] = [];
  for (const { path, status } of testChanges) {
    if (!CODE.test(path)) continue;
    const was = status === "A" ? "" : await read(before, path);
    const now = status === "D" ? "" : await read(after, path);
    old.set(path, readCases(path, was));
    fresh.push(...readCases(path, now));
    if (status !== "A" && blanketSkips(path, now) > blanketSkips(path, was)) blanket.push(path);
  }

  const left = countBy(fresh.map((item) => item.name));
  const active = countBy(fresh.filter((item) => !item.skipped).map((item) => item.name));
  const missing = new Map<string, string[]>();
  const skipped: string[] = [];
  for (const [path, cases] of old) {
    for (const item of cases) {
      if (!take(left, item.name)) missing.set(path, [...(missing.get(path) ?? []), item.name]);
      else if (!item.skipped && !take(active, item.name)) skipped.push(`${path}: ${item.name}`);
    }
  }

  const deleted = testChanges.filter((change) => change.status === "D").map((change) => change.path);
  const lost = deleted.filter((path) => missing.has(path) || (TEST_NAME.test(path) && old.get(path)?.length === 0));
  if (lost.length > 0) {
    throw new Rejected("test_file_removed", `${count(lost.length, "test file")} disappeared between the two runs.`, lost);
  }
  if (missing.size > 0) {
    const names = [...missing].flatMap(([path, cases]) => cases.map((name) => `${path}: ${name}`));
    throw new Rejected("test_case_removed", `${count(names.length, "test case")} disappeared between the two runs.`, names);
  }
  if (skipped.length > 0 || blanket.length > 0) {
    const details = [...skipped, ...blanket.map((path) => `${path}: a whole group is skipped, or .only leaves the rest out`)];
    throw new Rejected("test_skipped", "Tests that counted before are skipped now.", details);
  }

  await compareLists(repo, before, after, changes);
  return { held: testChanges.filter((change) => change.status !== "D").map((change) => change.path), removed: deleted };
}

async function compareLists(repo: Repo, before: string, after: string, changes: FileChange[]): Promise<void> {
  const settings = changes.filter((change) => SETTINGS_FILE.test(change.path) && !isTestPath(change.path));
  if (settings.length === 0) return;
  // Only files that exist on both sides: a deleted or moved file was judged by its cases already.
  const remaining = new Set((await repo.entries(after)).keys());
  const testFiles = [...(await repo.entries(before)).keys()].filter((path) => isTestPath(path) && CODE.test(path) && remaining.has(path));
  const union = async (tree: string) => {
    const total: TestList = { listed: new Set(), excluded: new Set() };
    for (const { path } of settings) {
      const source = await repo.read(tree, path);
      if (source === null) continue;
      const list = readTestList(path, source, testFiles);
      for (const file of list.listed) total.listed.add(file);
      for (const file of list.excluded) total.excluded.add(file);
    }
    return total;
  };
  const was = await union(before);
  const now = await union(after);
  const dropped = [...was.listed].filter((file) => !now.listed.has(file));
  const newlyExcluded = [...now.excluded].filter((file) => !was.excluded.has(file));
  const lost = [...new Set([...dropped, ...newlyExcluded])].sort();
  if (lost.length > 0) {
    throw new Rejected("test_list_shrunk", `${count(lost.length, "test file")} cut from the project's test list between the two runs.`, lost);
  }
}

export function countBy(names: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return counts;
}

function take(counts: Map<string, number>, name: string): boolean {
  const left = counts.get(name) ?? 0;
  if (left === 0) return false;
  counts.set(name, left - 1);
  return true;
}

export function count(amount: number, noun: string): string {
  return `${amount} ${noun}${amount === 1 ? "" : "s"}`;
}
