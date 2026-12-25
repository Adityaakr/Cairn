import { lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { isSafeRelativePath, type CaptureState, type Change } from "@cairn/format";
import { exec, type ExecOptions, type ExecResult } from "./exec.js";
import { EngineError, Rejected } from "./errors.js";

/** Git with nobody's settings, credentials, hooks or prompts. A clone that works like this is a clone of a public repo. */
const GIT_ENV = {
  PATH: process.env.PATH ?? "/usr/bin:/bin",
  HOME: "/var/empty",
  LANG: "en_US.UTF-8",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_TERMINAL_PROMPT: "0",
  GIT_LFS_SKIP_SMUDGE: "1",
  GIT_AUTHOR_NAME: "cairn",
  GIT_AUTHOR_EMAIL: "cairn@localhost",
  GIT_COMMITTER_NAME: "cairn",
  GIT_COMMITTER_EMAIL: "cairn@localhost",
};
const GIT_FLAGS = ["-c", "core.hooksPath=/dev/null", "-c", "core.autocrlf=false", "-c", "core.fsmonitor=false", "-c", "core.quotePath=true"];
const DIFF_FLAGS = ["--binary", "--full-index", "--no-renames", "--no-ext-diff", "--no-textconv", "--no-color", "--src-prefix=a/", "--dst-prefix=b/"];

export interface FileChange {
  path: string;
  status: "A" | "M" | "D" | "T";
}

/**
 * The states of one repo, as Git trees. Nothing here is checked out:
 * the engine reads and edits files as Git objects, so a hostile link in a repo has nothing to point at.
 */
export class Repo {
  private indexes = 0;

  private constructor(
    readonly gitDir: string,
    private readonly scratch: string,
    readonly commit: string,
    readonly commitDate: string,
  ) {}

  /** Fetches one commit of a public repo, or of `mirror` when a test keeps the repo on disk. */
  static async fetch(root: string, publicUrl: string, commit: string, mirror?: string): Promise<Repo> {
    const url = mirror ?? publicUrl;
    const protocol = URL.canParse(url) ? new URL(url).protocol : "";
    if (protocol !== "https:" && !(mirror && protocol === "file:")) throw new EngineError(`Not a public https repo: ${url}`);

    const gitDir = join(root, "state.git");
    const run = (args: string[], timeoutMs = 600_000) => exec("git", [...GIT_FLAGS, "--git-dir", gitDir, ...args], { env: GIT_ENV, timeoutMs });
    await must(await exec("git", [...GIT_FLAGS, "init", "-q", "--bare", gitDir], { env: GIT_ENV }), "git init");
    const allow = ["-c", "protocol.allow=never", "-c", `protocol.${protocol.slice(0, -1)}.allow=always`];
    const shallow = await run([...allow, "fetch", "-q", "--no-tags", "--depth", "1", url, commit]);
    if (shallow.code !== 0) {
      // Some hosts only serve the commits a branch points at.
      const full = await run([...allow, "fetch", "-q", "--no-tags", url, "+refs/heads/*:refs/remotes/origin/*"]);
      const found = full.code === 0 && (await run(["cat-file", "-e", `${commit}^{commit}`])).code === 0;
      if (!found) throw new Rejected("rebuild_failed", "The commit could not be fetched from a public repo.", tail(shallow.output));
    }
    const date = await run(["log", "-1", "--format=%cI", commit]);
    return new Repo(gitDir, root, commit, date.stdout.toString("utf8").trim());
  }

  async git(args: string[], options: ExecOptions & { index?: string; workTree?: string } = {}): Promise<Buffer> {
    const { index, workTree, env, ...rest } = options;
    const result = await exec("git", [...GIT_FLAGS, "--git-dir", this.gitDir, ...(workTree ? ["--work-tree", workTree] : []), ...args], {
      ...rest,
      env: { ...GIT_ENV, ...env, ...(index ? { GIT_INDEX_FILE: index } : {}) },
    });
    return must(result, `git ${args[0]}`);
  }

  private newIndex(): string {
    return join(this.scratch, `index-${++this.indexes}`);
  }

  async baseTree(): Promise<string> {
    return (await this.git(["rev-parse", `${this.commit}^{tree}`])).toString("utf8").trim();
  }

  /** Applies a patch to a tree and returns the new tree. */
  async applyPatch(tree: string, patch: Buffer | string, name = "patch"): Promise<string> {
    if (patch.toString("utf8").trim() === "") return tree;
    const index = this.newIndex();
    await this.git(["read-tree", tree], { index });
    const result = await exec("git", [...GIT_FLAGS, "--git-dir", this.gitDir, "apply", "--cached", "--binary", "--whitespace=nowarn", "-"], {
      env: { ...GIT_ENV, GIT_INDEX_FILE: index },
      input: typeof patch === "string" ? patch : Buffer.from(patch),
    });
    if (result.code !== 0) throw new Rejected("rebuild_failed", `The ${name} does not apply to the commit.`, tail(result.output));
    return (await this.git(["write-tree"], { index })).toString("utf8").trim();
  }

  /** Writes and removes whole files. A null value removes the file. */
  async writeFiles(tree: string, files: ReadonlyMap<string, { content: Buffer; executable: boolean } | null>): Promise<string> {
    if (files.size === 0) return tree;
    const index = this.newIndex();
    await this.git(["read-tree", tree], { index });
    const lines: string[] = [];
    for (const [path, file] of files) {
      if (!isSafeRelativePath(path) || /[\n\t]/.test(path)) throw new Rejected("rebuild_failed", `The path ${JSON.stringify(path)} leaves the repo.`);
      if (file === null) {
        lines.push(`0 ${"0".repeat(40)}\t${path}`);
        continue;
      }
      const blob = (await this.git(["hash-object", "-w", "--stdin"], { input: file.content })).toString("utf8").trim();
      lines.push(`${file.executable ? "100755" : "100644"} ${blob}\t${path}`);
    }
    await this.git(["update-index", "--add", "--index-info"], { index, input: `${lines.join("\n")}\n` });
    return (await this.git(["write-tree"], { index })).toString("utf8").trim();
  }

  /** Copies paths from one tree onto another, including their removal. */
  async copyPaths(from: string, onto: string, paths: string[]): Promise<string> {
    const entries = await this.entries(from);
    const index = this.newIndex();
    if (paths.length === 0) return onto;
    await this.git(["read-tree", onto], { index });
    const lines = paths.map((path) => {
      const entry = entries.get(path);
      return entry ? `${entry.mode} ${entry.blob}\t${path}` : `0 ${"0".repeat(40)}\t${path}`;
    });
    await this.git(["update-index", "--add", "--index-info"], { index, input: `${lines.join("\n")}\n` });
    return (await this.git(["write-tree"], { index })).toString("utf8").trim();
  }

  /** Reads a state from a capture folder. */
  async readState(tree: string, folder: string, state: CaptureState | null, name: string): Promise<string> {
    if (!state) return tree;
    const root = await realpath(folder);
    const inside = async (path: string) => {
      const full = await realpath(join(root, path)).catch(() => null);
      if (!full || relative(root, full).startsWith("..")) throw new EngineError(`${path}: not found in the capture folder`);
      return full;
    };
    if ("patch" in state) return this.applyPatch(tree, await readFile(await inside(state.patch)), `${name} patch`);

    const base = await inside(state.files);
    const files = new Map<string, { content: Buffer; executable: boolean } | null>(state.deleted.map((path) => [path, null]));
    for (const entry of await readdir(base, { recursive: true, withFileTypes: true })) {
      const full = join(entry.parentPath, entry.name);
      const path = relative(base, full);
      if (entry.isSymbolicLink()) throw new Rejected("rebuild_failed", `The ${name} files hold a link: ${path}`);
      if (!entry.isFile() || path.split("/").includes(".git")) continue;
      files.set(path, { content: await readFile(full), executable: ((await lstat(full)).mode & 0o100) !== 0 });
    }
    return this.writeFiles(tree, files);
  }

  async entries(tree: string): Promise<Map<string, { mode: string; blob: string }>> {
    const out = (await this.git(["ls-tree", "-r", "-z", tree])).toString("utf8");
    const entries = new Map<string, { mode: string; blob: string }>();
    for (const line of out.split("\0")) {
      const match = /^(\d+) (?:blob|commit) ([0-9a-f]+)\t([\s\S]+)$/.exec(line);
      if (match) entries.set(match[3]!, { mode: match[1]!, blob: match[2]! });
    }
    return entries;
  }

  async read(tree: string, path: string): Promise<string | null> {
    const content = await this.readBytes(tree, path);
    return content === null ? null : content.toString("utf8");
  }

  async readBytes(tree: string, path: string): Promise<Buffer | null> {
    const result = await exec("git", [...GIT_FLAGS, "--git-dir", this.gitDir, "cat-file", "blob", `${tree}:${path}`], { env: GIT_ENV });
    return result.code === 0 ? result.stdout : null;
  }

  async changes(from: string, to: string): Promise<FileChange[]> {
    const out = (await this.git(["diff-tree", "-r", "-z", "--no-renames", "--name-status", from, to])).toString("utf8").split("\0");
    const changes: FileChange[] = [];
    for (let i = 0; i + 1 < out.length; i += 2) changes.push({ status: out[i] as FileChange["status"], path: out[i + 1]! });
    return changes;
  }

  async diff(from: string, to: string): Promise<string> {
    return (await this.git(["diff-tree", "-r", "-p", ...DIFF_FLAGS, from, to])).toString("utf8");
  }

  async stat(from: string, to: string): Promise<Change> {
    const out = (await this.git(["diff-tree", "-r", "-z", "--no-renames", "--numstat", from, to])).toString("utf8");
    const change: Change = { files: 0, additions: 0, deletions: 0, paths: [] };
    for (const line of out.split("\0")) {
      const match = /^(\d+|-)\t(\d+|-)\t([\s\S]+)$/.exec(line);
      if (!match) continue;
      change.files++;
      change.additions += Number(match[1]) || 0;
      change.deletions += Number(match[2]) || 0;
      change.paths.push(match[3]!);
    }
    return change;
  }

  /**
   * Makes a folder hold a tree. Files that Git does not track, such as installed packages, stay.
   * The folder gets its own .git with only the public commit in it, because some tools need one.
   */
  async checkout(tree: string, folder: string, index: string): Promise<void> {
    await mkdir(folder, { recursive: true });
    await this.git(["read-tree", "--reset", "-u", tree], { index, workTree: folder, cwd: folder });
    // Restores tracked files that an install or a build edited.
    await this.git(["checkout-index", "-a", "-f"], { index, workTree: folder, cwd: folder });
  }

  /** A .git folder that knows the commit and nothing about the fix. */
  async publicGitDir(target: string): Promise<void> {
    await exec("git", [...GIT_FLAGS, "init", "-q", "--bare", target], { env: GIT_ENV });
    const run = (args: string[]) => exec("git", [...GIT_FLAGS, "--git-dir", target, ...args], { env: GIT_ENV });
    await must(await run(["fetch", "-q", "--no-tags", "--depth", "1", `file://${this.gitDir}`, this.commit]), "git fetch");
    await run(["config", "core.bare", "false"]);
    await writeFile(join(target, "HEAD"), `${this.commit}\n`);
    await rm(join(target, "FETCH_HEAD"), { force: true });
    await must(await run(["read-tree", this.commit]), "git read-tree");
  }
}

function must(result: ExecResult, what: string): Buffer {
  if (result.code !== 0) throw new EngineError(`${what} failed: ${tail(result.output).join(" ")}`);
  return result.stdout;
}

export function tail(text: string, lines = 20): string[] {
  return text.trim().split("\n").slice(-lines);
}
