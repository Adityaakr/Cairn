/**
 * Shared by the session tests, which play whole agent sessions against a real repo. Every check really runs, and
 * each result goes through the built Claude Code hook as its own process, with
 * the same JSON the harness sends.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { afterAll, beforeAll, expect } from 'vitest';
import { outputs } from '../build.mjs';
import { Store } from '../src/core/store.js';
import { run, tempDir } from './helpers.js';

const plugins = fileURLToPath(new URL(`../node_modules/.cache/cairn-session-${process.pid}-${process.env.VITEST_POOL_ID ?? 0}`, import.meta.url));
beforeAll(async () => {
  await Promise.all(outputs(plugins).map((options) => build(options)));
});
afterAll(() => rmSync(plugins, { recursive: true, force: true }));

export const CHAT = 'please fix the adder, my password is hunter2';

export function claudeSession(cwd: string, home = tempDir(), id = 'session-1') {
  const transcript = join(tempDir(), 'transcript.jsonl');
  let n = 0;
  const say = (entry: object) => appendFileSync(transcript, `${JSON.stringify(entry)}\n`);
  const person = (text: string) => say({ type: 'user', promptId: `p${n++}`, message: { role: 'user', content: text } });
  const reply = () =>
    say({
      type: 'assistant',
      message: { id: `m${n}`, usage: { input_tokens: 100, output_tokens: 10 }, content: [{ type: 'tool_use', id: `t${n++}`, name: 'Bash', input: {} }] },
    });
  person(CHAT);

  const hook = (payload: object): string => {
    const result = spawnSync('node', [join(plugins, 'claude-code/dist/hook.mjs')], {
      input: JSON.stringify({ session_id: id, transcript_path: transcript, cwd, tool_name: 'Bash', ...payload }),
      encoding: 'utf8',
      env: { ...process.env, CAIRN_HOME: home },
    });
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    return result.stdout;
  };
  const bash = (command: string): string => {
    reply();
    const { exit, output } = run(cwd, command);
    return exit === 0
      ? hook({ hook_event_name: 'PostToolUse', tool_input: { command }, tool_response: { stdout: output, stderr: '', interrupted: false } })
      : hook({ hook_event_name: 'PostToolUseFailure', tool_input: { command }, error: `Exit code ${exit}\n${output}` });
  };
  return { bash, hook, person, reply, store: new Store(home), home };
}

export function everythingIn(dir: string): string {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((p) => join(dir, p))
    .filter((p) => statSync(p).isFile())
    .map((p) => readFileSync(p, 'latin1'))
    .join('\n');
}
