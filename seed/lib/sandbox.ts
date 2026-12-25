// Runs untrusted repo code with a macOS sandbox: no writes outside the job, no reads
// of the home folder, and no network unless the step is an install.
import { spawn } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export interface RunResult { exitCode: number; ms: number; output: string; timedOut: boolean }

export interface RunOptions {
  cwd: string;
  /** Folder the command may write to. Holds the checkout, caches and temp files. */
  work: string;
  network: boolean;
  env?: Record<string, string>;
  timeoutMs?: number;
}

const quote = (path: string) => JSON.stringify(path);

function profile(work: string, network: boolean): string {
  const home = realpathSync(homedir());
  const nodeRoot = dirname(dirname(realpathSync(process.execPath)));
  const readable = [work, nodeRoot, join(home, ".bun/bin")].map((p) => `(subpath ${quote(p)})`).join(" ");
  return [
    "(version 1)",
    "(allow default)",
    network ? "" : "(deny network*)",
    `(deny file-read-data (subpath ${quote(home)}))`,
    `(allow file-read-data ${readable})`,
    "(deny file-write*)",
    `(allow file-write* (subpath ${quote(work)}) (subpath "/dev"))`,
  ].filter(Boolean).join("\n");
}

export function run(argv: string[], options: RunOptions): Promise<RunResult> {
  const work = realpathSync(options.work);
  const home = join(work, "home");
  const tmp = join(work, "tmp");
  mkdirSync(home, { recursive: true });
  mkdirSync(tmp, { recursive: true });
  // A clean environment, so no token in the caller's shell reaches repo code.
  const env = {
    PATH: `${dirname(process.execPath)}:/opt/homebrew/bin:/usr/bin:/bin`,
    HOME: home, TMPDIR: tmp, CI: "1", NO_COLOR: "1", LANG: "en_US.UTF-8", TZ: "UTC",
    COREPACK_ENABLE_STRICT: "0", npm_config_update_notifier: "false",
    UV_CACHE_DIR: join(home, "uv"), npm_config_store_dir: join(home, "pnpm-store"), npm_config_manage_package_manager_versions: "false", pnpm_config_pm_on_fail: "ignore", YARN_IGNORE_PATH: "1", YARN_ENABLE_GLOBAL_CACHE: "1", pnpm_config_store_dir: join(home, "pnpm-store"), PYTHONDONTWRITEBYTECODE: "1", PYTHONHASHSEED: "0",
    ...options.env,
  };
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const child = spawn("/usr/bin/sandbox-exec", ["-p", profile(work, options.network), ...argv], {
      cwd: options.cwd, env, detached: true, stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    let timedOut = false;
    const collect = (chunk: Buffer) => { output = (output + chunk.toString()).slice(-200_000); };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    const timer = setTimeout(() => {
      timedOut = true;
      try { process.kill(-child.pid!, "SIGKILL"); } catch { /* already gone */ }
    }, options.timeoutMs ?? 60_000);
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ exitCode: code ?? 137, ms: Math.round(performance.now() - started), output, timedOut });
    });
  });
}
