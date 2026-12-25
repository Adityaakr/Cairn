import { Store } from './core/store.js';
import { DEFAULT_REGISTRY, Registry } from './registry.js';
import { CairnError, type IO } from './ui.js';
import type { PublicCheck, Submission } from './submission.js';

export type Verdict = { ok: true } | { ok: false; code: string; message: string; details: string[] };
/** Rebuilds both sides on this machine and runs the check twice on each. */
export type Prover = (submission: Submission) => Promise<Verdict>;

/** What a command needs from outside, so tests can hand it real stand-ins. */
export interface Context {
  io: IO;
  store: Store;
  cwd: string;
  registry: Registry;
  checkPublic: PublicCheck;
  prove: Prover | null;
}

export function registryUrl(store: Store, flag?: string): string {
  return flag || process.env.CAIRN_REGISTRY || store.config().registry || DEFAULT_REGISTRY;
}

const HANDLE = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i;

export function checkHandle(handle: string): string {
  const clean = handle.trim().replace(/^@/, '');
  if (!HANDLE.test(clean)) throw new CairnError(`"${handle}" cannot be a handle.`, 'Use letters, numbers and dashes, at most 39.');
  return clean;
}

/** The name credited on the record. Asked for once, then remembered. */
export async function resolveHandle(ctx: Context, flag?: string): Promise<string> {
  const saved = ctx.store.config().handle;
  if (flag) {
    const handle = checkHandle(flag);
    if (!saved) ctx.store.saveConfig({ handle });
    return handle;
  }
  if (saved) return saved;
  if (!ctx.io.interactive) throw new CairnError('Cairn needs a name to credit.', 'Add --handle <name>. It is remembered for next time.');
  const handle = checkHandle(await ctx.io.ask('What name should the record credit?'));
  ctx.store.saveConfig({ handle });
  return handle;
}

export async function resolveTitle(ctx: Context, flag: string | undefined, prompt: string): Promise<string> {
  const title = flag ?? (ctx.io.interactive ? await ctx.io.ask(prompt) : '');
  if (!title.trim()) throw new CairnError('The record needs one line on what broke.', 'Add --title "what broke". Describe the problem, not the fix.');
  return title.trim();
}
