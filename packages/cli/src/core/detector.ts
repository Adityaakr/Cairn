import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { findCheckRuns } from './checks.js';
import { publicRemote, repoRoot } from './git.js';
import { changedFiles, diff, takeSnapshot } from './snapshot.js';
import { hash, type Capture, type Difficulty, type Harness, type Store } from './store.js';

export interface ShellEvent {
  harness: Harness;
  session: string;
  /** Directory the harness reports for the command. */
  cwd: string;
  command: string;
  /** Exit code of the whole line. */
  exit: number;
  /** What the command printed. Read on this machine and never stored. */
  output: string;
  at?: Date;
}

export interface Meter {
  /** Notes where the harness's counters stand when a check first fails. */
  mark(): unknown;
  /** Measures the work done since that mark. */
  since(mark: unknown, from: string): Promise<Omit<Difficulty, 'minutes'>> | Omit<Difficulty, 'minutes'>;
}

const UNMEASURED: Omit<Difficulty, 'minutes'> = { tool_calls: null, nudges: null, dollars: null, tokens: null };

function real(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/**
 * Some harnesses report the directory from before the command and some from
 * after it. When `cd web` has already happened, cwd ends in `web`.
 */
function checkDirectory(cwd: string, dir: string | null): string {
  if (!dir) return cwd;
  const target = dir.startsWith('~') ? join(homedir(), dir.slice(1)) : dir;
  const moved = isAbsolute(target) ? target : resolve(cwd, target);
  if (existsSync(moved)) return moved;
  return basename(resolve(cwd)) === basename(target) && existsSync(dirname(cwd)) ? cwd : moved;
}

export interface Transition {
  capture: Capture;
  /** False when this session was already offered the same check. */
  offer: boolean;
}

/**
 * Notes one shell command. When a check that was failing now passes, both
 * snapshots are kept as a capture and returned.
 */
export async function observe(store: Store, event: ShellEvent, meter?: Meter): Promise<Transition[]> {
  const runs = findCheckRuns(event.command, event.exit, event.output);
  if (runs.length === 0) return [];

  const at = event.at ?? new Date();
  const transitions: Transition[] = [];

  for (const run of runs) {
    const where = checkDirectory(event.cwd, run.dir);
    if (!existsSync(where)) continue;
    const root = repoRoot(where);
    if (!root) continue;
    const dir = relative(real(root), real(where)) || '.';
    const key = hash(dir, run.command).slice(0, 16);

    const known = store.state(root).reds[key];
    // A pass with no failure before it is the common case. Skip the snapshot.
    if (run.exit === 0 && !known) continue;
    // Keep the first failure of a streak: the fix is everything after it.
    if (run.exit !== 0 && known) {
      store.update(root, (state) => {
        const red = state.reds[key];
        if (red) red.failures++;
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
          failures: 1,
        };
      });
      continue;
    }

    // Taking the red out under the lock means only one hook can claim it.
    const red = store.update(root, (state) => {
      const found = state.reds[key];
      delete state.reds[key];
      return found;
    });
    // Nothing changed between the runs, so there is no fix to share.
    if (!red || red.tree === moment.tree) continue;

    const id = hash(key, red.tree, moment.tree).slice(0, 10);
    const measured = meter && red.session === event.session ? await meter.since(red.mark, red.at) : UNMEASURED;
    const capture: Capture = {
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
      difficulty: { ...measured, minutes: Math.round((at.getTime() - Date.parse(red.at)) / 6_000) / 10 },
      files: changedFiles(root, store, red.tree, moment.tree),
      skipped: snapshot.skipped,
      shared: null,
    };
    store.saveCapture(capture, {
      red: diff(root, store, red.head, red.tree),
      green: diff(root, store, red.head, moment.tree),
      change: diff(root, store, red.tree, moment.tree),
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

/** The one line a person sees when their agent turns a check green. */
export function offerLine(capture: Capture): string {
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
  const facts = [`${count(capture.files.length, 'file')} changed`];
  if (capture.difficulty.tool_calls) facts.push(count(capture.difficulty.tool_calls, 'tool call'));
  return (
    `Cairn: \`${capture.check.command}\` was failing and now passes (${facts.join(', ')}). ` +
    'Your agent solved it. Put your name on it: run `cairn share`. Nothing is sent until you approve the exact change.'
  );
}
