import { closeSync, openSync, readSync, statSync } from 'node:fs';
import type { Meter } from '../core/detector.js';

const MAX_BYTES = 128 * 1024 * 1024;

interface Entry {
  type?: string;
  isMeta?: boolean;
  isSidechain?: boolean;
  turnOrigin?: string;
  promptId?: string;
  uuid?: string;
  message?: { id?: string; content?: unknown; usage?: Record<string, unknown> };
}

function readFrom(path: string, offset: number): string {
  const size = statSync(path).size;
  const start = Math.max(offset, size - MAX_BYTES, 0);
  const buffer = Buffer.alloc(Math.max(size - start, 0));
  const file = openSync(path, 'r');
  try {
    let read = 0;
    while (read < buffer.length) {
      const n = readSync(file, buffer, read, buffer.length - read, start + read);
      if (n === 0) break;
      read += n;
    }
    return buffer.toString('utf8', 0, read);
  } finally {
    closeSync(file);
  }
}

function isPersonWriting(entry: Entry): boolean {
  if (entry.type !== 'user' || entry.isMeta || entry.isSidechain) return false;
  if (entry.turnOrigin && entry.turnOrigin !== 'human') return false;
  const content = entry.message?.content;
  const text = typeof content === 'string' ? content : Array.isArray(content) ? content.find((b) => b?.type === 'text')?.text : null;
  if (Array.isArray(content) && content.some((b) => b?.type === 'tool_result')) return false;
  // Harness notices are stored as user turns wrapped in a tag.
  return typeof text === 'string' && text.trim() !== '' && !/^\s*(<[a-z-]+>|\[Request interrupted)/.test(text);
}

/**
 * Counts work in a Claude Code transcript between two points. It keeps the
 * counts and drops the words: no text from the chat is stored or returned.
 */
export function transcriptMeter(path: string | undefined): Meter | undefined {
  if (!path) return undefined;
  return {
    mark: () => {
      try {
        return statSync(path).size;
      } catch {
        return null;
      }
    },
    since: (mark) => {
      const none = { tool_calls: null, nudges: null, dollars: null, tokens: null };
      if (typeof mark !== 'number') return none;
      let text: string;
      try {
        text = readFrom(path, mark);
      } catch {
        return none;
      }
      const tools = new Set<string>();
      const prompts = new Set<string>();
      const usage = new Map<string, number>();
      for (const line of text.split('\n')) {
        let entry: Entry;
        try {
          entry = JSON.parse(line) as Entry;
        } catch {
          continue;
        }
        if (isPersonWriting(entry)) prompts.add(entry.promptId ?? entry.uuid ?? line);
        if (entry.type !== 'assistant' || !entry.message) continue;
        if (Array.isArray(entry.message.content)) {
          for (const block of entry.message.content) if (block?.type === 'tool_use') tools.add(block.id);
        }
        // One reply is written as several lines that repeat the same usage.
        const u = entry.message.usage;
        if (u && entry.message.id) {
          const n = (name: string) => (typeof u[name] === 'number' ? (u[name] as number) : 0);
          usage.set(
            entry.message.id,
            n('input_tokens') + n('output_tokens') + n('cache_creation_input_tokens') + n('cache_read_input_tokens'),
          );
        }
      }
      return {
        tool_calls: tools.size,
        nudges: prompts.size,
        dollars: null,
        tokens: [...usage.values()].reduce((a, b) => a + b, 0),
      };
    },
  };
}
