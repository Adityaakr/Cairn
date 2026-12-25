import { createInterface } from 'node:readline/promises';

/** An expected problem, shown to the person as one plain message. */
export class CairnError extends Error {
  constructor(message: string, readonly hint?: string) {
    super(message);
  }
}

export interface IO {
  out(text: string): void;
  err(text: string): void;
  /** True when a person can answer questions. */
  interactive: boolean;
  color: boolean;
  ask(question: string, fallback?: string): Promise<string>;
}

export function terminal(): IO {
  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  return {
    out: (text) => void process.stdout.write(`${text}\n`),
    err: (text) => void process.stderr.write(`${text}\n`),
    interactive,
    color: process.env.FORCE_COLOR ? process.env.FORCE_COLOR !== '0' : interactive && !process.env.NO_COLOR && process.env.TERM !== 'dumb',
    ask: async (question, fallback) => {
      const lines = createInterface({ input: process.stdin, output: process.stdout });
      try {
        const answer = (await lines.question(fallback ? `${question} (${fallback}) ` : `${question} `)).trim();
        return answer || fallback || '';
      } finally {
        lines.close();
      }
    },
  };
}

export function paint(io: Pick<IO, 'color'>) {
  const wrap = (open: number, close: number) => (text: string) => (io.color ? `\u001b[${open}m${text}\u001b[${close}m` : text);
  return { bold: wrap(1, 22), dim: wrap(2, 22), red: wrap(31, 39), green: wrap(32, 39), yellow: wrap(33, 39), cyan: wrap(36, 39) };
}

/**
 * Makes text from anywhere else safe to print. Escape sequences could move the
 * cursor or hide lines, and bidirectional marks can make code read as
 * something it is not, so both are shown instead of obeyed.
 */
export function clean(text: string): string {
  return (
    text
      .replace(/\r\n/g, '\n')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, (c) => `<U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}>`)
  );
}

export function oneLine(text: string): string {
  return clean(text.replace(/\s+/g, ' ').trim());
}

export function renderDiff(io: Pick<IO, 'color'>, patch: string, maxLines = Infinity): string {
  const c = paint(io);
  const lines = clean(patch).replace(/\n$/, '').split('\n');
  const shown = lines.slice(0, maxLines).map((line) => {
    if (/^(diff --git|index |new file|deleted file|old mode|new mode|similarity|GIT binary)/.test(line)) return c.dim(line);
    if (/^(---|\+\+\+) /.test(line)) return c.bold(line);
    if (line.startsWith('@@')) return c.cyan(line);
    if (line.startsWith('+')) return c.green(line);
    if (line.startsWith('-')) return c.red(line);
    return line;
  });
  if (lines.length > shown.length) shown.push(c.dim(`... ${lines.length - shown.length} more lines`));
  return shown.join('\n');
}

export function ago(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'just now';
  const [n, unit] = minutes < 60 ? [minutes, 'minute'] : minutes < 1440 ? [Math.round(minutes / 60), 'hour'] : [Math.round(minutes / 1440), 'day'];
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}

export function plural(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}
