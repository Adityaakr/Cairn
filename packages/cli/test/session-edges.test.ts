import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { observe } from '../src/core/detector.js';
import { claudeSession } from './claude.js';
import { BROKEN, FIXED, makeRepo, sh, tempDir, write } from './helpers.js';

describe('a Claude Code session, at the edges', () => {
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
