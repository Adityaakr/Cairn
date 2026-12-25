import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { exec, type ExecResult } from "./exec.js";
import { EngineError } from "./errors.js";

export type SandboxMethod = "sandbox-exec" | "bubblewrap";

export interface SandboxOptions {
  /** Folders the command may change. */
  writable: string[];
  /** Folders outside the workspace that a tool keeps its locks in. Files only: a socket in one stays out of reach. macOS only, since Linux runs get a /tmp of their own. */
  locks?: string[];
  /** Folders under a home folder that the command may read, such as the runtime. */
  readable: string[];
  /** Only installs get a network. A check never does. */
  network: boolean;
  cwd: string;
  env: Record<string, string>;
  timeoutMs: number;
}

export function sandboxMethod(): SandboxMethod {
  if (process.platform === "darwin" && existsSync("/usr/bin/sandbox-exec")) return "sandbox-exec";
  if (process.platform === "linux" && ["/usr/bin/bwrap", "/usr/local/bin/bwrap"].some((path) => existsSync(path))) return "bubblewrap";
  throw new EngineError("No sandbox found. The engine needs sandbox-exec on macOS or bubblewrap (bwrap) on Linux, and will not run a check without one.");
}

const quote = (path: string) => `"${path.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
const subpaths = (paths: string[]) => paths.map((path) => `(subpath ${quote(path)})`).join(" ");

/** The system services a runtime needs. Everything else, such as opening an app or reading the keychain, is refused. */
const MACH_SERVICES = [
  "com.apple.system.opendirectoryd.libinfo",
  "com.apple.system.opendirectoryd.membership",
  "com.apple.system.notification_center",
  "com.apple.system.logger",
  "com.apple.logd",
  "com.apple.diagnosticd",
  "com.apple.FSEvents",
  "com.apple.SystemConfiguration.configd",
  "com.apple.trustd",
  "com.apple.trustd.agent",
];

export function seatbeltProfile(options: Pick<SandboxOptions, "writable" | "readable" | "network" | "locks">): string {
  const lines = [
    "(version 1)",
    "(allow default)",
    "(deny network*)",
    // Tests may talk to a server they start themselves. `local ip` must stay off outbound: it would match every socket.
    '(allow network-bind (local ip "*:*"))',
    '(allow network-inbound (local ip "localhost:*"))',
    '(allow network-outbound (remote ip "localhost:*"))',
    ...options.writable.map((path) => `(allow network-bind network-inbound (local unix-socket (subpath ${quote(path)})))`),
    ...options.writable.map((path) => `(allow network-outbound (remote unix-socket (subpath ${quote(path)})))`),
    "(deny file-write*)",
    `(allow file-write* ${subpaths(options.writable)} (literal "/dev/null") (literal "/dev/zero") (literal "/dev/tty") (literal "/dev/dtracehelper") (regex #"^/dev/(fd/|ttys|ptmx)"))`,
    '(deny file-read* (subpath "/Users") (subpath "/Volumes") (subpath "/private/tmp") (subpath "/private/var/folders") (subpath "/private/var/root"))',
    "(allow file-read-metadata)",
    // The names in /tmp, but not what the files hold. Tests ask whether it is there.
    '(allow file-read* (literal "/private/tmp"))',
    `(allow file-read* ${subpaths([...options.readable, ...options.writable])})`,
    ...(options.locks ?? []).map((path) => `(allow file-read* file-write* (subpath ${quote(path)}))`),
    "(deny mach-lookup)",
    `(allow mach-lookup ${MACH_SERVICES.map((name) => `(global-name ${quote(name)})`).join(" ")})`,
    "(deny appleevent-send)",
    "(deny signal)",
    "(allow signal (target same-sandbox))",
  ];
  if (options.network) {
    lines.push("(allow network-outbound)", '(allow mach-lookup (global-name "com.apple.dnssd.service"))');
  }
  return lines.join("\n");
}

export function bubblewrapArgs(options: Pick<SandboxOptions, "writable" | "readable" | "network" | "cwd">): string[] {
  const args = ["--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--tmpfs", "/tmp", "--tmpfs", "/home", "--tmpfs", "/root"];
  if (!homedir().startsWith("/home/") && homedir() !== "/root") args.push("--tmpfs", homedir());
  for (const path of options.readable) args.push("--ro-bind-try", path, path);
  for (const path of options.writable) args.push("--bind", path, path);
  args.push("--unshare-pid", "--unshare-ipc", "--die-with-parent", "--new-session");
  if (!options.network) args.push("--unshare-net");
  return [...args, "--chdir", options.cwd];
}

/** Runs a shell command from a repo nobody has checked: no network, no home folder, and only the given folders to write to. */
export async function runSandboxed(command: string, options: SandboxOptions): Promise<ExecResult> {
  const shell = ["/bin/sh", "-c", command];
  const base = { cwd: options.cwd, env: options.env, timeoutMs: options.timeoutMs };
  if (sandboxMethod() === "sandbox-exec") return exec("/usr/bin/sandbox-exec", ["-p", seatbeltProfile(options), ...shell], base);
  return exec("bwrap", [...bubblewrapArgs(options), ...shell], base);
}
