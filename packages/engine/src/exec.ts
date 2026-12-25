import { spawn } from "node:child_process";

export interface ExecOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  input?: string | Buffer;
}

export interface ExecResult {
  code: number;
  timedOut: boolean;
  durationMs: number;
  stdout: Buffer;
  /** stdout and stderr in the order they arrived, with the middle dropped if it is very long. */
  output: string;
}

const HEAD_BYTES = 1_000_000;
const TAIL_BYTES = 4_000_000;

/** Keeps the start and the end of a stream, so a runaway check cannot fill memory. */
class Capped {
  private head: Buffer[] = [];
  private headSize = 0;
  private tail: Buffer[] = [];
  private tailSize = 0;
  private dropped = false;

  push(chunk: Buffer): void {
    if (this.headSize < HEAD_BYTES) {
      const room = HEAD_BYTES - this.headSize;
      this.head.push(chunk.subarray(0, room));
      this.headSize += Math.min(room, chunk.length);
      chunk = chunk.subarray(room);
    }
    if (chunk.length === 0) return;
    this.tail.push(chunk);
    this.tailSize += chunk.length;
    while (this.tailSize - (this.tail[0]?.length ?? 0) > TAIL_BYTES) {
      this.tailSize -= this.tail.shift()!.length;
      this.dropped = true;
    }
  }

  toString(): string {
    const gap = this.dropped ? "\n[output cut]\n" : "";
    return Buffer.concat(this.head).toString("utf8") + gap + Buffer.concat(this.tail).toString("utf8");
  }
}

/** Runs a program without a shell. It never throws on a non-zero exit. */
export function exec(program: string, args: string[], options: ExecOptions = {}): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    // Its own process group, so a timeout also stops whatever it started.
    const child = spawn(program, args, { cwd: options.cwd, env: options.env, detached: true, stdio: ["pipe", "pipe", "pipe"] });
    const stdout: Buffer[] = [];
    const output = new Capped();
    let timedOut = false;

    const killGroup = () => {
      try {
        process.kill(-child.pid!, "SIGKILL");
      } catch {
        // The group is already gone.
      }
    };
    const timer = options.timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          killGroup();
        }, options.timeoutMs)
      : undefined;

    child.stdout.on("data", (chunk: Buffer) => {
      stdout.push(chunk);
      output.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => output.push(chunk));
    child.stdin.on("error", () => {});
    child.stdin.end(options.input);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    // A leftover background process would hold the pipes open, so stop the group once the command itself ends.
    child.on("exit", killGroup);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        code: code ?? 137,
        timedOut,
        durationMs: Math.round(performance.now() - started),
        stdout: Buffer.concat(stdout),
        output: output.toString(),
      });
    });
  });
}
