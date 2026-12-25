import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs, type ParseArgsConfig } from 'node:util';
import { answer } from './commands/answer.js';
import { ask } from './commands/ask.js';
import { find } from './commands/find.js';
import { init } from './commands/init.js';
import { share } from './commands/share.js';
import { status } from './commands/status.js';
import { registryUrl, type Context } from './context.js';
import { Store } from './core/store.js';
import { loadProver } from './engine.js';
import { Registry } from './registry.js';
import { checkPublic, readPackageVersion } from './submission.js';
import { CairnError, clean, paint, terminal, type IO } from './ui.js';

const HELP = `Cairn turns the fix your agent just found into a public record anyone can run.

  cairn init                   Add the plugin to Claude Code and opencode
  cairn share [id]             Share the last fix it caught
  cairn ask [-- <command>]     Stuck? Post the failing test
  cairn answer <id>            Send a change that solves an open record
  cairn find <words>           Look for a fix that already passed its check
  cairn status                 See what is on, failing and waiting

Share, ask and answer
  --title <text>       One line on what broke
  --details <text>     More about the problem, in your words
  --handle <name>      Who gets the credit, remembered for next time
  --approve <code>     Send exactly the preview that has this code
  --allow <mark>       Send even though this match looks like a secret
  --open               Share: open the runnable task now, not after 90 days
  --list               Share: show every fix caught on this machine
  --patch <file>       Answer: the change, as a git diff. It also reads from a pipe
  --harness <name>     Answer: what you solved it in, such as claude-code or openhands
                       (or set CAIRN_HARNESS)
  --model <name>       Answer: the model it ran
  --note <text>        Answer: anything a reader should know

Find
  --id <record>        Read one record
  --lang <name>        typescript or python
  --repo <owner/name>  Only this repo
  --all                Include open records
  --limit <n>          How many matches, 5 by default

Init
  --harness <name>     claude-code or opencode, instead of all it finds
  --remove             Take the plugin out again

Everywhere
  --registry <url>     Use another registry (or set CAIRN_REGISTRY)
  --json               Find and status: print JSON

Nothing leaves your machine until you approve the exact change.`;

const text = { type: 'string' } as const;
const flag = { type: 'boolean' } as const;
const many = { type: 'string', multiple: true } as const;
const common = { registry: text, help: { type: 'boolean', short: 'h' } } as const;
const record = { title: text, details: text, handle: text, approve: text, allow: many } as const;
const OPTIONS = {
  init: { ...common, harness: many, handle: text, remove: flag },
  share: { ...common, ...record, open: flag, list: flag },
  ask: { ...common, ...record },
  answer: { ...common, handle: text, approve: text, allow: many, patch: text, harness: text, model: text, note: text },
  find: { ...common, id: text, lang: text, repo: text, all: flag, limit: text, json: flag },
  status: { ...common, json: flag },
} satisfies Record<string, ParseArgsConfig['options']>;

function parse<T extends keyof typeof OPTIONS>(name: T, args: string[]) {
  try {
    return parseArgs({ args, options: OPTIONS[name], allowPositionals: true });
  } catch (error) {
    throw new CairnError((error as Error).message.split('. ')[0]!, 'See `cairn --help`.');
  }
}

function readPatch(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    throw new CairnError(`Cairn could not read ${file}.`);
  }
}

async function readPipe(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

export interface Overrides {
  io?: IO;
  store?: Store;
  cwd?: string;
  checkPublic?: Context['checkPublic'];
  prove?: Context['prove'];
}

export async function run(argv: string[], overrides: Overrides = {}): Promise<number> {
  const io = overrides.io ?? terminal();
  const c = paint(io);
  const [name, ...rest] = argv;
  try {
    if (!name || name === 'help' || name === '--help' || name === '-h' || rest.includes('--help')) {
      io.out(HELP);
      return 0;
    }
    if (name === '--version' || name === '-v') {
      io.out(readPackageVersion());
      return 0;
    }
    if (!Object.hasOwn(OPTIONS, name)) throw new CairnError(`There is no \`cairn ${name}\`.`, 'See `cairn --help`.');

    // Everything after `--` is the check to ask about, kept as it was typed.
    const dashes = rest.indexOf('--');
    const after = dashes === -1 ? [] : rest.slice(dashes + 1);
    const args = dashes === -1 ? rest : rest.slice(0, dashes);

    const store = overrides.store ?? new Store();
    const context = async (registry?: string): Promise<Context> => ({
      io,
      store,
      cwd: overrides.cwd ?? process.cwd(),
      registry: new Registry(registryUrl(store, registry)),
      checkPublic: overrides.checkPublic ?? checkPublic,
      prove: overrides.prove !== undefined ? overrides.prove : await loadProver(store, (line) => io.out(c.dim(`  ${clean(line)}`))),
    });

    if (name === 'init') {
      const { values } = parse('init', args);
      await init(await context(values.registry), values);
    } else if (name === 'share') {
      const { values, positionals } = parse('share', args);
      await share(await context(values.registry), { ...values, id: positionals[0] });
    } else if (name === 'ask') {
      const { values, positionals } = parse('ask', args);
      const words = after.length > 0 ? after : positionals;
      await ask(await context(values.registry), { ...values, command: words.length === 1 ? words[0] : words.map(quote).join(' ') });
    } else if (name === 'answer') {
      const { values, positionals } = parse('answer', args);
      const piped = values.patch === '-' || (!values.patch && !values.approve && !process.stdin.isTTY);
      const file = values.patch && values.patch !== '-' ? resolve(overrides.cwd ?? process.cwd(), values.patch) : null;
      await answer(await context(values.registry), { ...values, id: positionals[0], patch: file ? readPatch(file) : piped ? await readPipe() : '' });
    } else if (name === 'find') {
      const { values, positionals } = parse('find', args);
      const words = [...positionals, ...after].join(' ');
      const query = words && words !== '-' ? words : !values.id && !process.stdin.isTTY ? await readPipe() : '';
      const limit = values.limit === undefined ? undefined : Number(values.limit);
      if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) throw new CairnError('--limit takes a whole number.');
      await find(await context(values.registry), { query, id: values.id, language: values.lang, repo: values.repo, all: values.all, limit, json: values.json });
    } else {
      const { values } = parse('status', args);
      await status(await context(values.registry), values);
    }
    return 0;
  } catch (error) {
    if (!(error instanceof CairnError)) throw error;
    io.err(c.red(error.message));
    if (error.hint) io.err(error.hint);
    return 1;
  }
}

function quote(word: string): string {
  return /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
}
