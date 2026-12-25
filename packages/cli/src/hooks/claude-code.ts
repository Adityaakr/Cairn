import { readFileSync } from 'node:fs';
import { observe, offerLine, type ShellEvent } from '../core/detector.js';
import { Store } from '../core/store.js';
import { transcriptMeter } from './transcript.js';

interface HookInput {
  hook_event_name?: string;
  session_id?: string;
  transcript_path?: string;
  cwd?: string;
  tool_name?: string;
  tool_input?: { command?: string; run_in_background?: boolean };
  tool_response?: unknown;
  error?: string;
  is_interrupt?: boolean;
}

/** Turns a hook payload into a shell event, or null when the result is not known. */
export function toEvent(input: HookInput): ShellEvent | null {
  const command = input.tool_input?.command;
  if (input.tool_name !== 'Bash' || !command || !input.cwd || !input.session_id) return null;
  if (input.tool_input?.run_in_background || input.is_interrupt) return null;
  const base = { harness: 'claude-code' as const, session: input.session_id, cwd: input.cwd, command };

  // A failed call arrives as text whose first line is `Exit code N`.
  const failure =
    input.hook_event_name === 'PostToolUseFailure' ? (input.error ?? '') : typeof input.tool_response === 'string' ? input.tool_response : null;
  if (failure !== null) {
    const code = /^(?:Error: )?Exit code (\d+)/.exec(failure);
    if (!code || /^Command timed out after /m.test(failure)) return null;
    return { ...base, exit: Number(code[1]), output: failure.slice(code[0].length) };
  }
  if (input.hook_event_name !== 'PostToolUse') return null;
  const response = (input.tool_response ?? {}) as { stdout?: string; stderr?: string; interrupted?: boolean; backgroundTaskId?: string };
  if (response.interrupted || response.backgroundTaskId) return null;
  return { ...base, exit: 0, output: `${response.stdout ?? ''}\n${response.stderr ?? ''}` };
}

export async function handle(input: HookInput, store = new Store()): Promise<string | null> {
  const event = toEvent(input);
  if (!event || process.env.CAIRN_DISABLE === '1' || store.config().paused) return null;
  const transitions = await observe(store, event, transcriptMeter(input.transcript_path));
  const lines = transitions.filter((t) => t.offer).map((t) => offerLine(t.capture));
  return lines.length > 0 ? JSON.stringify({ systemMessage: lines.join('\n') }) : null;
}

/** Runs as a hook. Whatever happens it exits 0, so it can never get in the agent's way. */
export async function main(): Promise<void> {
  try {
    const reply = await handle(JSON.parse(readFileSync(0, 'utf8')) as HookInput);
    if (reply) process.stdout.write(reply);
  } catch (error) {
    new Store().logError('claude-code hook', error);
  }
}
