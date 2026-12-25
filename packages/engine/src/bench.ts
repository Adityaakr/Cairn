import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, realpath, rename, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, posix } from "node:path";
import type { Capture } from "@cairn/format";
import { planCheck, type CheckPlan } from "./command.js";
import { EngineError, Rejected } from "./errors.js";
import { exec, type ExecResult } from "./exec.js";
import { readOutput, readReport, stripAnsi, type TestReport } from "./report.js";
import { Repo, tail } from "./repo.js";
import { runSandboxed } from "./sandbox.js";
import {
  commandEnv,
  defaultCacheDir,
  dependencyKey,
  detectToolchain,
  installDependencies,
  offlineEnv,
  planPip,
  prepareTools,
  readPlain,
  type GeneratedLock,
  type Layout,
  type Toolchain,
} from "./toolchain.js";

export interface BenchOptions {
  /** Fetches from here and not from the record's URL. For tests, which keep their repos on disk. */
  fetchFrom?: string;
  /** Keeps the working folder, to look into a result. */
  keep?: boolean;
  cacheDir?: string;
  log?: (line: string) => void;
}

export interface CheckRun {
  exitCode: number;
  timedOut: boolean;
  durationMs: number;
  /** False when a setup command failed before the check could start. */
  ready: boolean;
  report: TestReport | null;
  output: string;
}

/** One place to build any state of one repo and run a check in it. */
export class Bench {
  private readonly images = new Map<string, { folder: string; index: string; lock: GeneratedLock | null }>();
  private instrument = true;

  private constructor(
    readonly layout: Layout,
    readonly repo: Repo,
    readonly tools: Toolchain,
    readonly check: { command: string; timeoutSec: number },
    private readonly options: BenchOptions,
  ) {}

  static async layout(options: BenchOptions = {}): Promise<Layout> {
    const root = await realpath(await mkdtemp(join(tmpdir(), "cairn-")));
    const cache = options.cacheDir ?? defaultCacheDir();
    await mkdir(cache, { recursive: true });
    const layout: Layout = {
      root,
      repo: join(root, "w", "repo"),
      home: join(root, "w", "home"),
      tmp: join(root, "w", "tmp"),
      out: join(root, "w", "out"),
      tools: join(root, "tools"),
      cache: await realpath(cache),
    };
    for (const dir of [layout.repo, layout.home, layout.tmp, layout.out, layout.tools]) await mkdir(dir, { recursive: true });
    return layout;
  }

  static async open(
    layout: Layout,
    repo: Repo,
    tree: string,
    wanted: Capture["environment"],
    check: { command: string; timeoutSec: number },
    options: BenchOptions = {},
  ): Promise<Bench> {
    const tools = await detectToolchain(repo, tree, wanted, layout);
    const bench = new Bench(layout, repo, tools, check, options);
    await planPip(repo, tree, tools, (await bench.plan(tree)).runner);
    bench.log(`${tools.runtime}, ${tools.packageManagerSpec ?? tools.environment.package_manager}`);
    await prepareTools(tools, layout);
    await repo.publicGitDir(join(layout.root, "public.git"));
    return bench;
  }

  private log(line: string): void {
    this.options.log?.(line);
  }

  /** The package.json that the check's scripts come from. */
  private async manifestPath(tree: string): Promise<string | null> {
    const entries = await this.repo.entries(tree);
    for (let dir = this.tools.environment.workdir; ; dir = posix.dirname(dir)) {
      const path = dir === "." ? "package.json" : `${dir}/package.json`;
      if (entries.has(path)) return path;
      if (dir === ".") return null;
    }
  }

  async scripts(tree: string): Promise<{ path: string; json: Record<string, any>; text: string } | null> {
    const path = await this.manifestPath(tree);
    const text = path && (await this.repo.read(tree, path));
    if (!path || !text) return null;
    try {
      return { path, text, json: JSON.parse(text) };
    } catch {
      return null;
    }
  }

  async plan(tree: string, command = this.check.command): Promise<CheckPlan> {
    const scripts = (await this.scripts(tree))?.json.scripts ?? {};
    return planCheck(command, scripts, join(this.layout.out, "report"));
  }

  /** Offers a lockfile saved with a record, so a rerun installs the same versions. */
  private savedLocks = new Map<string, GeneratedLock>();
  async useLock(tree: string, lock: GeneratedLock | null): Promise<void> {
    if (lock) this.savedLocks.set(await dependencyKey(this.repo, tree, this.tools), lock);
  }

  /** The versions installed for a tree, when its repo has no lockfile of its own. */
  async generatedLock(tree: string): Promise<GeneratedLock | null> {
    return this.images.get(await dependencyKey(this.repo, tree, this.tools))?.lock ?? null;
  }

  /** Puts a tree in place with its dependencies installed. Every call starts from a fresh copy. */
  async place(tree: string): Promise<void> {
    const key = await dependencyKey(this.repo, tree, this.tools);
    let image = this.images.get(key);
    await this.clear();
    if (!image) {
      this.log("installing dependencies");
      await mkdir(this.layout.repo, { recursive: true });
      await cp(join(this.layout.root, "public.git"), join(this.layout.repo, ".git"), { recursive: true });
      const index = join(this.layout.root, `image-${key}.index`);
      await this.repo.checkout(tree, this.layout.repo, index);
      const lock = await installDependencies(this.tools, this.layout, this.savedLocks.get(key) ?? null);
      image = { folder: join(this.layout.root, `image-${key}`), index, lock };
      await rename(this.layout.repo, image.folder);
      this.images.set(key, image);
      await this.clear();
    }
    await copyTree(image.folder, this.layout.repo);
    const index = join(this.layout.root, "work.index");
    await cp(image.index, index);
    await this.repo.checkout(tree, this.layout.repo, index);
  }

  private async clear(): Promise<void> {
    for (const dir of [this.layout.repo, this.layout.home, this.layout.tmp, this.layout.out]) await rm(dir, { recursive: true, force: true });
    for (const dir of [this.layout.home, this.layout.tmp, this.layout.out]) await mkdir(dir, { recursive: true });
  }

  /** Runs the check once on a tree: a fresh copy, no network. */
  async run(tree: string, command?: string): Promise<CheckRun> {
    const plan = await this.plan(tree, command);
    const useReport = this.instrument && (plan.instrumented !== plan.command || Object.keys(plan.env).length > 0);
    const { result, ready } = await this.execute(tree, useReport ? plan.instrumented : plan.command, useReport ? plan.env : {});
    const text = useReport && plan.runner ? await readPlain(join(this.layout.out, "report")) : null;
    const report = text === null ? null : readReport(plan.runner!, text, this.layout.repo);
    if (useReport && !report && ready && result.code !== 0 && !result.timedOut) {
      // The runner may have refused the extra flags, so see what the command does as it was captured.
      const plain = await this.execute(tree, plan.command, {});
      if (plain.result.code === 0) this.instrument = false;
      return this.finish(plain.result, plain.ready, null);
    }
    return this.finish(result, ready, report);
  }

  private finish(result: ExecResult, ready: boolean, report: TestReport | null): CheckRun {
    return {
      exitCode: result.code,
      timedOut: result.timedOut,
      durationMs: result.durationMs,
      ready,
      report: report ?? (ready ? readOutput(result.output) : null),
      output: this.clean(result.output),
    };
  }

  private async execute(tree: string, command: string, env: Record<string, string>): Promise<{ result: ExecResult; ready: boolean }> {
    await this.place(tree);
    const { layout, tools } = this;
    const cwd = join(layout.repo, tools.environment.workdir);
    if (!existsSync(cwd)) throw new Rejected("rebuild_failed", `The folder ${tools.environment.workdir} is not in the repo.`);
    const marker = join(layout.out, "ready");
    // Each command sits on its own line, so a trailing comment cannot swallow what follows.
    const steps = [...tools.environment.setup.map((step) => `{ ${step}\n}`), `: > ${marker}`, `{ ${command}\n}`];
    const result = await runSandboxed(steps.join(" && "), {
      cwd,
      network: false,
      writable: [layout.repo, layout.home, layout.tmp, layout.out],
      readable: tools.readable,
      env: { ...commandEnv(tools, layout), ...offlineEnv(tools, layout), ...env },
      timeoutMs: this.check.timeoutSec * 1000,
    });
    return { result, ready: existsSync(marker) };
  }

  /** Removes this machine from a log: its paths, its home folder and terminal colours. */
  clean(text: string): string {
    const { layout } = this;
    const names: Array<[string, string]> = [
      [layout.repo, "/app"],
      [layout.home, "~"],
      [layout.tmp, "/tmp"],
      [layout.out, "/out"],
      [layout.tools, "/tools"],
      [layout.cache, "/cache"],
      [layout.root, "/cairn"],
      [homedir(), "~"],
    ];
    let out = stripAnsi(text);
    for (const [path, name] of names) {
      out = out.replaceAll(path, name);
      if (path.startsWith("/private/")) out = out.replaceAll(path.slice("/private".length), name);
    }
    return scrubPaths(out);
  }

  /** Builds a tree and moves it to a folder of the caller's choice, which must not exist yet. */
  async exportTo(tree: string, target: string): Promise<void> {
    if (existsSync(target)) throw new EngineError(`${target} already exists`);
    await this.place(tree);
    await copyTree(this.layout.repo, target);
  }

  async close(): Promise<void> {
    await Bench.discard(this.layout, this.options);
  }

  static async discard(layout: Layout, options: BenchOptions): Promise<void> {
    if (options.keep) options.log?.(`kept ${layout.root}`);
    else await rm(layout.root, { recursive: true, force: true });
  }
}

/** Hides folders that name this machine or its user, wherever they are printed. */
export function scrubPaths(text: string): string {
  return text
    .replace(/(?:\/private)?\/var\/folders\/[^/\s:'"]+\/[^/\s:'"]+(?:\/[TC0X](?![^/\s:'"]))?/g, "/tmp")
    .replace(/\/(?:Users|home)\/[^/\s:'"]+/g, "~");
}

/** Copies a folder. On APFS and similar disks this shares the blocks, so even a large node_modules is quick. */
export async function copyTree(from: string, to: string): Promise<void> {
  const flags = process.platform === "darwin" ? ["-cRp"] : ["-a", "--reflink=auto"];
  const result = await exec("/bin/cp", [...flags, from, to]);
  if (result.code !== 0) throw new EngineError(`Copy failed: ${tail(result.output, 3).join(" ")}`);
}
