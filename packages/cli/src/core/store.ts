import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { CheckKind, ResultSource } from './checks.js';

export type Harness = 'claude-code' | 'opencode' | 'cli';

/** What it took to get from the failing run to the passing one. Null means not measured. */
export interface Difficulty {
  tool_calls: number | null;
  minutes: number;
  /** Times the person wrote to the agent in between. */
  nudges: number | null;
  /** Only set when the harness reports a cost itself. Cairn never guesses a price. */
  dollars: number | null;
  tokens: number | null;
}

export interface Moment {
  at: string;
  /** Commit the working tree was based on. */
  head: string;
  /** Git tree holding the full working tree at that moment. */
  tree: string;
  exit: number;
  source: ResultSource;
}

export interface Red extends Moment {
  command: string;
  kind: CheckKind;
  /** Directory the check ran in, relative to the repo root. */
  dir: string;
  harness: Harness;
  session: string;
  /** Where the harness's own counters stood, so the green side can subtract. */
  mark?: unknown;
  /** Times this check has failed since it last passed. */
  failures: number;
}

export interface FileChange {
  path: string;
  /** Null for binary files. */
  added: number | null;
  removed: number | null;
}

export interface Capture {
  version: 1;
  id: string;
  created_at: string;
  root: string;
  repo_url: string | null;
  check: { command: string; kind: CheckKind; dir: string };
  red: Moment;
  green: Moment;
  harness: Harness;
  session: string;
  failures: number;
  difficulty: Difficulty;
  files: FileChange[];
  /** Files left out of the snapshots because they were large or looked private. */
  skipped: string[];
  shared: { id: string; url: string | null; at: string } | null;
}

export interface WorktreeState {
  root: string;
  reds: Record<string, Red>;
  /** Checks already offered, as `session:check`, so nobody is asked twice. */
  offered: string[];
}

export interface Config {
  registry?: string;
  handle?: string;
  /** When true the hooks stay installed and do nothing. */
  paused?: boolean;
}

const RED_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_REDS = 50;

export function hash(...parts: string[]): string {
  return createHash('sha256').update(parts.join('\0')).digest('hex');
}

function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return null;
  }
}

/** Everything Cairn keeps on this machine, under ~/.cairn and readable only by its owner. */
export class Store {
  readonly home: string;

  constructor(home = process.env.CAIRN_HOME || join(homedir(), '.cairn')) {
    this.home = home;
  }

  private dir(...parts: string[]): string {
    const path = join(this.home, ...parts);
    mkdirSync(path, { recursive: true, mode: 0o700 });
    return path;
  }

  private write(path: string, data: string | Buffer): void {
    const temp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    writeFileSync(temp, data, { mode: 0o600 });
    renameSync(temp, path);
  }

  key(root: string): string {
    let real = root;
    try {
      real = realpathSync(root);
    } catch {
      // The repo may be gone. The path as recorded still names its state.
    }
    return hash(real).slice(0, 16);
  }

  /** Git objects for snapshots live here, so the user's own repo gains nothing. */
  objects(root: string): string {
    return this.dir('objects', this.key(root));
  }

  scratch(): string {
    return this.dir('tmp');
  }

  config(): Config {
    return readJson<Config>(join(this.home, 'config.json')) ?? {};
  }

  saveConfig(patch: Config): Config {
    this.dir();
    const next = { ...this.config(), ...patch };
    this.write(join(this.home, 'config.json'), `${JSON.stringify(next, null, 2)}\n`);
    return next;
  }

  state(root: string): WorktreeState {
    const state = readJson<WorktreeState>(join(this.home, 'state', `${this.key(root)}.json`));
    return state ?? { root, reds: {}, offered: [] };
  }

  /** Reads, changes and writes one worktree's state under a lock. Hooks can run side by side. */
  update<T>(root: string, change: (state: WorktreeState) => T): T {
    const dir = this.dir('state');
    const path = join(dir, `${this.key(root)}.json`);
    const release = this.lock(`${path}.lock`);
    try {
      const state = this.state(root);
      const result = change(state);
      const cutoff = Date.now() - RED_TTL_MS;
      state.reds = Object.fromEntries(
        Object.entries(state.reds)
          .filter(([, red]) => Date.parse(red.at) > cutoff)
          .sort(([, a], [, b]) => Date.parse(b.at) - Date.parse(a.at))
          .slice(0, MAX_REDS),
      );
      state.offered = state.offered.slice(-200);
      this.write(path, `${JSON.stringify(state, null, 2)}\n`);
      return result;
    } finally {
      release();
    }
  }

  private lock(path: string): () => void {
    const deadline = Date.now() + 5_000;
    for (;;) {
      try {
        mkdirSync(path, { mode: 0o700 });
        return () => rmSync(path, { recursive: true, force: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        let age = 0;
        try {
          age = Date.now() - statSync(path).mtimeMs;
        } catch {
          continue;
        }
        // The holder does one small read and write, so an old lock is a dead one.
        if (age > 10_000) rmSync(path, { recursive: true, force: true });
        else if (Date.now() > deadline) throw new Error('state is locked by another process');
        else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
      }
    }
  }

  saveCapture(capture: Capture, patches?: { red: Buffer; green: Buffer; change: Buffer }): void {
    const dir = this.dir('captures', capture.id);
    if (patches) {
      this.write(join(dir, 'red.patch'), patches.red);
      this.write(join(dir, 'green.patch'), patches.green);
      this.write(join(dir, 'change.patch'), patches.change);
    }
    this.write(join(dir, 'capture.json'), `${JSON.stringify(capture, null, 2)}\n`);
  }

  capture(id: string): Capture | null {
    return /^[a-z0-9]+$/.test(id) ? readJson<Capture>(join(this.home, 'captures', id, 'capture.json')) : null;
  }

  patch(id: string, side: 'red' | 'green' | 'change'): Buffer {
    return readFileSync(join(this.home, 'captures', id, `${side}.patch`));
  }

  /** Newest first. */
  captures(): Capture[] {
    const dir = join(this.home, 'captures');
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .map((id) => this.capture(id))
      .filter((c): c is Capture => c !== null)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }

  /** Records that something went wrong in a hook, without what the command said. */
  logError(where: string, error: unknown): void {
    try {
      const path = join(this.dir(), 'errors.log');
      if (existsSync(path) && statSync(path).size > 256 * 1024) rmSync(path);
      const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
      appendFileSync(path, `${new Date().toISOString()} ${where}: ${message}\n`, { mode: 0o600 });
    } catch {
      // Logging must never be the thing that breaks a hook.
    }
  }
}
