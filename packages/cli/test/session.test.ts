import { statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHAT, claudeSession, everythingIn } from './claude.js';
import { BROKEN, FIXED, makeRepo, tempDir, write } from './helpers.js';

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
});
