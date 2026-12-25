/**
 * Shared by the command tests, which run against the real registry app on a real port, with a real
 * git remote. Only the engine is a stand-in, because its own package tests it.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { recordId, type CairnRecord, type CaptureInput } from '@cairn/format';
import { createApp, Store as Records, type Engine } from '@cairn/registry';
import { afterEach, beforeEach } from 'vitest';
import type { Verdict } from '../src/context.js';
import { observe } from '../src/core/detector.js';
import { Store } from '../src/core/store.js';
import { run } from '../src/main.js';
import type { Submission } from '../src/submission.js';
import type { IO } from '../src/ui.js';
import { FIXED, makeRepo, run as shell, sh, tempDir, write } from './helpers.js';

const closers: (() => void)[] = [];
beforeEach(() => {
  delete process.env.CAIRN_REGISTRY;
});
afterEach(() => {
  for (const close of closers.splice(0)) close();
});

export function makeRecord(capture: CaptureInput, status: 'open' | 'verified', change = ''): CairnRecord {
  const run = (side: 'old' | 'new', attempt: number) => ({ side, attempt, exit_code: side === 'old' ? 1 : 0, timed_out: false, duration_ms: 5, tests: null, log: null });
  return {
    format: 'cairn.record/1',
    id: recordId({ title: capture.title, repo: capture.repo.url, commit: capture.repo.commit, command: capture.check.command, change }),
    title: capture.title,
    status,
    rejection: null,
    repo: capture.repo,
    licence: 'MIT',
    environment: { language: 'typescript', runtime: { name: 'node', version: '22' }, package_manager: 'npm', workdir: '.', lockfile: null, install: null, setup: [] },
    check: { command: capture.check.command, kind: 'test', timeout_sec: 600, held_files: [], removed_files: [] },
    failure: 'AssertionError: -1 == 3',
    change: status === 'open' ? null : { files: 1, additions: 1, deletions: 1, paths: ['add.js'] },
    difficulty: null,
    proof: {
      ran_at: '2026-12-25T00:00:00Z', engine: 'test', platform: 'test', runtime: 'node 22',
      isolation: { network: 'denied', method: 'sandbox-exec' },
      runs: status === 'open' ? [run('old', 1), run('old', 2)] : [run('old', 1), run('old', 2), run('new', 1), run('new', 2)],
      warnings: [],
    },
    hardening: null,
    contributor: { handle: capture.contributor.handle, kind: 'person', url: null },
    asked_by: null,
    source: { kind: 'ask', url: null, harness: null },
    tags: [],
    created_at: capture.created_at,
    window_until: null,
  } as CairnRecord;
}

/** What changes on an open record once it is solved. */
function verdictOf(open: CairnRecord): Pick<CairnRecord, 'status' | 'change' | 'proof'> {
  const { status, change, proof } = makeRecord({ ...open, check: { command: open.check.command }, environment: { language: 'typescript' }, format: 'cairn.capture/1' } as CaptureInput, 'verified');
  return { status, change, proof };
}

export function writeRecord(dir: string, record: CairnRecord, change = ''): string {
  const target = join(dir, record.id);
  const files: Record<string, string> = { 'record.json': JSON.stringify(record), 'instruction.md': `# ${record.title}\n`, 'environment/before.patch': '' };
  if (change) files['solution/change.patch'] = change;
  mkdirSync(target, { recursive: true });
  write(target, files);
  return target;
}

/** The registry with a stand-in engine, over records that `fill` writes. `asked` holds what reached it. */
export async function startRegistry(fill?: (records: string) => void) {
  const records = tempDir();
  fill?.(records);
  const asked: { capture: CaptureInput; before: string | null; after: string | null }[] = [];
  const engine: Engine = {
    ask: async ({ capture, before, after, out }) => {
      asked.push({ capture, before, after });
      const record = makeRecord(capture, after ? 'verified' : 'open', after ?? '');
      if (capture.title.includes('cheat')) {
        const rejection = { code: 'test_file_removed' as const, message: 'A test file was deleted.', details: ['add.test.js'] };
        return { record: { ...record, status: 'rejected', rejection }, dir: null };
      }
      return { record, dir: writeRecord(out, record, after ?? '') };
    },
    // Passes when the change is the right one. The verdict is not what these tests are about.
    answer: async ({ openDir, patch, solver, harness, out }) => {
      const open = JSON.parse(readFileSync(join(openDir, 'record.json'), 'utf8')) as CairnRecord;
      const solved = { ...open, ...verdictOf(open), contributor: solver, asked_by: open.contributor, source: { ...open.source, harness } };
      if (!patch.includes(FIXED.trim())) {
        const rejection = { code: 'new_fails' as const, message: 'The check still fails.', details: [] };
        return { record: { ...solved, status: 'rejected', rejection }, dir: null };
      }
      return { record: solved, dir: writeRecord(out, solved, patch) };
    },
  };
  const { app } = createApp({ store: new Records(records, { answersDir: tempDir() }), engine });
  const server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' });
  await new Promise((resolve) => server.once('listening', resolve));
  closers.push(() => server.close());
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, records, asked };
}

export function cli(cwd: string, registry: string, answers: string[] | null = null, prove: ((s: Submission) => Promise<Verdict>) | null = null) {
  const store = new Store(tempDir());
  store.saveConfig({ registry });
  const checked: string[] = [];
  const call = async (...argv: string[]) => {
    const lines: string[] = [];
    const io: IO = {
      out: (t) => void lines.push(t),
      err: (t) => void lines.push(t),
      interactive: answers !== null,
      color: false,
      ask: async (question, fallback) => {
        lines.push(question);
        return answers?.shift() ?? fallback ?? '';
      },
    };
    const code = await run(argv, { io, store, cwd, prove, checkPublic: (url, commit) => void checked.push(`${url}@${commit}`) });
    return { code, text: lines.join('\n') };
  };
  return { call, store, checked };
}

/** A repo whose commits are on its remote, as far as git can tell. */
export function publishedRepo(files?: Record<string, string>): string {
  const root = makeRepo(files);
  sh(root, 'git', 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  return root;
}

export async function solve(root: string, store: Store, fix: Record<string, string> = { 'add.js': FIXED }) {
  const see = async () => {
    const { exit, output } = shell(root, 'npm test');
    return observe(store, { harness: 'claude-code', session: 's', cwd: root, command: 'npm test', exit, output });
  };
  await see();
  write(root, fix);
  const [transition] = await see();
  return transition!.capture;
}

export const code = (text: string) => /--approve ([0-9a-f]{12})/.exec(text)![1]!;
