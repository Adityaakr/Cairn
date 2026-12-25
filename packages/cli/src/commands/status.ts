import { existsSync } from 'node:fs';
import type { Context } from '../context.js';
import { repoRoot } from '../core/git.js';
import { HARNESSES } from '../harnesses.js';
import { ago, clean, paint, plural } from '../ui.js';
import { describeCapture } from './share.js';

export async function status(ctx: Context, options: { json?: boolean }): Promise<void> {
  const { io, store } = ctx;
  const c = paint(io);
  const root = repoRoot(ctx.cwd);
  const captures = store.captures();
  const waiting = captures.filter((x) => !x.shared);
  const reds = root ? Object.values(store.state(root).reds) : [];
  const health = await ctx.registry.health().catch(() => null);
  const harnesses = HARNESSES.map((h) => ({ id: h.id, name: h.name, present: h.present(), installed: h.installed() }));
  const config = store.config();

  if (options.json) {
    io.out(
      JSON.stringify(
        {
          harnesses,
          paused: config.paused ?? false,
          handle: config.handle ?? null,
          registry: { url: ctx.registry.url, reachable: health !== null, records: health?.records ?? null },
          failing_here: reds.map((r) => ({ command: r.command, dir: r.dir, since: r.at, failures: r.failures })),
          captures: captures.map((x) => ({ id: x.id, command: x.check.command, created_at: x.created_at, shared: x.shared?.id ?? null })),
          home: store.home,
        },
        null,
        2,
      ),
    );
    return;
  }

  const row = (name: string, value: string) => io.out(`  ${c.bold(name.padEnd(12))}${value}`);
  for (const h of harnesses) {
    row(h.name, h.installed ? `${c.green('on')}${config.paused ? c.yellow(', paused') : ''}` : h.present ? 'off, turn it on with `cairn init`' : c.dim('not on this machine'));
  }
  row('Registry', health ? `${ctx.registry.url}, ${plural(health.records, 'record')}` : `${ctx.registry.url}, ${c.yellow('not reachable')}`);
  row('Credit', config.handle ?? c.dim('no name yet, Cairn asks the first time you share'));
  row('Kept in', existsSync(store.home) ? store.home : c.dim(`${store.home}, nothing yet`));
  io.out('');
  if (root) {
    io.out(c.bold('Failing in this repo'));
    if (reds.length === 0) io.out(c.dim('  Nothing Cairn has seen.'));
    for (const red of reds) io.out(`  ${clean(red.command)}  ${c.dim(`${red.dir === '.' ? '' : `in ${clean(red.dir)}, `}since ${ago(red.at)}, failed ${plural(red.failures, 'time')}`)}`);
    io.out('');
  }
  io.out(c.bold('Fixes waiting to be shared'));
  if (waiting.length === 0) io.out(c.dim('  None. When a failing check passes, it shows up here.'));
  for (const x of waiting.slice(0, 5)) io.out(`  ${x.id}  ${clean(x.check.command)}  ${c.dim(`${ago(x.created_at)}, ${describeCapture(x)}`)}`);
  if (waiting.length > 5) io.out(c.dim(`  and ${waiting.length - 5} more, see \`cairn share --list\``));
}
