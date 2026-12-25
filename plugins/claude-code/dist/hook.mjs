// Built from packages/cli/src by `pnpm --filter @cairn/cli build`. Edit the source, not this file.

// src/hooks/claude-code.ts
import { readFileSync as readFileSync2 } from "node:fs";

// src/core/detector.ts
import { existsSync as existsSync3, realpathSync as realpathSync2 } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { basename as basename2, dirname, isAbsolute as isAbsolute2, join as join3, relative, resolve } from "node:path";

// src/core/shell.ts
var KEYWORDS = /* @__PURE__ */ new Set([
  "if",
  "then",
  "else",
  "elif",
  "fi",
  "for",
  "while",
  "until",
  "do",
  "done",
  "case",
  "esac",
  "function",
  "select",
  "{",
  "}",
  "[[",
  "(("
]);
function skipParens(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === "\\") i++;
    else if (c === "'") {
      i = src.indexOf("'", i + 1);
      if (i < 0) return -1;
    } else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return i + 1;
  }
  return -1;
}
function unwrapSubshell(src) {
  const trimmed = src.trim();
  if (!trimmed.startsWith("(") || trimmed.startsWith("((")) return trimmed;
  return skipParens(trimmed, 0) === trimmed.length ? trimmed.slice(1, -1).trim() : trimmed;
}
function parseShell(command) {
  const src = unwrapSubshell(command.replace(/\\\r?\n/g, " "));
  const segments = [];
  let words = [];
  let raw = [];
  let word = "";
  let rawWord = "";
  let started = false;
  let dropWord = false;
  const endWord = () => {
    if (started) {
      if (dropWord) dropWord = false;
      else {
        words.push(word);
        raw.push(rawWord);
      }
    }
    word = "";
    rawWord = "";
    started = false;
  };
  const endSegment = (op) => {
    endWord();
    if (words.length > 0) segments.push({ words, text: raw.join(" "), next: op });
    words = [];
    raw = [];
  };
  const take = (text, value = text) => {
    word += value;
    rawWord += text;
    started = true;
  };
  for (let i = 0; i < src.length; ) {
    const c = src[i];
    const two = src.slice(i, i + 2);
    if (c === "\\") {
      take(src.slice(i, i + 2), src[i + 1] ?? "");
      i += 2;
    } else if (c === "'") {
      const end = src.indexOf("'", i + 1);
      if (end < 0) return null;
      take(src.slice(i, end + 1), src.slice(i + 1, end));
      i = end + 1;
    } else if (c === '"') {
      let j = i + 1;
      let value = "";
      while (j < src.length && src[j] !== '"') {
        if (src[j] === "\\" && j + 1 < src.length) {
          value += src[j + 1];
          j += 2;
        } else if (src.startsWith("$(", j)) {
          const end = skipParens(src, j + 1);
          if (end < 0) return null;
          value += src.slice(j, end);
          j = end;
        } else value += src[j++];
      }
      if (j >= src.length) return null;
      take(src.slice(i, j + 1), value);
      i = j + 1;
    } else if (c === "`") {
      const end = src.indexOf("`", i + 1);
      if (end < 0) return null;
      take(src.slice(i, end + 1));
      i = end + 1;
    } else if (two === "$(") {
      const end = skipParens(src, i + 1);
      if (end < 0) return null;
      take(src.slice(i, end));
      i = end;
    } else if (two === "${") {
      const end = src.indexOf("}", i);
      if (end < 0) return null;
      take(src.slice(i, end + 1));
      i = end + 1;
    } else if (c === "#" && !started) {
      const end = src.indexOf("\n", i);
      i = end < 0 ? src.length : end;
    } else if (two === "<<") {
      return null;
    } else if (two === "&>" || c === ">" || c === "<") {
      if (started && /^\d+$/.test(rawWord)) {
        word = "";
        rawWord = "";
        started = false;
      } else endWord();
      const op = /^(&>>|&>|>>|>&|>\||>|<&|<)/.exec(src.slice(i))[0];
      i += op.length;
      dropWord = true;
    } else if (two === "&&" || two === "||") {
      endSegment(two);
      i += 2;
    } else if (two === "|&") {
      endSegment("|");
      i += 2;
    } else if (c === "|" || c === ";" || c === "&") {
      if (two === ";;") return null;
      endSegment(c);
      i++;
    } else if (c === "\n") {
      endSegment(";");
      i++;
    } else if (c === "(" || c === ")") {
      return null;
    } else if (/\s/.test(c)) {
      endWord();
      i++;
    } else {
      take(c);
      i++;
    }
  }
  endSegment(null);
  const last = segments.at(-1);
  if (last && last.next === ";") last.next = null;
  if (segments.some((s) => KEYWORDS.has(s.words[0]))) return null;
  return segments;
}

// src/core/checks.ts
var ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
var QUIET = /* @__PURE__ */ new Set(["cd", "export", "source", ".", "set", "echo", "true", "printf", "unset", "pwd", "clear"]);
var PASS_THROUGH = /* @__PURE__ */ new Set(["tail", "head", "cat", "tee"]);
var NOT_A_CHECK = /^(--version|--help|--watch(=.*)?|--watchAll|--fix|--fix-dry-run|--write|--init|--collect-only|--co|--listTests|--list|--ui|--snapshot-update|--updateSnapshot|--update-snapshots?|--update)$/;
var DIRECT = {
  vitest: "test",
  jest: "test",
  mocha: "test",
  ava: "test",
  tap: "test",
  uvu: "test",
  pytest: "test",
  "py.test": "test",
  tox: "test",
  nox: "test",
  unittest: "test",
  tsc: "typecheck",
  "vue-tsc": "typecheck",
  tsgo: "typecheck",
  "svelte-check": "typecheck",
  attw: "typecheck",
  mypy: "typecheck",
  pyright: "typecheck",
  basedpyright: "typecheck",
  dmypy: "typecheck",
  eslint: "lint",
  oxlint: "lint",
  flake8: "lint",
  pylint: "lint",
  xo: "lint",
  standard: "lint",
  stylelint: "lint",
  knip: "lint",
  publint: "lint",
  tsup: "build",
  webpack: "build",
  rollup: "build",
  unbuild: "build",
  tsdown: "build"
};
var WITH_SUBCOMMAND = {
  playwright: { test: "test" },
  cypress: { run: "test" },
  biome: { check: "check", lint: "lint", ci: "check" },
  deno: { test: "test", lint: "lint", check: "typecheck" },
  vite: { build: "build" },
  next: { build: "build", lint: "lint" },
  astro: { build: "build", check: "typecheck" },
  svelte: { check: "typecheck" }
};
function kindOfName(name) {
  if (/(^|[:\-_.])(watch|dev|fix|format|update|clean|serve|start|install|gen|generate)($|[:\-_.])/.test(name)) return null;
  const has = (words) => new RegExp(`(^|[:\\-_./])(${words})($|[:\\-_.])`).test(name);
  if (has("test|tests|spec|unit|e2e|integration|coverage")) return "test";
  if (has("typecheck|type-check|types|tsc|check-types|check-type|mypy|pyright")) return "typecheck";
  if (has("lint|eslint|ruff")) return "lint";
  if (has("build|compile")) return "build";
  if (has("check|checks|verify|validate|ci")) return "check";
  return null;
}
function skipFlags(words, takesValue) {
  let i = 0;
  while (i < words.length && words[i].startsWith("-")) {
    i += takesValue.test(words[i]) && !words[i].includes("=") ? 2 : 1;
  }
  return words.slice(i);
}
var PACKAGE_MANAGER_VALUES = /^(--filter|-F|--prefix|-C|--dir|--cwd|--workspace|-w)$/;
function classify(input) {
  let words = [...input];
  while (words[0] && ASSIGNMENT.test(words[0])) words.shift();
  if (words[0] === "env" || words[0] === "time" || words[0] === "command") return classify(words.slice(1));
  if (words[0] === "timeout" || words[0] === "gtimeout") {
    return classify(skipFlags(words.slice(1), /^(-k|-s|--signal|--kill-after)$/).slice(1));
  }
  if (words.length === 0) return null;
  if (words.some((w) => NOT_A_CHECK.test(w))) return null;
  const tool = words[0].replace(/^.*\//, "");
  const rest = words.slice(1);
  if (tool === "npx" || tool === "bunx" || tool === "pnpx" || tool === "uvx") {
    return classify(skipFlags(rest, /^(-p|--package|--from|--with)$/));
  }
  if (tool === "npm" || tool === "pnpm" || tool === "yarn" || tool === "bun") {
    const values = tool === "npm" ? PACKAGE_MANAGER_VALUES : /^(--filter|-F|--prefix|-C|--dir|--cwd)$/;
    let args = skipFlags(rest, values);
    if (args[0] === "workspace" && tool === "yarn") args = args.slice(2);
    if (args[0] === "exec" || args[0] === "dlx" || args[0] === "x") {
      return classify(skipFlags(args.slice(1), /^$/));
    }
    const explicit = args[0] === "run" || args[0] === "run-script";
    if (explicit) args = skipFlags(args.slice(1), values);
    const script = args[0];
    if (!script) return null;
    if (script === "t" && tool === "npm") return "test";
    if (!explicit && tool === "npm" && script !== "test") return null;
    if (!explicit && /^(ci|install|add|publish|pack|audit)$/.test(script)) return null;
    return kindOfName(script) ?? (explicit ? null : classify(args));
  }
  if ((tool === "uv" || tool === "poetry" || tool === "pipenv" || tool === "hatch" || tool === "pdm" || tool === "rye") && rest[0] === "run") {
    const args = skipFlags(rest.slice(1), /^(--with|--extra|--group|--python|-p|--package|--directory|--env-file)$/);
    return classify(args) ?? (args.length === 1 ? kindOfName(args[0]) : null);
  }
  if (/^python(\d(\.\d+)?)?$/.test(tool)) {
    if (rest[0] === "-m" && rest[1] === "build") return "build";
    if (rest[0] === "-m") return classify(rest.slice(1));
    return null;
  }
  if (tool === "node") return rest.includes("--test") ? "test" : null;
  if (tool === "ruff") return rest[0] === "check" || rest[0] === "format" && rest.includes("--check") ? "lint" : null;
  if (tool === "prettier") return rest.includes("--check") || rest.includes("-c") ? "lint" : null;
  if (tool === "black" || tool === "isort") return rest.some((w) => w.startsWith("--check")) ? "lint" : null;
  if (tool === "turbo" || tool === "nx" || tool === "make" || tool === "just") {
    const args = skipFlags(rest, /^(-C|-f|-j|--filter)$/).filter((w) => w !== "run" && !ASSIGNMENT.test(w));
    return args[0] ? kindOfName(args[0].replace(/^.*:/, "")) : null;
  }
  if (WITH_SUBCOMMAND[tool]) return WITH_SUBCOMMAND[tool][rest[0] ?? ""] ?? null;
  const kind = Object.hasOwn(DIRECT, tool) ? DIRECT[tool] : null;
  if (kind === "test" && /^(vitest|jest)$/.test(tool) && rest.includes("-u")) return null;
  if ((kind === "typecheck" || kind === "build" || tool === "vitest") && (rest.includes("-w") || rest[0] === "watch")) return null;
  return kind;
}
function stripAnsi(text) {
  return text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(\u0007|\u001b\\)/g, "");
}
var FAILED = [
  /\b[1-9]\d* failed\b/i,
  /\berror TS\d+/,
  /\bFound [1-9]\d* errors?\b/,
  /✖ [1-9]\d* problems? \([1-9]\d* errors?/,
  /\bnpm (ERR!|error)/,
  /\bELIFECYCLE\b/,
  /exited with code [1-9]|[Cc]ommand failed with exit code [1-9]/,
  /^# fail [1-9]/m,
  /^ℹ fail [1-9]/m,
  /=+ .*\b[1-9]\d* errors?\b.* =+/,
  /\b[1-9]\d* failing\b/
];
var PASSED = [
  /\bTests?:?\s+[1-9]\d* passed\b/,
  /=+ .*\b[1-9]\d* passed\b.* =+/,
  /^[1-9]\d* passed\b.* in [\d.]+s/m,
  /\bSuccess: no issues found\b/,
  /\bAll checks passed!/,
  /\b0 errors, 0 warnings/,
  /^# fail 0$/m,
  /^ℹ fail 0$/m
];
function readOutcome(output, unfiltered, silentOnSuccess) {
  const text = stripAnsi(output).trim();
  if (FAILED.some((re) => re.test(text))) return 1;
  if (!unfiltered) return null;
  if (PASSED.some((re) => re.test(text))) return 0;
  return silentOnSuccess && text === "" ? 0 : null;
}
function echoedExit(echo, piped, output) {
  if (!echo || echo.words[0] !== "echo" && echo.words[0] !== "printf") return null;
  const template = echo.words.slice(1).filter((w) => w !== "-e" && w !== "-n").join(" ");
  const variable = piped ? /\$\{PIPESTATUS\[0\]\}|\$\{?pipestatus\[1\]\}?/ : /\$\?/;
  const at = variable.exec(template);
  if (!at) return null;
  const escape = (s) => s.replace(/\\n/g, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`${escape(template.slice(0, at.index))}(\\d{1,3})(?!\\d)`, "g");
  const match = [...stripAnsi(output).matchAll(pattern)].at(-1);
  return match ? Number(match[1]) : null;
}
function isInconclusive(exit) {
  return exit === 124 || exit === 126 || exit === 127 || exit >= 128;
}
function findCheckRuns(command, exit, output) {
  const segments = parseShell(command);
  if (!segments) return [];
  const checks = [];
  let dir = null;
  segments.forEach((segment, index) => {
    if (segment.words[0] === "cd") {
      const target = segment.words[1] ?? null;
      dir = dir && target && !/^[/~]/.test(target) ? `${dir}/${target}` : target;
      return;
    }
    if (index > 0 && segments[index - 1].next === "|") return;
    const kind = classify(segment.words);
    if (kind) checks.push({ index, kind, dir });
  });
  if (checks.length === 0) return [];
  const pipefail = segments.some((s) => s.words[0] === "set" && s.words.includes("pipefail"));
  let chainStart = segments.length - 1;
  while (chainStart > 0 && ["&&", "|"].includes(segments[chainStart - 1].next ?? "")) chainStart--;
  const chainIsPlain = segments.at(-1).next === null;
  const heads = segments.filter((s, i) => i >= chainStart && segments[i - 1]?.next !== "|" && !QUIET.has(s.words[0]));
  const runs = [];
  for (const { index, kind, dir: checkDir } of checks) {
    const segment = segments[index];
    if (segment.next === "&") continue;
    let end = index;
    while (segments[end].next === "|") end++;
    const piped = end > index;
    const base = { command: segment.text, kind, dir: checkDir };
    const covered = index >= chainStart && chainIsPlain && (chainStart === 0 || segments[chainStart - 1].next === ";");
    if (covered && (!piped || pipefail) && (exit === 0 || heads.length === 1)) {
      runs.push({ ...base, exit, source: "exit-code" });
      continue;
    }
    if (checks.length > 1) continue;
    const echoed = segments[end].next === ";" ? echoedExit(segments[end + 1], piped && !pipefail, output) : null;
    if (echoed !== null) {
      runs.push({ ...base, exit: echoed, source: "echoed" });
      continue;
    }
    const unfiltered = segments.slice(index + 1, end + 1).every((s) => PASS_THROUGH.has(s.words[0]));
    const alone = segments.every((s, i) => i >= index && i <= end || QUIET.has(s.words[0]));
    const silent = alone && (kind === "typecheck" || kind === "lint") && !/^(npm|pnpm|yarn|bun)$/.test(segment.words[0]);
    const read = readOutcome(output, unfiltered, silent && !segments.some((s) => s.words[0] === "echo"));
    if (read !== null) runs.push({ ...base, exit: read, source: "output" });
  }
  return runs.filter((run) => !isInconclusive(run.exit));
}

// src/core/git.ts
import { execFileSync } from "node:child_process";
var INHERITED = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_PREFIX", "GIT_NAMESPACE"];
function gitBuffer(cwd, args, options = {}) {
  const env = { ...process.env };
  for (const name of INHERITED) delete env[name];
  return execFileSync("git", ["-c", "core.fsmonitor=false", "-c", "core.quotePath=false", ...args], {
    cwd,
    env: { ...env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", LC_ALL: "C", ...options.env },
    input: options.input ?? "",
    timeout: options.timeout ?? 2e4,
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"]
  });
}
function git(cwd, args, options = {}) {
  return gitBuffer(cwd, args, options).toString("utf8").trimEnd();
}
function tryGit(cwd, args, options = {}) {
  try {
    return git(cwd, args, options);
  } catch {
    return null;
  }
}
function repoRoot(dir) {
  return tryGit(dir, ["rev-parse", "--show-toplevel"]) || null;
}
function publicUrl(remote) {
  const scp = /^(?:[^@/]+@)?([^:/]+\.[^:/]+):(?!\/\/)(.+)$/.exec(remote);
  let host;
  let path;
  if (scp) {
    host = scp[1];
    path = scp[2];
  } else {
    let url;
    try {
      url = new URL(remote);
    } catch {
      return null;
    }
    if (!/^(https?|ssh|git):$/.test(url.protocol) || !url.hostname.includes(".")) return null;
    host = url.hostname;
    path = url.pathname;
  }
  path = path.replace(/^\/+/, "").replace(/\/+$/, "").replace(/\.git$/, "");
  return path ? `https://${host.toLowerCase()}/${path}` : null;
}
function publicRemote(root) {
  const names = (tryGit(root, ["remote"]) ?? "").split("\n").filter(Boolean);
  const order = [.../* @__PURE__ */ new Set(["origin", "upstream", ...names])].filter((n) => names.includes(n));
  for (const name of order) {
    const raw = tryGit(root, ["remote", "get-url", name]);
    const url = raw ? publicUrl(raw) : null;
    if (url) return { name, url };
  }
  return null;
}

// src/core/snapshot.ts
import { copyFileSync, existsSync, lstatSync, rmSync, statSync, utimesSync } from "node:fs";
import { basename, isAbsolute, join } from "node:path";
var MAX_FILE_BYTES = 2 * 1024 * 1024;
var MAX_UNTRACKED = 2e3;
function isPrivatePath(path) {
  const name = basename(path).toLowerCase();
  if (/^\.env(\.|$)/.test(name)) return !/\.(example|sample|template|defaults?|dist)$/.test(name);
  return /\.(pem|key|p12|pfx|jks|keystore|kdbx|ovpn)$/.test(name) || /^id_(rsa|dsa|ecdsa|ed25519)$/.test(name) || /^(\.npmrc|\.pypirc|\.netrc|\.git-credentials|\.htpasswd|credentials|credentials\.json|service-account.*\.json|secrets?\.(json|ya?ml|toml))$/.test(name);
}
function split(raw) {
  return raw.split("\0").filter(Boolean);
}
var known = /* @__PURE__ */ new Map();
function gitPaths(root) {
  let paths = known.get(root);
  if (!paths) {
    const [index, objects] = git(root, ["rev-parse", "--git-path", "index", "--git-path", "objects"]).split("\n").map((path) => isAbsolute(path) ? path : join(root, path));
    paths = { index, objects };
    known.set(root, paths);
  }
  return paths;
}
function objectEnv(root, store) {
  return { GIT_OBJECT_DIRECTORY: store.objects(root), GIT_ALTERNATE_OBJECT_DIRECTORIES: gitPaths(root).objects };
}
function takeSnapshot(root, store) {
  const head = tryGit(root, ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]);
  if (!head) return null;
  const realIndex = gitPaths(root).index;
  const tempIndex = join(store.scratch(), `index-${process.pid}-${Math.random().toString(36).slice(2)}`);
  const env = { ...objectEnv(root, store), GIT_INDEX_FILE: tempIndex };
  try {
    if (existsSync(realIndex)) {
      copyFileSync(realIndex, tempIndex);
      const age = Math.floor(statSync(realIndex).mtimeMs / 1e3);
      utimesSync(tempIndex, age, age);
    } else git(root, ["read-tree", head], { env });
    const skipped = [];
    const staged = split(git(root, ["diff", "--cached", "--name-only", "--no-renames", "-z", head], { env })).filter(isPrivatePath);
    if (staged.length > 0) {
      git(root, ["reset", "-q", head, "--", ...staged.map((p) => `:(top,literal)${p}`)], { env });
      skipped.push(...staged);
    }
    const listed = split(git(root, ["ls-files", "-t", "-m", "-d", "-o", "--exclude-standard", "-z"], { env }));
    const tracked = listed.filter((entry) => entry[0] !== "?").map((entry) => entry.slice(2));
    let untracked = listed.filter((entry) => entry[0] === "?").map((entry) => entry.slice(2));
    if (untracked.length > MAX_UNTRACKED) {
      skipped.push(`${untracked.length} untracked files`);
      untracked = [];
    }
    const keep = [.../* @__PURE__ */ new Set([...tracked, ...untracked])].filter((path) => {
      if (path.endsWith("/")) return false;
      let size = 0;
      try {
        size = lstatSync(join(root, path)).size;
      } catch {
      }
      if (!isPrivatePath(path) && size <= MAX_FILE_BYTES) return true;
      skipped.push(path);
      return false;
    });
    if (keep.length > 0) {
      git(root, ["update-index", "--add", "--remove", "-z", "--stdin"], { env, input: `${keep.join("\0")}\0` });
    }
    return { head, tree: git(root, ["write-tree"], { env }), skipped: [...new Set(skipped)].sort() };
  } finally {
    rmSync(tempIndex, { force: true });
    rmSync(`${tempIndex}.lock`, { force: true });
  }
}
var DIFF = ["diff-tree", "-r", "--no-renames", "--no-ext-diff", "--no-textconv", "--no-color"];
function diff(root, store, from, to) {
  return gitBuffer(root, [...DIFF, "-p", "--binary", "--full-index", "--src-prefix=a/", "--dst-prefix=b/", from, to], {
    env: objectEnv(root, store)
  });
}
function changedFiles(root, store, from, to) {
  const raw = git(root, [...DIFF, "--numstat", "-z", from, to], { env: objectEnv(root, store) });
  return split(raw).map((line) => {
    const [added, removed, ...path] = line.split("	");
    return {
      path: path.join("	"),
      added: added === "-" ? null : Number(added),
      removed: removed === "-" ? null : Number(removed)
    };
  });
}

// src/core/store.ts
import { createHash } from "node:crypto";
import { appendFileSync, existsSync as existsSync2, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync as rmSync2, statSync as statSync2, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join as join2 } from "node:path";
var RED_TTL_MS = 14 * 24 * 60 * 60 * 1e3;
var MAX_REDS = 50;
function hash(...parts) {
  return createHash("sha256").update(parts.join("\0")).digest("hex");
}
function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}
var Store = class {
  home;
  constructor(home = process.env.CAIRN_HOME || join2(homedir(), ".cairn")) {
    this.home = home;
  }
  dir(...parts) {
    const path = join2(this.home, ...parts);
    mkdirSync(path, { recursive: true, mode: 448 });
    return path;
  }
  write(path, data) {
    const temp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    writeFileSync(temp, data, { mode: 384 });
    renameSync(temp, path);
  }
  key(root) {
    let real2 = root;
    try {
      real2 = realpathSync(root);
    } catch {
    }
    return hash(real2).slice(0, 16);
  }
  /** Git objects for snapshots live here, so the user's own repo gains nothing. */
  objects(root) {
    return this.dir("objects", this.key(root));
  }
  scratch() {
    return this.dir("tmp");
  }
  config() {
    return readJson(join2(this.home, "config.json")) ?? {};
  }
  saveConfig(patch) {
    this.dir();
    const next = { ...this.config(), ...patch };
    this.write(join2(this.home, "config.json"), `${JSON.stringify(next, null, 2)}
`);
    return next;
  }
  state(root) {
    const state = readJson(join2(this.home, "state", `${this.key(root)}.json`));
    return state ?? { root, reds: {}, offered: [] };
  }
  /** Reads, changes and writes one worktree's state under a lock. Hooks can run side by side. */
  update(root, change) {
    const dir = this.dir("state");
    const path = join2(dir, `${this.key(root)}.json`);
    const release = this.lock(`${path}.lock`);
    try {
      const state = this.state(root);
      const result = change(state);
      const cutoff = Date.now() - RED_TTL_MS;
      state.reds = Object.fromEntries(
        Object.entries(state.reds).filter(([, red]) => Date.parse(red.at) > cutoff).sort(([, a], [, b]) => Date.parse(b.at) - Date.parse(a.at)).slice(0, MAX_REDS)
      );
      state.offered = state.offered.slice(-200);
      this.write(path, `${JSON.stringify(state, null, 2)}
`);
      return result;
    } finally {
      release();
    }
  }
  lock(path) {
    const deadline = Date.now() + 5e3;
    for (; ; ) {
      try {
        mkdirSync(path, { mode: 448 });
        return () => rmSync2(path, { recursive: true, force: true });
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
        let age = 0;
        try {
          age = Date.now() - statSync2(path).mtimeMs;
        } catch {
          continue;
        }
        if (age > 1e4) rmSync2(path, { recursive: true, force: true });
        else if (Date.now() > deadline) throw new Error("state is locked by another process");
        else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
      }
    }
  }
  saveCapture(capture, patches) {
    const dir = this.dir("captures", capture.id);
    if (patches) {
      this.write(join2(dir, "red.patch"), patches.red);
      this.write(join2(dir, "green.patch"), patches.green);
      this.write(join2(dir, "change.patch"), patches.change);
    }
    this.write(join2(dir, "capture.json"), `${JSON.stringify(capture, null, 2)}
`);
  }
  capture(id) {
    return /^[a-z0-9]+$/.test(id) ? readJson(join2(this.home, "captures", id, "capture.json")) : null;
  }
  patch(id, side) {
    return readFileSync(join2(this.home, "captures", id, `${side}.patch`));
  }
  /** Newest first. */
  captures() {
    const dir = join2(this.home, "captures");
    if (!existsSync2(dir)) return [];
    return readdirSync(dir).map((id) => this.capture(id)).filter((c) => c !== null).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }
  /** Records that something went wrong in a hook, without what the command said. */
  logError(where, error) {
    try {
      const path = join2(this.dir(), "errors.log");
      if (existsSync2(path) && statSync2(path).size > 256 * 1024) rmSync2(path);
      const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
      appendFileSync(path, `${(/* @__PURE__ */ new Date()).toISOString()} ${where}: ${message}
`, { mode: 384 });
    } catch {
    }
  }
};

// src/core/detector.ts
var UNMEASURED = { tool_calls: null, nudges: null, dollars: null, tokens: null };
function real(path) {
  try {
    return realpathSync2(path);
  } catch {
    return path;
  }
}
function checkDirectory(cwd, dir) {
  if (!dir) return cwd;
  const target = dir.startsWith("~") ? join3(homedir2(), dir.slice(1)) : dir;
  const moved = isAbsolute2(target) ? target : resolve(cwd, target);
  if (existsSync3(moved)) return moved;
  return basename2(resolve(cwd)) === basename2(target) && existsSync3(dirname(cwd)) ? cwd : moved;
}
async function observe(store, event, meter) {
  const runs = findCheckRuns(event.command, event.exit, event.output);
  if (runs.length === 0) return [];
  const at = event.at ?? /* @__PURE__ */ new Date();
  const transitions = [];
  for (const run of runs) {
    const where = checkDirectory(event.cwd, run.dir);
    if (!existsSync3(where)) continue;
    const root = repoRoot(where);
    if (!root) continue;
    const dir = relative(real(root), real(where)) || ".";
    const key = hash(dir, run.command).slice(0, 16);
    const known2 = store.state(root).reds[key];
    if (run.exit === 0 && !known2) continue;
    if (run.exit !== 0 && known2) {
      store.update(root, (state) => {
        const red2 = state.reds[key];
        if (red2) red2.failures++;
      });
      continue;
    }
    const snapshot = takeSnapshot(root, store);
    if (!snapshot) continue;
    const moment = { at: at.toISOString(), head: snapshot.head, tree: snapshot.tree, exit: run.exit, source: run.source };
    if (run.exit !== 0) {
      store.update(root, (state) => {
        state.reds[key] ??= {
          ...moment,
          command: run.command,
          kind: run.kind,
          dir,
          harness: event.harness,
          session: event.session,
          mark: meter?.mark(),
          failures: 1
        };
      });
      continue;
    }
    const red = store.update(root, (state) => {
      const found = state.reds[key];
      delete state.reds[key];
      return found;
    });
    if (!red || red.tree === moment.tree) continue;
    const id = hash(key, red.tree, moment.tree).slice(0, 10);
    const measured = meter && red.session === event.session ? await meter.since(red.mark, red.at) : UNMEASURED;
    const capture = {
      version: 1,
      id,
      created_at: moment.at,
      root,
      repo_url: publicRemote(root)?.url ?? null,
      check: { command: run.command, kind: run.kind, dir },
      red: { at: red.at, head: red.head, tree: red.tree, exit: red.exit, source: red.source },
      green: moment,
      harness: event.harness,
      session: event.session,
      failures: red.failures,
      difficulty: { ...measured, minutes: Math.round((at.getTime() - Date.parse(red.at)) / 6e3) / 10 },
      files: changedFiles(root, store, red.tree, moment.tree),
      skipped: snapshot.skipped,
      shared: null
    };
    store.saveCapture(capture, {
      red: diff(root, store, red.head, red.tree),
      green: diff(root, store, red.head, moment.tree),
      change: diff(root, store, red.tree, moment.tree)
    });
    const offer = store.update(root, (state) => {
      const tag = `${event.session}:${key}`;
      if (state.offered.includes(tag)) return false;
      state.offered.push(tag);
      return true;
    });
    transitions.push({ capture, offer: offer && capture.repo_url !== null });
  }
  return transitions;
}
function offerLine(capture) {
  const count = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  const facts = [`${count(capture.files.length, "file")} changed`];
  if (capture.difficulty.tool_calls) facts.push(count(capture.difficulty.tool_calls, "tool call"));
  return `Cairn: \`${capture.check.command}\` was failing and now passes (${facts.join(", ")}). Your agent solved it. Put your name on it: run \`cairn share\`. Nothing is sent until you approve the exact change.`;
}

// src/hooks/transcript.ts
import { closeSync, openSync, readSync, statSync as statSync3 } from "node:fs";
var MAX_BYTES = 128 * 1024 * 1024;
function readFrom(path, offset) {
  const size = statSync3(path).size;
  const start = Math.max(offset, size - MAX_BYTES, 0);
  const buffer = Buffer.alloc(Math.max(size - start, 0));
  const file = openSync(path, "r");
  try {
    let read = 0;
    while (read < buffer.length) {
      const n = readSync(file, buffer, read, buffer.length - read, start + read);
      if (n === 0) break;
      read += n;
    }
    return buffer.toString("utf8", 0, read);
  } finally {
    closeSync(file);
  }
}
function isPersonWriting(entry) {
  if (entry.type !== "user" || entry.isMeta || entry.isSidechain) return false;
  if (entry.turnOrigin && entry.turnOrigin !== "human") return false;
  const content = entry.message?.content;
  const text = typeof content === "string" ? content : Array.isArray(content) ? content.find((b) => b?.type === "text")?.text : null;
  if (Array.isArray(content) && content.some((b) => b?.type === "tool_result")) return false;
  return typeof text === "string" && text.trim() !== "" && !/^\s*(<[a-z-]+>|\[Request interrupted)/.test(text);
}
function transcriptMeter(path) {
  if (!path) return void 0;
  return {
    mark: () => {
      try {
        return statSync3(path).size;
      } catch {
        return null;
      }
    },
    since: (mark) => {
      const none = { tool_calls: null, nudges: null, dollars: null, tokens: null };
      if (typeof mark !== "number") return none;
      let text;
      try {
        text = readFrom(path, mark);
      } catch {
        return none;
      }
      const tools = /* @__PURE__ */ new Set();
      const prompts = /* @__PURE__ */ new Set();
      const usage = /* @__PURE__ */ new Map();
      for (const line of text.split("\n")) {
        let entry;
        try {
          entry = JSON.parse(line);
        } catch {
          continue;
        }
        if (isPersonWriting(entry)) prompts.add(entry.promptId ?? entry.uuid ?? line);
        if (entry.type !== "assistant" || !entry.message) continue;
        if (Array.isArray(entry.message.content)) {
          for (const block of entry.message.content) if (block?.type === "tool_use") tools.add(block.id);
        }
        const u = entry.message.usage;
        if (u && entry.message.id) {
          const n = (name) => typeof u[name] === "number" ? u[name] : 0;
          usage.set(
            entry.message.id,
            n("input_tokens") + n("output_tokens") + n("cache_creation_input_tokens") + n("cache_read_input_tokens")
          );
        }
      }
      return {
        tool_calls: tools.size,
        nudges: prompts.size,
        dollars: null,
        tokens: [...usage.values()].reduce((a, b) => a + b, 0)
      };
    }
  };
}

// src/hooks/claude-code.ts
function toEvent(input) {
  const command = input.tool_input?.command;
  if (input.tool_name !== "Bash" || !command || !input.cwd || !input.session_id) return null;
  if (input.tool_input?.run_in_background || input.is_interrupt) return null;
  const base = { harness: "claude-code", session: input.session_id, cwd: input.cwd, command };
  const failure = input.hook_event_name === "PostToolUseFailure" ? input.error ?? "" : typeof input.tool_response === "string" ? input.tool_response : null;
  if (failure !== null) {
    const code = /^(?:Error: )?Exit code (\d+)/.exec(failure);
    if (!code || /^Command timed out after /m.test(failure)) return null;
    return { ...base, exit: Number(code[1]), output: failure.slice(code[0].length) };
  }
  if (input.hook_event_name !== "PostToolUse") return null;
  const response = input.tool_response ?? {};
  if (response.interrupted || response.backgroundTaskId) return null;
  return { ...base, exit: 0, output: `${response.stdout ?? ""}
${response.stderr ?? ""}` };
}
async function handle(input, store = new Store()) {
  const event = toEvent(input);
  if (!event || process.env.CAIRN_DISABLE === "1" || store.config().paused) return null;
  const transitions = await observe(store, event, transcriptMeter(input.transcript_path));
  const lines = transitions.filter((t) => t.offer).map((t) => offerLine(t.capture));
  return lines.length > 0 ? JSON.stringify({ systemMessage: lines.join("\n") }) : null;
}
async function main() {
  try {
    const reply = await handle(JSON.parse(readFileSync2(0, "utf8")));
    if (reply) process.stdout.write(reply);
  } catch (error) {
    new Store().logError("claude-code hook", error);
  }
}

// src/hooks/claude-code.entry.ts
await main();
