import type { Context } from '../context.js';
import type { RecordDetail, RecordSummary, SearchHit } from '../registry.js';
import { redact } from '../secrets.js';
import { ago, CairnError, clean, oneLine, paint, plural, renderDiff } from '../ui.js';

export interface FindOptions {
  query: string;
  id?: string;
  language?: string;
  repo?: string;
  /** Include open records, which have no answer yet. */
  all?: boolean;
  limit?: number;
  json?: boolean;
}

function facts(r: RecordSummary): string {
  const out = [r.repo_name, `\`${r.check.command}\``];
  if (r.status === 'verified') out.push(`solved by ${r.contributor.handle}${r.source.harness ? ` in ${r.source.harness}` : ''}`);
  if (r.difficulty?.tool_calls != null) out.push(plural(r.difficulty.tool_calls, 'tool call'));
  out.push(ago(r.created_at));
  return clean(out.join('  '));
}

function show(ctx: Context, record: RecordDetail): void {
  const { io } = ctx;
  const c = paint(io);
  const status = record.status === 'verified' ? c.green('verified') : record.status === 'open' ? c.yellow('open') : c.red('rejected');
  io.out(`${c.bold(oneLine(record.title))}  ${status}`);
  io.out(c.dim(facts(record)));
  io.out(c.dim(`${clean(record.id)}  commit ${clean(record.repo.commit.slice(0, 10))}${record.licence === 'NOASSERTION' ? '' : `  ${clean(record.licence)}`}`));
  io.out('');
  if (record.status === 'open') {
    io.out('Nobody has solved this yet. The change that makes the check pass will show up here.');
    io.out(c.dim(`Solved it? Send your change with \`cairn answer ${clean(record.id)} --patch <file>\`.`));
    return;
  }
  if (record.status === 'rejected') {
    io.out(`Turned down: ${clean(record.rejection?.message ?? 'no reason given')}`);
    return;
  }
  if (!record.change_patch) {
    io.out('The registry did not send the change for this record.');
    return;
  }
  io.out(renderDiff(io, record.change_patch));
  io.out('');
  io.out(c.dim('This change passed its check twice in a clean checkout. It is for reading: Cairn never applies or runs it for you.'));
}

export async function find(ctx: Context, options: FindOptions): Promise<void> {
  const { io, registry } = ctx;
  const c = paint(io);
  if (options.id) {
    const record = await registry.record(options.id);
    if (options.json) io.out(JSON.stringify(record, null, 2));
    else show(ctx, record);
    return;
  }
  // The query may be a pasted error, so keys and home folders come out first.
  const query = redact(options.query).trim().slice(0, 8_000);
  if (!query) throw new CairnError('What should Cairn look for?', 'Give a few words or paste an error: cairn find "error TS2322 not assignable". It also reads from a pipe.');

  const { results } = await registry.search(query, {
    language: options.language,
    repo: options.repo,
    status: options.all ? undefined : 'verified',
    limit: options.limit ?? 5,
  });
  const best = results.find((r) => r.status === 'verified') ?? results[0];
  const record = best ? await registry.record(best.id) : null;
  if (options.json) {
    io.out(JSON.stringify({ query, results, best: record }, null, 2));
    return;
  }
  if (!best || !record) {
    io.out('Nobody has shared a fix for this yet.');
    io.out(c.dim('Stuck? Post the failing test with `cairn ask`.'));
    return;
  }
  show(ctx, record);
  const rest = results.filter((r: SearchHit) => r.id !== best.id);
  if (rest.length > 0) {
    io.out('');
    io.out(c.bold('Other matches'));
    for (const r of rest) io.out(`  ${clean(r.id)}  ${oneLine(r.title)}${r.status === 'open' ? c.yellow('  open') : ''}`);
    io.out(c.dim('  Read one with `cairn find --id <id>`.'));
  }
}
