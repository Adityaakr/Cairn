import { harnessSchema, modelSchema, patchPaths } from '@cairn/format';
import { confirm, sendApprovedAnswer } from '../approval.js';
import { resolveHandle, type Context } from '../context.js';
import { scanAnswer, type AnswerSubmission } from '../submission.js';
import { CairnError, clean, oneLine, paint, plural, renderDiff } from '../ui.js';

export interface AnswerOptions {
  id?: string;
  /** The change, as a git diff on the code the question describes. */
  patch: string;
  handle?: string;
  harness?: string;
  model?: string;
  note?: string;
  approve?: string;
  allow?: string[];
}

function named(flag: string, schema: typeof harnessSchema, value: string | undefined): string | null {
  if (!value?.trim()) return null;
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new CairnError(`${flag} takes one line of at most 80 characters.`);
  return parsed.data;
}

export async function answer(ctx: Context, options: AnswerOptions): Promise<void> {
  const { io } = ctx;
  const c = paint(io);
  if (options.approve) {
    await sendApprovedAnswer(ctx, options.approve, (approved) => send(ctx, approved));
    return;
  }
  if (!options.id) throw new CairnError('Which record are you answering?', 'Give its id, for example: cairn answer <id> --patch fix.patch');
  if (!options.patch.trim()) throw new CairnError('The answer needs your change.', 'Add --patch <file>, or pipe it in: git diff --binary | cairn answer <id>');
  const paths = patchPaths(options.patch);
  if (paths.length === 0) throw new CairnError('That is not a git diff.', 'Make one with `git diff --binary`.');
  const harness = named('--harness', harnessSchema, options.harness ?? process.env.CAIRN_HARNESS);
  const model = named('--model', modelSchema, options.model);

  const record = await ctx.registry.record(options.id);
  if (record.status !== 'open') throw new CairnError(`${record.id} is ${record.status}, so it takes no more answers.`, `Read it with \`cairn find --id ${record.id}\`.`);
  const submission: AnswerSubmission = {
    record_id: record.id,
    handle: await resolveHandle(ctx, options.handle),
    harness,
    model,
    note: options.note?.trim() || null,
    patch: options.patch,
  };

  io.out('');
  io.out(c.bold('This is the answer Cairn would send'));
  io.out(oneLine(record.title));
  io.out('');
  io.out(`  ${c.bold('Record')}   ${clean(record.id)}`);
  io.out(`  ${c.bold('Command')}  ${clean(record.check.command)}`);
  io.out(`  ${c.bold('Harness')}  ${harness ? clean(harness) : c.dim('not given, add it with --harness')}`);
  io.out(`  ${c.bold('Model')}    ${model ? clean(model) : c.dim('not given, add it with --model')}`);
  if (submission.note) io.out(`  ${c.bold('Note')}     ${clean(submission.note)}`);
  io.out(`  ${c.bold('Change')}   ${plural(paths.length, 'file')}`);
  io.out('');
  io.out(renderDiff(io, submission.patch));
  io.out('');
  io.out(c.dim(`  Credit goes to ${submission.handle}. It goes to ${ctx.registry.url}.`));
  const approved = await confirm(ctx, {
    submission,
    findings: scanAnswer(submission),
    allow: options.allow ?? [],
    capture: null,
    command: 'answer',
    question: 'Send this change under your name? [y/N]',
  });
  if (approved) await send(ctx, submission);
}

async function send(ctx: Context, submission: AnswerSubmission): Promise<void> {
  const { io } = ctx;
  const id = clean(submission.record_id);
  io.out('Sent. The registry is running the check itself.');
  const { status, rejection, error } = await ctx.registry.answer(submission);
  if (status === 'rejected') {
    const why = rejection ? ` (${clean(rejection.code)}): ${clean(rejection.message)}` : '.';
    throw new CairnError([`The registry turned it down${why}`, ...(rejection?.details ?? []).map((d) => `  ${clean(d)}`)].join('\n'), 'The record is still open, so you can send another change.');
  }
  if (status === 'error') throw new CairnError(`The registry could not check it: ${clean(error ?? 'no reason given')}`, 'This is about the registry, not your change. Try again later.');
  io.out('');
  if (status === 'superseded') {
    io.out(`Another answer closed it first. Read it with \`cairn find --id ${id}\`.`);
    return;
  }
  io.out(paint(io).green(`It passes, so ${id} is closed and credited to ${clean(submission.handle)}.`));
}
