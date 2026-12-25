import { approve, send, sendApproved } from '../approval.js';
import { resolveHandle, resolveTitle, type Context } from '../context.js';
import { repoRoot } from '../core/git.js';
import type { Capture } from '../core/store.js';
import { buildDraft, publicBase } from '../submission.js';
import { ago, CairnError, clean, oneLine, paint, plural } from '../ui.js';

export interface ShareOptions {
  id?: string;
  title?: string;
  details?: string;
  handle?: string;
  approve?: string;
  allow?: string[];
  /** Skip the 90-day window and open the runnable task at once. */
  open?: boolean;
  list?: boolean;
}

export function describeCapture(capture: Capture): string {
  const d = capture.difficulty;
  const facts = [plural(capture.files.length, 'file')];
  if (d.tool_calls !== null) facts.push(plural(d.tool_calls, 'tool call'));
  facts.push(d.minutes < 1 ? 'under a minute' : plural(Math.round(d.minutes), 'minute'));
  if (d.dollars !== null) facts.push(`$${d.dollars.toFixed(2)}`);
  if (d.nudges !== null) facts.push(d.nudges === 0 ? 'no help from you' : `${plural(d.nudges, 'message')} from you`);
  return facts.join(', ');
}

function pick(ctx: Context, id?: string): Capture {
  if (id) {
    const matches = ctx.store.captures().filter((c) => c.id.startsWith(id));
    if (matches.length === 1) return matches[0]!;
    throw new CairnError(matches.length === 0 ? `No capture starts with ${oneLine(id)}.` : `More than one capture starts with ${oneLine(id)}.`, 'See them all with `cairn share --list`.');
  }
  const here = repoRoot(ctx.cwd);
  const open = ctx.store.captures().filter((c) => !c.shared && (!here || ctx.store.key(c.root) === ctx.store.key(here)));
  if (open[0]) return open[0];
  throw new CairnError(
    here ? 'Cairn has not caught a fix in this repo yet.' : 'Cairn has not caught a fix yet.',
    'When your agent runs a check that fails and later passes, it shows up here. `cairn status` tells you if the plugin is on.',
  );
}

export async function share(ctx: Context, options: ShareOptions): Promise<void> {
  const { io, store } = ctx;
  const c = paint(io);
  if (options.list) {
    const all = store.captures();
    if (all.length === 0) io.out('No fixes caught yet.');
    for (const capture of all) {
      io.out(`${c.bold(capture.id)}  ${clean(capture.check.command)}  ${c.dim(`${ago(capture.created_at)}, ${describeCapture(capture)}${capture.shared ? `, shared as ${capture.shared.id}` : ''}`)}`);
    }
    return;
  }
  if (options.approve) {
    done(ctx, await sendApproved(ctx, options.approve));
    return;
  }

  const capture = pick(ctx, options.id);
  if (capture.shared) throw new CairnError(`That fix is already shared as ${capture.shared.id}.`);
  if (!repoRoot(capture.root)) throw new CairnError(`The repo this came from is no longer at ${capture.root}.`);
  const base = publicBase(capture.root, capture.red.head);
  ctx.checkPublic(base.remote.url, base.commit, store);

  if (io.interactive) {
    io.out(c.bold('Your agent solved it. Put your name on it.'));
    io.out(c.dim(`${clean(capture.check.command)} was failing and passed ${ago(capture.green.at)}: ${describeCapture(capture)}.`));
  }
  const title = await resolveTitle(ctx, options.title, 'What broke, in one line?');
  const handle = await resolveHandle(ctx, options.handle);
  const draft = buildDraft({
    root: capture.root,
    store,
    base,
    title,
    problem: options.details ?? null,
    handle,
    check: capture.check,
    before: capture.red,
    after: capture.green,
    session: { harness: capture.harness, tool_calls: capture.difficulty.tool_calls, dollars: capture.difficulty.dollars, nudges: capture.difficulty.nudges },
    openNow: options.open ?? false,
  });

  const notes = [`What it took: ${describeCapture(capture)}.`];
  notes.push(options.open ? 'Everything opens to everyone at once.' : 'The write-up is public at once. The runnable task opens to everyone after 90 days. Use --open to skip the wait.');
  if (capture.skipped.length > 0) notes.push(`Left out because they are large or look private: ${capture.skipped.map(clean).join(', ')}.`);

  const approved = await approve(ctx, { draft, heading: 'What Cairn would publish', notes, allow: options.allow ?? [], capture: capture.id, command: 'share' });
  if (approved) done(ctx, await send(ctx, draft.submission, capture.id));
}

function done(ctx: Context, id: string): void {
  ctx.io.out('');
  ctx.io.out(paint(ctx.io).green(`Shared as ${clean(id)}.`));
  ctx.io.out(`See it with \`cairn find --id ${clean(id)}\`.`);
}
