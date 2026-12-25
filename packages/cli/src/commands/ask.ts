import { spawn } from 'node:child_process';
import { relative } from 'node:path';
import { realpathSync } from 'node:fs';
import { approve, send, sendApproved } from '../approval.js';
import { resolveHandle, resolveTitle, type Context } from '../context.js';
import { classify, isInconclusive } from '../core/checks.js';
import { repoRoot, tryGit } from '../core/git.js';
import { parseShell } from '../core/shell.js';
import { takeSnapshot } from '../core/snapshot.js';
import { buildDraft, publicBase } from '../submission.js';
import { CairnError, clean, paint } from '../ui.js';

export interface AskOptions {
  /** The failing check. Without one, the last check that failed in this repo. */
  command?: string;
  title?: string;
  details?: string;
  handle?: string;
  approve?: string;
  allow?: string[];
}

function runCheck(ctx: Context, command: string, cwd: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn('/bin/sh', ['-c', command], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (data: Buffer) => ctx.io.err(data.toString().replace(/\n$/, '')));
    child.stderr.on('data', (data: Buffer) => ctx.io.err(data.toString().replace(/\n$/, '')));
    child.on('error', reject);
    child.on('close', (code) => resolve(code ?? 130));
  });
}

export async function ask(ctx: Context, options: AskOptions): Promise<void> {
  const { io, store } = ctx;
  const c = paint(io);
  if (options.approve) {
    done(ctx, await sendApproved(ctx, options.approve));
    return;
  }

  const root = repoRoot(ctx.cwd);
  if (!root) throw new CairnError('Run this inside the repo with the failing check.');
  let dir = relative(realpathSync(root), realpathSync(ctx.cwd)) || '.';
  let command = options.command?.trim();
  if (!command) {
    const last = Object.values(store.state(root).reds).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    if (!last) throw new CairnError('Which check is failing?', 'Give it after two dashes, for example: cairn ask --title "what broke" -- npm test');
    ({ command, dir } = last);
  }

  const head = tryGit(root, ['rev-parse', '--verify', '--quiet', 'HEAD']);
  if (!head) throw new CairnError('This repo has no commits yet.');
  const base = publicBase(root, head);
  ctx.checkPublic(base.remote.url, base.commit, store);

  io.out(c.dim(`Running ${clean(command)} to be sure it still fails.`));
  const exit = await runCheck(ctx, command, dir === '.' ? root : `${root}/${dir}`);
  if (exit === 0) throw new CairnError(`${command} passes here, so there is nothing to ask.`);
  if (isInconclusive(exit)) throw new CairnError(`${command} did not run (exit ${exit}).`, 'A question is a check that runs and fails.');
  const snapshot = takeSnapshot(root, store);
  if (!snapshot) throw new CairnError('This repo has no commits yet.');

  const title = await resolveTitle(ctx, options.title, 'What is broken, in one line?');
  const handle = await resolveHandle(ctx, options.handle);
  const segments = parseShell(command);
  const draft = buildDraft({
    root,
    store,
    base,
    title,
    problem: options.details ?? null,
    handle,
    check: { command, kind: segments?.length === 1 ? classify(segments[0]!.words) : null, dir },
    before: { tree: snapshot.tree, at: new Date().toISOString() },
    after: null,
    session: null,
    openNow: true,
  });
  const notes = ['Anyone can try it, person or agent. The change that passes comes back to you.'];
  if (snapshot.skipped.length > 0) notes.push(`Left out because they are large or look private: ${snapshot.skipped.map(clean).join(', ')}.`);
  const approved = await approve(ctx, { draft, heading: 'Stuck? This is the failing test Cairn would post', notes, allow: options.allow ?? [], capture: null, command: 'ask' });
  if (approved) done(ctx, await send(ctx, draft.submission, null));
}

function done(ctx: Context, id: string): void {
  ctx.io.out('');
  ctx.io.out(paint(ctx.io).green(`Posted as ${clean(id)}.`));
  ctx.io.out(`Look for an answer with \`cairn find --id ${clean(id)}\`.`);
}
