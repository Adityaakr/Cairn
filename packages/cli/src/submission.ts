import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseCapture, scanSecrets, type CaptureInput, type CheckKind as FormatKind } from '@cairn/format';
import type { CheckKind } from './core/checks.js';
import { git, publicRemote, tryGit, type Remote } from './core/git.js';
import { changedFiles, diff, objectEnv } from './core/snapshot.js';
import { hash, type FileChange, type Store } from './core/store.js';
import { scanPatch, scanText, type Finding } from './secrets.js';
import { CairnError } from './ui.js';

export type Language = CaptureInput['environment']['language'];

/** Exactly what leaves this machine. Nothing else is sent. */
export interface Submission {
  capture: CaptureInput;
  files: Record<string, string>;
}

/** A change for someone else's open record. The same rule: this is all that is sent. */
export interface AnswerSubmission {
  record_id: string;
  handle: string;
  harness: string | null;
  model: string | null;
  note: string | null;
  patch: string;
}

const KIND: Record<CheckKind, FormatKind> = { test: 'test', typecheck: 'types', lint: 'lint', build: 'build', check: 'other' };
/** The registry refuses more, and a fix this large is not one problem. */
const MAX_PATCH_BYTES = 2_000_000;

export interface Base {
  remote: Remote;
  commit: string;
}

/**
 * The newest commit under `head` that the remote already has. Local commits on
 * top of it become part of the change, because nobody else can fetch them.
 */
export function publicBase(root: string, head: string): Base {
  const remote = publicRemote(root);
  if (!remote) throw new CairnError('This repo has no remote on a public host.', 'Cairn v1 takes public repos only, so that anyone can rerun the record.');
  const known = tryGit(root, ['for-each-ref', '--count=1', `refs/remotes/${remote.name}`]);
  if (!known) throw new CairnError(`Cairn cannot see which commits are on ${remote.name}.`, `Run \`git fetch ${remote.name}\` and try again.`);
  const unpushed = git(root, ['rev-list', '--first-parent', head, '--not', `--remotes=${remote.name}`]).split('\n').filter(Boolean);
  const commit = unpushed.length === 0 ? head : tryGit(root, ['rev-parse', '--verify', '--quiet', `${unpushed.at(-1)}^`]);
  if (!commit) throw new CairnError(`None of this branch is on ${remote.name} yet.`, 'Push it, then try again.');
  return { remote, commit };
}

export type PublicCheck = (url: string, commit: string, store: Store) => void;

/** Proves the commit is public by fetching it with no credentials at all. */
export const checkPublic: PublicCheck = (url, commit, store) => {
  const dir = mkdtempSync(join(store.scratch(), 'public-'));
  try {
    git(dir, ['init', '-q', '--bare', '.']);
    const anonymous = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_ASKPASS: 'true', SSH_ASKPASS: 'true', HOME: dir };
    git(dir, ['-c', 'credential.helper=', '-c', 'protocol.allow=never', '-c', 'protocol.https.allow=always', 'fetch', '-q', '--depth=1', '--filter=tree:0', '--no-tags', url, commit], {
      env: anonymous,
      timeout: 60_000,
    });
  } catch {
    throw new CairnError(`Cairn could not fetch ${commit.slice(0, 10)} from ${url} without a password.`, 'The repo may be private, or the commit may not be pushed. Cairn v1 takes public repos only.');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

/** Reads the language from the tree at that moment, looking in the check's folder first. */
export function detectLanguage(root: string, store: Store, tree: string, dir: string): Language | null {
  const env = objectEnv(root, store);
  const files = git(root, ['ls-tree', '-r', '--name-only', tree], { env }).split('\n');
  for (const prefix of dir === '.' ? [''] : [`${dir}/`, '']) {
    const here = files.filter((f) => f.startsWith(prefix)).map((f) => f.slice(prefix.length));
    const python = here.some((f) => /^(pyproject\.toml|setup\.(py|cfg)|requirements[^/]*\.txt|tox\.ini|uv\.lock)$/.test(f));
    const script = here.includes('package.json');
    if (script && !python) return 'typescript';
    if (python && !script) return 'python';
    if (script && python) return here.filter((f) => f.endsWith('.py')).length > here.filter((f) => /\.[cm]?[jt]sx?$/.test(f)).length ? 'python' : 'typescript';
  }
  return null;
}

function patchText(root: string, store: Store, from: string, to: string): string {
  const patch = diff(root, store, from, to);
  const text = patch.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(patch)) throw new CairnError('The change holds text that is not UTF-8, which a record cannot carry.');
  if (patch.length > MAX_PATCH_BYTES) throw new CairnError(`The change is ${(patch.length / 1e6).toFixed(1)} MB. A record can hold 2 MB.`);
  return text;
}

export interface Draft {
  submission: Submission;
  /** What the person reads: the fix itself, from the failing tree to the passing one. */
  change: string;
  files: FileChange[];
  /** Work that was already there when the check failed. It has to be sent too. */
  priorFiles: FileChange[];
}

export interface DraftInput {
  root: string;
  store: Store;
  base: Base;
  title: string;
  problem: string | null;
  handle: string;
  check: { command: string; kind: CheckKind | null; dir: string };
  before: { tree: string; at: string };
  after: { tree: string; at: string } | null;
  session: { harness: string; tool_calls: number | null; dollars: number | null; nudges: number | null } | null;
  openNow: boolean;
}

export function buildDraft(input: DraftInput): Draft {
  const { root, store, base, before, after, check } = input;
  const language = detectLanguage(root, store, (after ?? before).tree, check.dir);
  if (!language) throw new CairnError('Cairn found no package.json or Python project here.', 'v1 takes TypeScript and Python repos.');

  const files: Record<string, string> = {};
  const beforePatch = patchText(root, store, base.commit, before.tree);
  if (beforePatch) files['before.patch'] = beforePatch;
  if (after) files['after.patch'] = patchText(root, store, base.commit, after.tree);

  const capture: CaptureInput = {
    format: 'cairn.capture/1',
    title: input.title,
    problem: input.problem,
    repo: { url: base.remote.url, commit: base.commit },
    environment: { language, workdir: check.dir },
    check: { command: check.command, kind: check.kind ? KIND[check.kind] : null },
    before: beforePatch ? { patch: 'before.patch' } : null,
    after: after ? { patch: 'after.patch' } : null,
    session: input.session && {
      harness: input.session.harness,
      started_at: before.at,
      ended_at: after?.at ?? null,
      tool_calls: input.session.tool_calls,
      cost_usd: input.session.dollars,
      human_nudges: input.session.nudges,
    },
    contributor: { handle: input.handle },
    source: { kind: after ? 'session' : 'ask', harness: input.session?.harness ?? null },
    created_at: after?.at ?? before.at,
    window: !input.openNow,
  };
  const parsed = parseCapture(capture);
  if (!parsed.ok) throw new CairnError(`This cannot become a record: ${parsed.errors.join('; ')}`);

  return {
    submission: { capture, files },
    change: after ? patchText(root, store, before.tree, after.tree) : '',
    files: after ? changedFiles(root, store, before.tree, after.tree) : [],
    priorFiles: changedFiles(root, store, base.commit, before.tree),
  };
}

export function scanSubmission({ capture, files }: Submission): Finding[] {
  const found = [
    ...scanText('the title', capture.title),
    ...scanText('the command', capture.check.command),
    ...scanText('the details', capture.problem ?? ''),
    ...Object.values(files).flatMap(scanPatch),
  ];
  return withSharedScan(found, files);
}

export function scanAnswer({ patch, note, harness, model }: AnswerSubmission): Finding[] {
  const found = [...scanText('the harness', harness ?? ''), ...scanText('the model', model ?? ''), ...scanText('the note', note ?? ''), ...scanPatch(patch)];
  return withSharedScan(found, { 'the change': patch, 'the note': note ?? '' });
}

/**
 * The registry runs the shared scan over whole files. What it would refuse
 * should stop here, before anyone is asked to approve it.
 */
function withSharedScan(found: Finding[], files: Record<string, string>): Finding[] {
  for (const [name, text] of Object.entries(files)) {
    for (const { rule, line, preview } of scanSecrets(text)) {
      if (found.some((f) => f.level === 'block' && f.rule === rule)) continue;
      found.push({ rule, level: 'block', where: name, line, preview, fingerprint: hash(rule, preview).slice(0, 8) });
    }
  }
  // The same line is often in both patches. One mention is enough.
  return [...new Map(found.map((f) => [`${f.fingerprint}:${f.where}`, f])).values()];
}

/** Names one exact submission, so approval given for it cannot be used for another. */
export function approvalCode(submission: Submission | AnswerSubmission): string {
  return hash('cairn-approval', JSON.stringify(submission)).slice(0, 12);
}

export function readPackageVersion(): string {
  return (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;
}
