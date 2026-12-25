/**
 * Plays whole agent sessions against a real repo. Every check really runs, and
 * each result goes through the built Claude Code hook as its own process, with
 * the same JSON the harness sends.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { beforeAll, describe, expect, it } from 'vitest';
import { outputs } from '../build.mjs';
import { Store } from '../src/core/store.js';
import { Cairn } from '../src/hooks/opencode.js';
import { BROKEN, FIXED, makeRepo, run, sh, tempDir, write } from './helpers.js';

const plugins = fileURLToPath(new URL('../node_modules/.cache/cairn-plugins', import.meta.url));
const committed = fileURLToPath(new URL('../../../plugins', import.meta.url));
beforeAll(async () => {
  await Promise.all(outputs(plugins).map((options) => build(options)));
});

const CHAT = 'please fix the adder, my password is hunter2';

function claudeSession(cwd: string, home = tempDir(), id = 'session-1') {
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

function everythingIn(dir: string): string {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((p) => join(dir, p))
    .filter((p) => statSync(p).isFile())
    .map((p) => readFileSync(p, 'latin1'))
    .join('\n');
}

describe('a Claude Code session', () => {
  it('captures the fix when the same check goes from failing to passing', () => {
    const root = makeRepo();
    const s = claudeSession(root);

    expect(s.bash('npm test 2>&1')).toBe('');
    expect(s.store.captures()).toEqual([]);
    s.reply();
    write(root, { 'add.js': 'export const add = (a, b) => a * b;\n' });
    expect(s.bash('npm test')).toBe('');
    s.person('still broken, look at the operator');
    write(root, { 'add.js': FIXED });
    const reply = JSON.parse(s.bash('npm test')) as { systemMessage: string };

    expect(reply.systemMessage).toContain('`npm test` was failing and now passes (1 file changed, 3 tool calls)');
    expect(reply.systemMessage).toContain('Your agent solved it. Put your name on it: run `cairn share`');

    const [capture] = s.store.captures();
    expect(capture).toMatchObject({
      check: { command: 'npm test', kind: 'test', dir: '.' },
      repo_url: 'https://github.com/example/demo',
      red: { exit: 1, source: 'exit-code' },
      green: { exit: 0, source: 'exit-code' },
      failures: 2,
      harness: 'claude-code',
      difficulty: { tool_calls: 3, nudges: 1, tokens: 330, dollars: null },
      files: [{ path: 'add.js', added: 1, removed: 1 }],
      shared: null,
    });
    // The red side is the first failure, so the change is the whole fix.
    const change = s.store.patch(capture!.id, 'change').toString();
    expect(change).toContain(`-${BROKEN.trim()}`);
    expect(change).toContain(`+${FIXED.trim()}`);
  });

  it('keeps no word of the chat and no command output', () => {
    const root = makeRepo();
    const s = claudeSession(root);
    s.bash('npm test');
    write(root, { 'add.js': FIXED });
    s.person(CHAT);
    s.bash('npm test');
    const kept = everythingIn(s.home);
    expect(kept).toContain('npm test');
    expect(kept).not.toContain('hunter2');
    expect(kept).not.toContain('AssertionError');
  });

  it('writes files only the owner can read', () => {
    const root = makeRepo();
    const s = claudeSession(root);
    s.bash('npm test');
    write(root, { 'add.js': FIXED });
    s.bash('npm test');
    const id = s.store.captures()[0]!.id;
    expect(statSync(s.home).mode & 0o077).toBe(0);
    expect(statSync(join(s.home, 'captures', id, 'capture.json')).mode & 0o077).toBe(0);
  });

  it('stays quiet when nothing changed, when another check passes, and when a check never failed', () => {
    const root = makeRepo({ 'flag.cjs': "process.exit(require('fs').existsSync(process.env.FLAG) ? 0 : 1)\n" });
    const s = claudeSession(root);
    expect(s.bash('node --test')).toBe('');
    write(root, { 'add.js': FIXED });
    expect(s.bash('npm test')).toBe('');
    expect(s.store.captures()).toEqual([]);

    // Same tree on both sides: the environment moved, not the code.
    const flag = join(tempDir(), 'flag');
    write(root, { 'package.json': '{"scripts":{"check":"node flag.cjs"}}\n' });
    expect(s.bash(`FLAG=${flag} npm run check`)).toBe('');
    write(join(flag, '..'), { flag: '' });
    expect(s.bash(`FLAG=${flag} npm run check`)).toBe('');
    expect(s.store.captures()).toEqual([]);
  });

  it('follows a check into a subdirectory, whichever cwd the harness reports', () => {
    const root = makeRepo({ 'sub/package.json': '{"type":"module","scripts":{"test":"node --test"}}\n', 'sub/x.test.js': 'import "./x.js";\n', 'sub/x.js': 'throw 1;\n' });
    const s = claudeSession(root);
    s.bash('cd sub && npm test');
    write(root, { 'sub/x.js': '\n' });
    // Same command, reported from inside the directory it moved to.
    const out = s.hook({ hook_event_name: 'PostToolUse', cwd: join(root, 'sub'), tool_input: { command: 'cd sub && npm test' }, tool_response: { stdout: '', stderr: '' } });
    expect(out).toContain('was failing and now passes');
    expect(s.store.captures()[0]!.check).toEqual({ command: 'npm test', kind: 'test', dir: 'sub' });
  });

  it('spans a commit made between the two runs', () => {
    const root = makeRepo();
    const s = claudeSession(root);
    s.bash('npm test');
    write(root, { 'add.js': FIXED });
    sh(root, 'git', 'commit', '-qam', 'fix');
    expect(s.bash('npm test')).toContain('cairn share');
    const [capture] = s.store.captures();
    expect(capture!.green.head).not.toBe(capture!.red.head);
    expect(s.store.patch(capture!.id, 'green').toString()).toContain(`+${FIXED.trim()}`);
  });

  it('offers a check once per session but captures it every time', () => {
    const root = makeRepo();
    const s = claudeSession(root);
    s.bash('npm test');
    write(root, { 'add.js': FIXED });
    expect(s.bash('npm test')).not.toBe('');
    write(root, { 'add.js': BROKEN });
    s.bash('npm test');
    write(root, { 'add.js': `// better\n${FIXED}` });
    expect(s.bash('npm test')).toBe('');
    expect(s.store.captures()).toHaveLength(2);
  });

  it('captures once when hooks for the same pass run side by side', async () => {
    const root = makeRepo();
    const s = claudeSession(root);
    s.bash('npm test');
    write(root, { 'add.js': FIXED });
    const { observe } = await import('../src/core/detector.js');
    const event = { harness: 'claude-code' as const, session: 'session-1', cwd: root, command: 'npm test', exit: 0, output: '' };
    const all = await Promise.all([observe(s.store, event), observe(s.store, event)]);
    expect(all.flat()).toHaveLength(1);
  });

  it('ignores background, interrupted, timed out and malformed calls', () => {
    const root = makeRepo();
    const s = claudeSession(root);
    s.hook({ hook_event_name: 'PostToolUseFailure', tool_input: { command: 'npm test' }, error: 'Exit code 143\nCommand timed out after 2m 0s' });
    s.hook({ hook_event_name: 'PostToolUseFailure', tool_input: { command: 'npm test' }, error: 'spawn failed' });
    s.hook({ hook_event_name: 'PostToolUseFailure', tool_input: { command: 'npm test' }, error: 'Exit code 1\n', is_interrupt: true });
    s.hook({ hook_event_name: 'PostToolUse', tool_input: { command: 'npm test', run_in_background: true }, tool_response: { backgroundTaskId: 'b1' } });
    s.hook({ tool_input: null });
    expect(s.store.state(root).reds).toEqual({});
  });

  it('does nothing when paused', () => {
    const root = makeRepo();
    const s = claudeSession(root);
    s.store.saveConfig({ paused: true });
    s.bash('npm test');
    expect(existsSync(join(s.home, 'state'))).toBe(false);
  });

  it('survives a broken store without disturbing the agent', () => {
    const root = makeRepo();
    const home = tempDir();
    write(home, { objects: 'a file where a folder should be' });
    expect(claudeSession(root, home).bash('npm test')).toBe('');
    expect(readFileSync(join(home, 'errors.log'), 'utf8')).toContain('claude-code hook');
  });
});

describe('an opencode session', () => {
  it('captures the same moment with the cost opencode reports', async () => {
    const root = makeRepo();
    const home = tempDir();
    process.env.CAIRN_HOME = home;
    const toasts: string[] = [];
    const later = Date.now() + 60_000;
    try {
      const hooks = await Cairn({
        directory: root,
        client: {
          session: {
            messages: async () => ({
              data: [
                { info: { role: 'user', time: { created: 1 } }, parts: [{ type: 'text' }] },
                { info: { role: 'user', time: { created: later } }, parts: [{ type: 'text' }] },
                {
                  info: { role: 'assistant', time: { created: later }, cost: 0.0125, tokens: { input: 5, output: 5, reasoning: 0, cache: { read: 90, write: 0 } } },
                  parts: [{ type: 'tool', state: { time: { start: later } } }, { type: 'tool', state: { time: { start: later } } }],
                },
              ],
            }),
          },
          tui: { showToast: async ({ body }) => toasts.push(body.message) },
        },
      });
      const bash = async (command: string) => {
        const { exit, output } = run(root, command);
        await hooks['tool.execute.after']({ tool: 'bash', sessionID: 'ses_1', args: { command } }, { output, metadata: { exit, output } });
      };
      await bash('npm test');
      write(root, { 'add.js': FIXED });
      await bash('npm test');
    } finally {
      delete process.env.CAIRN_HOME;
    }
    expect(toasts).toEqual([expect.stringContaining('`npm test` was failing and now passes (1 file changed, 2 tool calls)')]);
    expect(new Store(home).captures()[0]).toMatchObject({
      harness: 'opencode',
      difficulty: { tool_calls: 2, nudges: 1, dollars: 0.0125, tokens: 100 },
    });
  });
});

describe('the committed plugins', () => {
  it.each(['claude-code/dist/hook.mjs', 'opencode/cairn.js'])('%s matches its source', (file) => {
    expect(readFileSync(join(committed, file), 'utf8') === readFileSync(join(plugins, file), 'utf8')).toBe(true);
  });
});
