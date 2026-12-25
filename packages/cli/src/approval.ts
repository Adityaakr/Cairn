import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Context } from './context.js';
import type { FileChange } from './core/store.js';
import type { Finding } from './secrets.js';
import { approvalCode, scanSubmission, type AnswerSubmission, type Draft, type Submission } from './submission.js';
import { CairnError, clean, oneLine, paint, plural, renderDiff } from './ui.js';

const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

interface SavedDraft<T> {
  submission: T;
  registry: string;
  /** Local capture to mark as shared, when there is one. */
  capture: string | null;
}

const folder = (ctx: Context) => join(ctx.store.home, 'drafts');

/** Answers wait under their own names, so a code for one can never send the other. */
type Command = 'share' | 'ask' | 'answer';
const fileFor = (ctx: Context, command: Command, code: string) => join(folder(ctx), `${command === 'answer' ? 'answer-' : ''}${code}.json`);

function saveDraft(ctx: Context, command: Command, code: string, draft: SavedDraft<Submission | AnswerSubmission>): void {
  mkdirSync(folder(ctx), { recursive: true, mode: 0o700 });
  for (const name of readdirSync(folder(ctx))) {
    const path = join(folder(ctx), name);
    if (Date.now() - statSync(path).mtimeMs > DRAFT_TTL_MS) rmSync(path);
  }
  writeFileSync(fileFor(ctx, command, code), JSON.stringify(draft), { mode: 0o600 });
}

function loadDraft<T extends Submission | AnswerSubmission>(ctx: Context, command: Command, code: string): SavedDraft<T> {
  let draft: SavedDraft<T>;
  try {
    if (!/^[0-9a-f]{12}$/.test(code)) throw new Error('not a code');
    draft = JSON.parse(readFileSync(fileFor(ctx, command, code), 'utf8')) as SavedDraft<T>;
  } catch {
    throw new CairnError(`No preview is waiting under ${oneLine(code)}.`, 'Run the command without --approve to see the change and get a new code.');
  }
  // The file could have been edited since it was shown. The code covers every byte.
  if (approvalCode(draft.submission) !== code) throw new CairnError('That preview changed after it was shown, so the approval does not cover it.');
  if (draft.registry !== ctx.registry.url) throw new CairnError(`That preview was approved for ${draft.registry}, not ${ctx.registry.url}.`);
  return draft;
}

function fileList(files: FileChange[]): string {
  return files.map((f) => `    ${f.added === null ? 'binary' : `+${f.added} -${f.removed}`}\t${clean(f.path)}`).join('\n');
}

function showFindings(ctx: Context, findings: Finding[]): void {
  const c = paint(ctx.io);
  for (const f of findings) {
    const where = f.line > 0 && !f.where.startsWith('the ') ? `${f.where}:${f.line}` : f.where;
    const label = f.level === 'block' ? c.red('  stop') : c.yellow('  look');
    ctx.io.out(`${label}  ${f.rule} in ${clean(where)}${f.preview ? `  ${clean(f.preview)}` : ''}${f.level === 'block' ? c.dim(`  (${f.fingerprint})`) : ''}`);
  }
}

export interface ApprovalOptions {
  draft: Draft;
  heading: string;
  /** Facts worth showing that are not part of what is sent. */
  notes: string[];
  allow: string[];
  capture: string | null;
  command: 'share' | 'ask';
}

/**
 * Shows exactly what would leave the machine and gets a yes for it. Returns
 * false when nobody could be asked: the preview then waits under a code.
 */
export async function approve(ctx: Context, options: ApprovalOptions): Promise<boolean> {
  const { io } = ctx;
  const c = paint(io);
  const { draft } = options;
  const { capture } = draft.submission;
  const asking = !capture.after;
  const where = capture.environment.workdir && capture.environment.workdir !== '.' ? c.dim(`  in ${clean(capture.environment.workdir)}`) : '';

  io.out('');
  io.out(c.bold(options.heading));
  io.out(`${clean(capture.title)}`);
  io.out('');
  io.out(c.dim(`Cairn takes ${asking && draft.priorFiles.length === 0 ? 'two' : 'three'} things. The chat stays with you.`));
  io.out('');
  io.out(`  ${c.bold('Commit')}   ${clean(capture.repo.url)} at ${capture.repo.commit.slice(0, 10)}`);
  io.out(`  ${c.bold('Command')}  ${clean(capture.check.command)}${where}`);
  if (!asking) {
    io.out(`  ${c.bold('Change')}   ${plural(draft.files.length, 'file')}`);
    io.out(fileList(draft.files));
  }
  io.out('');
  if (!asking) io.out(renderDiff(io, draft.change));
  if (draft.priorFiles.length > 0) {
    io.out('');
    io.out(c.bold(asking ? 'Your change so far, which is needed to rerun the failure' : 'Already in your working tree when the check failed. This is sent too'));
    io.out(renderDiff(io, draft.submission.files['before.patch']!));
  }
  io.out('');
  for (const note of options.notes) io.out(c.dim(`  ${note}`));
  io.out(c.dim(`  Credit goes to ${capture.contributor.handle}. It goes to ${ctx.registry.url}.`));
  return confirm(ctx, {
    submission: draft.submission,
    findings: scanSubmission(draft.submission),
    allow: options.allow,
    capture: options.capture,
    command: options.command,
    question: asking ? 'Post this for anyone to solve? [y/N]' : 'Share this change under your name? [y/N]',
  });
}

export interface ConfirmOptions {
  submission: Submission | AnswerSubmission;
  findings: Finding[];
  allow: string[];
  capture: string | null;
  command: Command;
  question: string;
}

/** The end of every preview: what the scan found, then a yes from a person, now or later by code. */
export async function confirm(ctx: Context, options: ConfirmOptions): Promise<boolean> {
  const { io } = ctx;
  const c = paint(io);
  const { findings, submission } = options;
  const blocked = findings.filter((f) => f.level === 'block' && !options.allow.includes(f.fingerprint));
  if (findings.length > 0) {
    io.out('');
    showFindings(ctx, findings);
  } else io.out(c.dim('  No keys, tokens, emails or home folders found in it.'));
  io.out('');
  if (blocked.length > 0) {
    throw new CairnError(
      `This looks like it holds ${blocked.length === 1 ? 'a secret' : `${blocked.length} secrets`}. Nothing was sent.`,
      `Records are public. Remove it from the change and run the check again. If it is not a real secret, add ${blocked.map((f) => `--allow ${f.fingerprint}`).join(' ')}.`,
    );
  }

  if (io.interactive) {
    const answer = await io.ask(options.question);
    if (/^y(es)?$/i.test(answer)) return true;
    throw new CairnError('Nothing was sent.');
  }
  const code = approvalCode(submission);
  saveDraft(ctx, options.command, code, { submission, registry: ctx.registry.url, capture: options.capture });
  io.out('Nothing has been sent. Once a person has read the change above and agreed, approve exactly this with:');
  io.out(`  cairn ${options.command} --approve ${code}`);
  return false;
}

/** Proves the record here first, then sends it. A change that fails the proof never leaves. Returns the record's id. */
export async function send(ctx: Context, submission: Submission, capture: string | null): Promise<string> {
  const { io } = ctx;
  const c = paint(io);
  const local = submission.capture.after ? ctx.prove : null;
  if (local) {
    io.out('Running the check twice on each side, with no network. This can take a few minutes.');
    const verdict = await local(submission);
    if (!verdict.ok) {
      throw new CairnError([`This did not pass the proof (${verdict.code}): ${clean(verdict.message)}`, ...verdict.details.map((d) => `  ${clean(d)}`)].join('\n'), 'Nothing was sent.');
    }
    io.out(c.green('It fails before the change and passes after it, both times.'));
  }
  io.out('Sent. The registry is running the check itself.');
  const receipt = await ctx.registry.submit(submission);
  if (receipt.status === 'rejected') {
    const r = receipt.rejection;
    throw new CairnError([`The registry turned it down${r ? ` (${clean(r.code)}): ${clean(r.message)}` : '.'}`, ...(r?.details ?? []).map((d) => `  ${clean(d)}`)].join('\n'));
  }
  if (receipt.status === 'error' || !receipt.record_id) {
    throw new CairnError(`The registry could not check it: ${clean(receipt.error ?? 'no reason given')}`, 'This is about the registry, not your change. Try again later.');
  }
  if (receipt.status.startsWith('already')) io.out('Someone already posted exactly this.');
  const known = capture ? ctx.store.capture(capture) : null;
  if (known) ctx.store.saveCapture({ ...known, shared: { id: receipt.record_id, at: new Date().toISOString() } });
  return receipt.record_id;
}

export async function sendApproved(ctx: Context, code: string): Promise<string> {
  const draft = loadDraft<Submission>(ctx, 'share', code);
  const id = await send(ctx, draft.submission, draft.capture);
  rmSync(fileFor(ctx, 'share', code), { force: true });
  return id;
}

/** Sends the answer waiting under a code. A send that fails leaves it there to try again. */
export async function sendApprovedAnswer(ctx: Context, code: string, deliver: (answer: AnswerSubmission) => Promise<void>): Promise<void> {
  await deliver(loadDraft<AnswerSubmission>(ctx, 'answer', code).submission);
  rmSync(fileFor(ctx, 'answer', code), { force: true });
}
