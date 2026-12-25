import type { Context } from '../context.js';
import { checkHandle } from '../context.js';
import { HARNESSES, type HarnessSetup } from '../harnesses.js';
import { Registry } from '../registry.js';
import { CairnError, oneLine, paint } from '../ui.js';

export interface InitOptions {
  harness?: string[];
  handle?: string;
  registry?: string;
  remove?: boolean;
}

function choose(names: string[] | undefined): HarnessSetup[] {
  if (names && names.length > 0) {
    return names.map((name) => {
      const found = HARNESSES.find((h) => h.id === name);
      if (!found) throw new CairnError(`Cairn has no plugin for ${oneLine(name)}.`, `It has: ${HARNESSES.map((h) => h.id).join(', ')}.`);
      return found;
    });
  }
  return HARNESSES.filter((h) => h.present());
}

export async function init(ctx: Context, options: InitOptions): Promise<void> {
  const { io, store } = ctx;
  const c = paint(io);
  if (options.remove) {
    const on = options.harness?.length ? choose(options.harness) : HARNESSES.filter((h) => h.installed());
    for (const harness of on) {
      harness.remove(store);
      io.out(`Removed from ${harness.name}.`);
    }
    if (on.length === 0) io.out('Cairn is not installed in any harness.');
    io.out(c.dim(`Captures stay in ${store.home}. Delete that folder to remove them too.`));
    return;
  }

  const chosen = choose(options.harness);
  if (chosen.length === 0) {
    throw new CairnError('Cairn found neither Claude Code nor opencode on this machine.', 'Install one of them, then run `cairn init` again.');
  }
  if (options.registry) store.saveConfig({ registry: new Registry(options.registry).url });
  if (options.handle) store.saveConfig({ handle: checkHandle(options.handle) });
  else if (io.interactive && !store.config().handle) {
    const answer = await io.ask('What name should your records credit? Leave it empty to choose later.');
    if (answer) store.saveConfig({ handle: checkHandle(answer) });
  }

  for (const harness of chosen) {
    harness.install(store);
    io.out(`${c.green('Installed')} in ${harness.name}. ${c.dim(harness.after)}`);
  }
  io.out('');
  io.out('From now on Cairn notes each check your agent runs. When one goes from failing to passing,');
  io.out('it keeps both moments and offers to share. Nothing leaves this machine until you approve it.');
}
