import { createHash } from "node:crypto";
import { constants, existsSync, readdirSync, realpathSync } from "node:fs";
import { mkdir, open, readFile, symlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, join, posix } from "node:path";
import semver from "semver";
import { parse as parseToml } from "smol-toml";
import type { Capture, Environment } from "@cairn/format";
import type { PackageManager } from "./command.js";
import { EngineError, Rejected } from "./errors.js";
import { exec } from "./exec.js";
import type { Repo } from "./repo.js";
import { tail } from "./repo.js";
import { runSandboxed } from "./sandbox.js";

const NODE_LOCKS: ReadonlyArray<readonly [string, PackageManager]> = [
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["package-lock.json", "npm"],
  ["npm-shrinkwrap.json", "npm"],
];
const TEST_GROUP = /^(?:tests?|testing|dev|develop|development)$/i;
const REQUIREMENT_FILES = [
  "requirements.txt",
  "requirements-dev.txt",
  "requirements_dev.txt",
  "requirements-test.txt",
  "requirements_test.txt",
  "dev-requirements.txt",
  "test-requirements.txt",
  "requirements/base.txt",
  "requirements/dev.txt",
  "requirements/test.txt",
  "requirements/tests.txt",
];
const INSTALL_TIMEOUT_MS = 900_000;

/** Folders of one engine run. Every path is real, with no links in it. */
export interface Layout {
  root: string;
  /** The repo always sits here, whichever side is in it, so paths in installed files stay right. */
  repo: string;
  home: string;
  tmp: string;
  out: string;
  tools: string;
  cache: string;
}

export interface Toolchain {
  environment: Environment;
  /** Names and versions of what really ran the check. */
  runtime: string;
  path: string[];
  readable: string[];
  env: Record<string, string>;
  /** Folder of the lockfile, relative to the repo root. */
  installDir: string;
  packageManagerSpec: string | null;
  /** What a repo with no uv.lock needs installed beyond its own dependencies. */
  pip: { extras: string; needs: string };
  commitDate: string;
  warnings: string[];
}

export function defaultCacheDir(): string {
  return process.env.CAIRN_CACHE_DIR ?? join(homedir(), ".cache", "cairn", "engine");
}

function which(program: string): string | null {
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (dir && existsSync(join(dir, program))) return realpathSync(join(dir, program));
  }
  return null;
}

/** Folders from the check's folder up to the repo root. */
function ancestors(workdir: string): string[] {
  const dirs = [workdir];
  for (let dir = workdir; dir !== "."; ) {
    dir = posix.dirname(dir);
    dirs.push(dir);
  }
  return dirs;
}

const at = (dir: string, file: string) => (dir === "." ? file : `${dir}/${file}`);

/** Works out the runtime, package manager and lockfile from the repo, unless the capture says. */
export async function detectToolchain(repo: Repo, tree: string, wanted: Capture["environment"], layout: Layout): Promise<Toolchain> {
  const files = await repo.entries(tree);
  const dirs = ancestors(wanted.workdir);
  if (wanted.workdir !== "." && ![...files.keys()].some((path) => path.startsWith(`${wanted.workdir}/`))) {
    throw new Rejected("rebuild_failed", `The folder ${wanted.workdir} is not in the repo.`);
  }
  return wanted.language === "typescript" ? detectNode(repo, tree, files, dirs, wanted, layout) : detectPython(repo, tree, files, dirs, wanted, layout);
}

type Files = Map<string, unknown>;

function find(files: Files, dirs: string[], names: readonly string[]): string | null {
  for (const dir of dirs) for (const name of names) if (files.has(at(dir, name))) return at(dir, name);
  return null;
}

async function readJson(repo: Repo, tree: string, path: string): Promise<Record<string, any>> {
  try {
    return JSON.parse((await repo.read(tree, path)) ?? "{}");
  } catch {
    throw new Rejected("rebuild_failed", `${path} is not valid JSON.`);
  }
}

async function detectNode(repo: Repo, tree: string, files: Files, dirs: string[], wanted: Capture["environment"], layout: Layout): Promise<Toolchain> {
  const warnings: string[] = [];
  const locks = NODE_LOCKS.filter(([, manager]) => !wanted.package_manager || manager === wanted.package_manager);
  const lockfile = find(files, dirs, locks.map(([name]) => name));
  const manifest = find(files, dirs, ["package.json"]);
  if (!manifest) throw new Rejected("rebuild_failed", "There is no package.json at or above the folder the check runs in.");
  const installDir = posix.dirname(lockfile ?? manifest);
  const root = files.has(at(installDir, "package.json")) ? await readJson(repo, tree, at(installDir, "package.json")) : {};
  const manager = wanted.package_manager ?? (lockfile ? locks.find(([name]) => posix.basename(lockfile) === name)![1] : "npm");
  if (manager === "uv" || manager === "pip") throw new EngineError(`${manager} cannot install a TypeScript repo`);
  if (!lockfile) warnings.push("The repo has no lockfile. Versions were picked as of the commit date and saved with the record.");

  const pin = [".nvmrc", ".node-version"].map((name) => find(files, dirs, [name])).find(Boolean);
  const asked = wanted.runtime?.version ?? (pin ? (await repo.read(tree, pin))?.trim().replace(/^v/, "") : undefined);
  const node = pickNode(asked, typeof root.engines?.node === "string" ? root.engines.node : undefined, warnings);

  return {
    environment: {
      language: "typescript",
      runtime: { name: "node", version: node.version.split(".")[0]! },
      package_manager: manager,
      workdir: wanted.workdir,
      lockfile,
      install: wanted.install,
      setup: wanted.setup,
    },
    runtime: `node ${node.version}`,
    path: [join(layout.tools, "bin"), join(layout.tools, "node_modules", ".bin"), join(node.home, "bin")],
    readable: [node.home, layout.tools],
    env: {},
    installDir,
    packageManagerSpec: await managerSpec(repo, tree, manager, lockfile, typeof root.packageManager === "string" ? root.packageManager : ""),
    pip: { extras: "", needs: "" },
    commitDate: repo.commitDate,
    warnings,
  };
}

/** The exact package manager the repo asks for, or the one that writes its lockfile version. */
async function managerSpec(repo: Repo, tree: string, manager: PackageManager, lockfile: string | null, pinned: string): Promise<string | null> {
  if (manager === "npm") return null;
  const pin = /^(pnpm|yarn)@(\d+\.\d+\.\d+)/.exec(pinned);
  const spec = (name: string, version: string) => (name === "yarn" && !version.startsWith("1.") ? `@yarnpkg/cli-dist@${version}` : `${name}@${version}`);
  if (pin && pin[1] === manager) return spec(pin[1]!, pin[2]!);
  const lock = lockfile ? ((await repo.read(tree, lockfile)) ?? "").slice(0, 2000) : "";
  if (manager === "yarn") return /^__metadata:/m.test(lock) ? "@yarnpkg/cli-dist@4" : "yarn@1.22.22";
  const major = Number(/^lockfileVersion:\s*'?(\d+)/m.exec(lock)?.[1] ?? 9);
  return `pnpm@${major >= 9 ? 10 : major >= 6 ? 8 : 7}`;
}

interface NodeInstall {
  version: string;
  /** The folder that holds bin/node. */
  home: string;
}

function installedNodes(): NodeInstall[] {
  const current = { version: process.versions.node, home: dirname(dirname(realpathSync(process.execPath))) };
  const managers = [
    [process.env.NVM_DIR ?? join(homedir(), ".nvm"), "versions/node", "."],
    [join(homedir(), ".local/share/fnm"), "node-versions", "installation"],
    [join(homedir(), ".volta"), "tools/image/node", "."],
  ] as const;
  const found = managers.flatMap(([base, folder, inner]) => {
    const dir = join(base, folder);
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .map((name) => ({ version: name.replace(/^v/, ""), home: join(dir, name, inner) }))
      .filter((item) => semver.valid(item.version) && existsSync(join(item.home, "bin/node")));
  });
  // The one running the engine first, then the newest.
  return [current, ...found.sort((a, b) => semver.rcompare(a.version, b.version))];
}

export function pickNode(asked: string | undefined, engines: string | undefined, warnings: string[], installed = installedNodes()): NodeInstall {
  const range = asked && semver.validRange(asked) ? asked : engines && semver.validRange(engines) ? engines : "*";
  const exact = installed.find((item) => semver.satisfies(item.version, range));
  if (exact) return exact;
  const major = semver.minVersion(range)?.major;
  const close = installed.find((item) => semver.major(item.version) === major);
  const chosen = close ?? installed[0]!;
  warnings.push(`The repo asks for Node ${range}. The check ran on Node ${chosen.version}.`);
  return chosen;
}

/** When each Python came out, so an old commit does not get a Python newer than itself. */
const PYTHONS: ReadonlyArray<readonly [string, string]> = [
  ["3.14", "2025-10-07"],
  ["3.13", "2024-10-07"],
  ["3.12", "2023-10-02"],
  ["3.11", "2022-10-24"],
  ["3.10", "2021-10-04"],
  ["3.9", "2020-10-05"],
];
const SETTLE_MS = 180 * 86_400_000;

/** The newest Python the project allows that had been out for half a year when the commit was made. */
export function pickPython(requires: string | undefined, commitDate: string): string {
  const range = (requires ?? "").replace(/~=\s*(\d+\.\d+)(?!\.)/g, ">=$1").replace(/,/g, " ").replace(/\.\*/g, "").replace(/==/g, "=").replace(/!=\s*\S+/g, "");
  const allowed = PYTHONS.filter(([version]) => !semver.validRange(range) || semver.satisfies(`${version}.99`, range));
  const settled = allowed.find(([, released]) => Date.parse(released) + SETTLE_MS <= Date.parse(commitDate));
  return (settled ?? allowed.at(-1) ?? PYTHONS[2]!)[0];
}

async function detectPython(repo: Repo, tree: string, files: Files, dirs: string[], wanted: Capture["environment"], layout: Layout): Promise<Toolchain> {
  const uv = which("uv");
  if (!uv) throw new EngineError("uv is not installed. The engine uses it for every Python repo: https://docs.astral.sh/uv/");
  const uvLock = wanted.package_manager === "pip" ? null : find(files, dirs, ["uv.lock"]);
  const manager = wanted.package_manager ?? (uvLock ? "uv" : "pip");
  if (manager !== "uv" && manager !== "pip") throw new EngineError(`${manager} cannot install a Python repo`);
  const manifest = uvLock ?? find(files, dirs, ["pyproject.toml", "setup.py", ...REQUIREMENT_FILES]);
  const installDir = manifest ? ancestorOf(manifest, dirs) : wanted.workdir;
  const project = await readProject(repo, tree, at(installDir, "pyproject.toml"));

  const pin = find(files, dirs, [".python-version"]);
  const pinned = pin ? /^\d+\.\d+(?:\.\d+)?/.exec((await repo.read(tree, pin)) ?? "")?.[0] : undefined;
  const version = wanted.runtime?.version ?? pinned ?? pickPython(project.requires, repo.commitDate);

  let install = wanted.install;
  if (!install && manager === "uv") {
    const extras = [...project.extras.map((name) => `--extra ${name}`), ...project.groups.filter((name) => name !== "dev").map((name) => `--group ${name}`)];
    // The tests' own dependencies often sit in an extra, which a plain sync leaves out.
    if (extras.length > 0) install = `uv sync --frozen ${extras.join(" ")}`;
  }
  const pythons = join(layout.cache, "python");
  const venv = join(layout.repo, installDir, ".venv");
  return {
    environment: {
      language: "python",
      runtime: { name: "python", version: version.split(".").slice(0, 2).join(".") },
      package_manager: manager,
      workdir: wanted.workdir,
      lockfile: uvLock,
      install,
      setup: wanted.setup,
    },
    runtime: `python ${version}`,
    path: [join(venv, "bin"), join(layout.tools, "bin")],
    readable: [pythons, dirname(uv), layout.tools, join(layout.cache, "uv")],
    env: {
      VIRTUAL_ENV: venv,
      UV_PYTHON: version,
      UV_PYTHON_PREFERENCE: "only-managed",
      UV_PYTHON_INSTALL_DIR: pythons,
      UV_CACHE_DIR: join(layout.cache, "uv"),
      UV_NO_PROGRESS: "1",
      UV_LINK_MODE: process.platform === "darwin" ? "clone" : "copy",
      PYTHONDONTWRITEBYTECODE: "1",
      PYTHONHASHSEED: "0",
    },
    installDir,
    packageManagerSpec: null,
    pip: { extras: "", needs: "" },
    commitDate: repo.commitDate,
    warnings: uvLock ? [] : ["The repo has no uv.lock. Versions were picked as of the commit date and saved with the record."],
  };
}

function ancestorOf(path: string, dirs: string[]): string {
  return dirs.find((dir) => dir === "." || path.startsWith(`${dir}/`)) ?? ".";
}

interface PythonProject {
  requires?: string;
  /** Extras and dependency groups that look like they hold test tools. */
  extras: string[];
  groups: string[];
}

async function readProject(repo: Repo, tree: string, path: string): Promise<PythonProject> {
  const text = await repo.read(tree, path);
  if (text === null) return { extras: [], groups: [] };
  let toml: Record<string, any>;
  try {
    toml = parseToml(text);
  } catch {
    throw new Rejected("rebuild_failed", `${path} is not valid TOML.`);
  }
  const names = (table: unknown) => Object.keys((table as object | undefined) ?? {}).filter((name) => TEST_GROUP.test(name));
  return {
    requires: typeof toml.project?.["requires-python"] === "string" ? toml.project["requires-python"] : undefined,
    extras: names(toml.project?.["optional-dependencies"]),
    groups: names(toml["dependency-groups"]),
  };
}

/** Changes for commands that run without a network: they cannot write to the shared cache, so they get their own. */
export function offlineEnv(tools: Toolchain, layout: Layout): Record<string, string> {
  if (tools.environment.language === "python") return { UV_OFFLINE: "1", UV_NO_SYNC: "1" };
  return { npm_config_offline: "true", npm_config_cache: join(layout.home, ".npm") };
}

/** The whole environment a command sees. Nothing from the engine's own environment passes through. */
export function commandEnv(tools: Toolchain, layout: Layout): Record<string, string> {
  return {
    PATH: [...tools.path, "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(delimiter),
    HOME: layout.home,
    TMPDIR: `${layout.tmp}/`,
    LANG: "en_US.UTF-8",
    TZ: "UTC",
    CI: "1",
    // FORCE_COLOR stays unset: Python's rich takes any value, even 0, as a yes.
    NO_COLOR: "1",
    npm_config_cache: join(layout.cache, "npm"),
    npm_config_store_dir: join(layout.cache, "pnpm"),
    npm_config_package_import_method: "clone-or-copy",
    // pnpm 11 and later read these names only.
    PNPM_CONFIG_STORE_DIR: join(layout.cache, "pnpm"),
    PNPM_CONFIG_PACKAGE_IMPORT_METHOD: "clone-or-copy",
    npm_config_manage_package_manager_versions: "false",
    npm_config_update_notifier: "false",
    npm_config_fund: "false",
    npm_config_audit: "false",
    // Runs share a cache. One waits for another's download as long as an install may take, and is not turned down for it.
    UV_LOCK_TIMEOUT: String(INSTALL_TIMEOUT_MS / 1000),
    YARN_CACHE_FOLDER: join(layout.cache, "yarn"),
    YARN_ENABLE_TELEMETRY: "0",
    YARN_ENABLE_GLOBAL_CACHE: "false",
    COREPACK_ENABLE_STRICT: "0",
    NEXT_TELEMETRY_DISABLED: "1",
    TURBO_TELEMETRY_DISABLED: "1",
    ...tools.env,
  };
}

/**
 * On macOS, /usr/bin/git is a wrapper that looks up the real one and keeps a cache in /var/folders.
 * The sandbox refuses that, so the wrapper prints an error into whatever reads its output.
 * Only git is replaced: the compiler wrappers also choose an SDK, which a direct call would lose.
 */
async function linkRealGit(layout: Layout): Promise<void> {
  if (process.platform !== "darwin") return;
  const found = await exec("/usr/bin/xcrun", ["-f", "git"]).catch(() => null);
  const git = found?.code === 0 ? found.stdout.toString("utf8").trim() : "";
  if (!git.startsWith("/") || git.includes("'")) return;
  await writeFile(join(layout.tools, "bin", "git"), `#!/bin/sh\nexec '${git}' "$@"\n`, { mode: 0o755 });
}

/** Puts the package manager in place once per run. */
export async function prepareTools(tools: Toolchain, layout: Layout): Promise<void> {
  await mkdir(join(layout.tools, "bin"), { recursive: true });
  await linkRealGit(layout);
  if (tools.environment.language === "python") {
    const uv = which("uv")!;
    await symlink(uv, join(layout.tools, "bin", "uv"));
    const version = tools.env.UV_PYTHON!;
    const run = (args: string[]) => exec(uv, args, { env: { ...commandEnv(tools, layout), HOME: layout.home }, cwd: layout.tools, timeoutMs: INSTALL_TIMEOUT_MS });
    const installed = await run(["python", "install", version]);
    if (installed.code !== 0) throw new Rejected("rebuild_failed", `Python ${version} could not be installed.`, tail(installed.output));
    const found = await run(["python", "find", version]);
    const real = found.code === 0 ? await exec(found.stdout.toString("utf8").trim(), ["-c", "import platform; print(platform.python_version())"]) : null;
    if (real?.code === 0) tools.runtime = `python ${real.stdout.toString("utf8").trim()}`;
    return;
  }
  if (!tools.packageManagerSpec) return;
  const result = await install(`npm install --prefix ${layout.tools} --no-save --ignore-scripts ${tools.packageManagerSpec}`, tools, layout, layout.tools);
  if (result.code !== 0) throw new Rejected("install_failed", `${tools.packageManagerSpec} could not be installed.`, tail(result.output));
}

/** Runs an install: a network, but still no home folder and no write access outside this run and its cache. */
function install(command: string, tools: Toolchain, layout: Layout, cwd: string) {
  return runSandboxed(command, {
    cwd,
    network: true,
    writable: [layout.repo, layout.home, layout.tmp, layout.tools, layout.cache],
    locks: pnpmLocks(tools),
    readable: tools.readable,
    env: commandEnv(tools, layout),
    timeoutMs: INSTALL_TIMEOUT_MS,
  });
}

/** A lockfile the engine wrote because the repo has none. */
export interface GeneratedLock {
  name: "package-lock.json" | "requirements.lock";
  content: string;
}

/** Installs the dependencies of whatever is checked out in layout.repo. */
export async function installDependencies(tools: Toolchain, layout: Layout, lock: GeneratedLock | null): Promise<GeneratedLock | null> {
  const cwd = join(layout.repo, tools.installDir);
  const env = tools.environment;
  const run = async (command: string, dir = cwd) => {
    const result = await install(command, tools, layout, dir);
    if (result.timedOut) throw new Rejected("install_failed", "The install ran out of time.", tail(result.output));
    if (result.code !== 0) throw new Rejected("install_failed", `The install failed: ${command}`, tail(result.output));
    return result;
  };

  if (env.language === "python") {
    if (env.package_manager === "uv") {
      await run(env.install ?? "uv sync --frozen");
      return null;
    }
    await run("uv venv --allow-existing .venv");
    if (env.install) await run(env.install, join(layout.repo, env.workdir));
    else if (lock) {
      const file = join(layout.tmp, "requirements.lock");
      await writePlain(file, lock.content);
      await run(`uv pip install -r ${file}`);
      if (hasProject(cwd)) await run("uv pip install --no-deps -e .");
    } else await run(pipCommand(cwd, tools));
    const frozen = await run("uv pip freeze --exclude-editable");
    // A project installed from its own folder prints as a file path, which means nothing on another machine.
    const lines = frozen.stdout.toString("utf8").split("\n").filter((line) => line && !line.includes("file://"));
    return { name: "requirements.lock", content: `${lines.join("\n")}\n` };
  }

  if (env.install) {
    await run(env.install, join(layout.repo, env.workdir));
    return null;
  }
  if (!env.lockfile) {
    const file = join(cwd, "package-lock.json");
    if (lock) {
      await writePlain(file, lock.content);
      await run("npm ci --ignore-scripts --no-audit --no-fund");
    } else {
      await run(`npm install --ignore-scripts --no-audit --no-fund --package-lock=true --before=${tools.commitDate}`);
    }
    const content = await readPlain(file);
    if (content === null) throw new Rejected("install_failed", "npm did not write a lockfile.");
    await buildNativePackages(tools, layout, cwd);
    return { name: "package-lock.json", content };
  }
  switch (env.package_manager) {
    case "npm":
      await run("npm ci --ignore-scripts --no-audit --no-fund");
      break;
    case "pnpm":
      await run("pnpm install --frozen-lockfile --ignore-scripts");
      break;
    default:
      if (tools.packageManagerSpec?.startsWith("yarn@")) await run("yarn install --frozen-lockfile --ignore-scripts --non-interactive");
      else await run("YARN_ENABLE_SCRIPTS=0 yarn install --immutable");
  }
  await buildNativePackages(tools, layout, cwd);
  return null;
}

/** pnpm 12 locks its store from a fixed folder in /tmp, whatever TMPDIR says. */
function pnpmLocks(tools: Toolchain): string[] {
  return tools.environment.package_manager === "pnpm" && process.getuid ? [`/private/tmp/pnpm-store-operation-locks-${process.getuid()}`] : [];
}

/** Packages install without running their scripts. This runs those scripts afterwards, with no network. */
async function buildNativePackages(tools: Toolchain, layout: Layout, cwd: string): Promise<void> {
  if (!existsSync(join(cwd, "node_modules"))) return;
  // pnpm notes each project in its store before it runs a script. Only that list may change, not the packages.
  const store = join(layout.cache, "pnpm");
  const projects = tools.environment.package_manager === "pnpm" && existsSync(store) ? readdirSync(store).map((version) => join(store, version, "projects")) : [];
  const result = await runSandboxed(tools.environment.package_manager === "pnpm" ? "pnpm rebuild" : "npm rebuild --no-audit --no-fund", {
    cwd,
    network: false,
    writable: [layout.repo, layout.home, layout.tmp, ...projects],
    locks: pnpmLocks(tools),
    readable: [...tools.readable, layout.cache],
    env: { ...commandEnv(tools, layout), ...offlineEnv(tools, layout), npm_config_side_effects_cache: "false", PNPM_CONFIG_SIDE_EFFECTS_CACHE: "false" },
    timeoutMs: 300_000,
  });
  const note = "Some packages could not run their install scripts without a network.";
  if (result.code !== 0 && !tools.warnings.includes(note)) tools.warnings.push(note);
}

function hasProject(dir: string): boolean {
  return existsSync(join(dir, "pyproject.toml")) || existsSync(join(dir, "setup.py"));
}

function pipCommand(dir: string, tools: Toolchain): string {
  const parts = [`uv pip install --exclude-newer ${tools.commitDate}`];
  for (const file of REQUIREMENT_FILES) if (existsSync(join(dir, file))) parts.push(`-r ${file}`);
  if (hasProject(dir)) parts.push(`-e '.${tools.pip.extras}'`);
  if (tools.pip.needs) parts.push(tools.pip.needs);
  return parts.join(" ");
}

/** Decides what a repo with no uv.lock needs beyond its own dependencies. */
export async function planPip(repo: Repo, tree: string, tools: Toolchain, runner: string | null): Promise<void> {
  if (tools.environment.package_manager !== "pip") return;
  const project = await readProject(repo, tree, at(tools.installDir, "pyproject.toml"));
  if (project.extras.length > 0) tools.pip.extras = `[${project.extras.join(",")}]`;
  const needs = project.groups.map((name) => `--group ${name}`);
  if (runner === "pytest") needs.push("pytest");
  tools.pip.needs = needs.join(" ");
}

/** Two sides whose manifests match can share one install. */
export async function dependencyKey(repo: Repo, tree: string, tools: Toolchain): Promise<string> {
  const names = /(?:^|\/)(?:package\.json|package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|yarn\.lock|\.npmrc|\.yarnrc(?:\.yml)?|\.pnpmfile\.cjs|pyproject\.toml|setup\.(?:py|cfg)|uv\.lock|[^/]*requirements[^/]*\.txt)$|(?:^|\/)(?:patches|\.yarn)\//;
  const hash = createHash("sha256").update(JSON.stringify([tools.environment.install]));
  for (const [path, { mode, blob }] of await repo.entries(tree)) if (names.test(path)) hash.update(`${mode} ${blob} ${path}\n`);
  return hash.digest("hex").slice(0, 16);
}

/** Reads a file that a sandboxed command wrote. It never follows a link, which could point at a private file. */
export async function readPlain(path: string): Promise<string | null> {
  try {
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const info = await handle.stat();
      return info.isFile() && info.size < 200_000_000 ? await handle.readFile("utf8") : null;
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}

async function writePlain(path: string, content: string): Promise<void> {
  const handle = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW, 0o644);
  try {
    await handle.writeFile(content);
  } finally {
    await handle.close();
  }
}

export async function engineVersion(): Promise<string> {
  const manifest = await readFile(new URL("../package.json", import.meta.url), "utf8");
  return (JSON.parse(manifest) as { version: string }).version;
}
