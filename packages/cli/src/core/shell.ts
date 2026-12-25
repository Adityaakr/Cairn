/**
 * A small reader for the shell lines agents write. It splits a command into
 * simple commands and the operators between them, so Cairn can tell which part
 * was the check and whether the exit code it saw belongs to that part.
 *
 * It never runs anything. When a line uses grammar it does not follow (loops,
 * heredocs, functions) it returns null and Cairn ignores the command.
 */

export type Operator = '&&' | '||' | ';' | '|' | '&';

export interface Segment {
  /** Words with quotes removed, used to recognise the tool. */
  words: string[];
  /** The same words as typed, without redirections, used to rerun the check. */
  text: string;
  /** Operator that follows this segment, or null at the end of the line. */
  next: Operator | null;
}

const KEYWORDS = new Set([
  'if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'until', 'do', 'done',
  'case', 'esac', 'function', 'select', '{', '}', '[[', '((',
]);

/** Returns the index just past a balanced `$(` or `(` group, or -1. */
function skipParens(src: string, open: number): number {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') i++;
    else if (c === "'") {
      i = src.indexOf("'", i + 1);
      if (i < 0) return -1;
    } else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i + 1;
  }
  return -1;
}

function unwrapSubshell(src: string): string {
  const trimmed = src.trim();
  if (!trimmed.startsWith('(') || trimmed.startsWith('((')) return trimmed;
  return skipParens(trimmed, 0) === trimmed.length ? trimmed.slice(1, -1).trim() : trimmed;
}

export function parseShell(command: string): Segment[] | null {
  const src = unwrapSubshell(command.replace(/\\\r?\n/g, ' '));
  const segments: Segment[] = [];
  let words: string[] = [];
  let raw: string[] = [];
  let word = '';
  let rawWord = '';
  let started = false;
  /** Set after a redirection operator: the next word is its target. */
  let dropWord = false;

  const endWord = () => {
    if (started) {
      if (dropWord) dropWord = false;
      else {
        words.push(word);
        raw.push(rawWord);
      }
    }
    word = '';
    rawWord = '';
    started = false;
  };
  const endSegment = (op: Operator | null) => {
    endWord();
    if (words.length > 0) segments.push({ words, text: raw.join(' '), next: op });
    words = [];
    raw = [];
  };
  const take = (text: string, value = text) => {
    word += value;
    rawWord += text;
    started = true;
  };

  for (let i = 0; i < src.length; ) {
    const c = src[i]!;
    const two = src.slice(i, i + 2);

    if (c === '\\') {
      take(src.slice(i, i + 2), src[i + 1] ?? '');
      i += 2;
    } else if (c === "'") {
      const end = src.indexOf("'", i + 1);
      if (end < 0) return null;
      take(src.slice(i, end + 1), src.slice(i + 1, end));
      i = end + 1;
    } else if (c === '"') {
      let j = i + 1;
      let value = '';
      while (j < src.length && src[j] !== '"') {
        if (src[j] === '\\' && j + 1 < src.length) {
          value += src[j + 1];
          j += 2;
        } else if (src.startsWith('$(', j)) {
          const end = skipParens(src, j + 1);
          if (end < 0) return null;
          value += src.slice(j, end);
          j = end;
        } else value += src[j++];
      }
      if (j >= src.length) return null;
      take(src.slice(i, j + 1), value);
      i = j + 1;
    } else if (c === '`') {
      const end = src.indexOf('`', i + 1);
      if (end < 0) return null;
      take(src.slice(i, end + 1));
      i = end + 1;
    } else if (two === '$(') {
      const end = skipParens(src, i + 1);
      if (end < 0) return null;
      take(src.slice(i, end));
      i = end;
    } else if (two === '${') {
      const end = src.indexOf('}', i);
      if (end < 0) return null;
      take(src.slice(i, end + 1));
      i = end + 1;
    } else if (c === '#' && !started) {
      const end = src.indexOf('\n', i);
      i = end < 0 ? src.length : end;
    } else if (two === '<<') {
      return null;
    } else if (two === '&>' || c === '>' || c === '<') {
      // A bare number glued to the operator is a file descriptor, not a word.
      if (started && /^\d+$/.test(rawWord)) {
        word = '';
        rawWord = '';
        started = false;
      } else endWord();
      const op = /^(&>>|&>|>>|>&|>\||>|<&|<)/.exec(src.slice(i))![0];
      i += op.length;
      dropWord = true;
    } else if (two === '&&' || two === '||') {
      endSegment(two);
      i += 2;
    } else if (two === '|&') {
      endSegment('|');
      i += 2;
    } else if (c === '|' || c === ';' || c === '&') {
      if (two === ';;') return null;
      endSegment(c);
      i++;
    } else if (c === '\n') {
      endSegment(';');
      i++;
    } else if (c === '(' || c === ')') {
      return null;
    } else if (/\s/.test(c)) {
      endWord();
      i++;
    } else {
      take(c);
      i++;
    }
  }
  endSegment(null);

  const last = segments.at(-1);
  if (last && last.next === ';') last.next = null;
  if (segments.some((s) => KEYWORDS.has(s.words[0]!))) return null;
  return segments;
}
