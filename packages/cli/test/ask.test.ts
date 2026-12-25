import { describe, expect, it } from 'vitest';
import { observe } from '../src/core/detector.js';
import { git } from '../src/core/git.js';
import { cli, code, publishedRepo, startRegistry } from './commands.js';
import { FIXED, sh, write } from './helpers.js';

describe('cairn ask', () => {
  it('previews, sends nothing, then posts exactly the approved preview', async () => {
    const registry = await startRegistry();
    const root = publishedRepo();
    const { call, checked } = cli(root, registry.url);

    const preview = await call('ask', '--title', 'add subtracts', '--handle', 'ada', '--', 'npm', 'test');
    expect(preview.code).toBe(0);
    expect(preview.text).toContain('Cairn takes two things. The chat stays with you.');
    expect(preview.text).toContain('Nothing has been sent.');
    expect(registry.asked).toEqual([]);
    expect(checked).toEqual([`https://github.com/example/demo@${git(root, ['rev-parse', 'HEAD'])}`]);

    // Work done after the preview must not slip into what was approved.
    write(root, { 'add.js': 'secret work\n' });
    const sent = await call('ask', '--approve', code(preview.text));
    expect(sent.text).toContain('Posted as add-subtracts-');
    expect(registry.asked).toHaveLength(1);
    expect(registry.asked[0]).toMatchObject({ before: null, capture: { title: 'add subtracts', check: { command: 'npm test' }, contributor: { handle: 'ada' } } });
    expect(JSON.stringify(registry.asked)).not.toContain('secret work');

    // An approval is spent once it is used.
    expect((await call('ask', '--approve', code(preview.text))).code).toBe(1);
  });

  it('includes and shows unpushed work, on top of the last public commit', async () => {
    const registry = await startRegistry();
    const root = publishedRepo();
    const pushed = git(root, ['rev-parse', 'HEAD']);
    write(root, { 'local.js': 'committed here only\n' });
    sh(root, 'git', 'add', '-A');
    sh(root, 'git', 'commit', '-qm', 'local');
    write(root, { 'draft.js': 'not committed\n' });
    const { call } = cli(root, registry.url, ['y']);
    const { text, code: exit } = await call('ask', '--title', 'broken', '--handle', 'ada', 'npm test');
    expect(exit).toBe(0);
    expect(text).toContain('+committed here only');
    expect(text).toContain('+not committed');
    expect(registry.asked[0]!.capture.repo.commit).toBe(pushed);
    expect(registry.asked[0]!.before).toContain('+not committed');
  });

  it('uses the last failing check it saw when none is given', async () => {
    const registry = await startRegistry();
    const root = publishedRepo();
    const { call, store } = cli(root, registry.url, ['y']);
    await observe(store, { harness: 'claude-code', session: 's', cwd: root, command: 'npm test', exit: 1, output: '' });
    expect((await call('ask', '--title', 'broken', '--handle', 'ada')).text).toContain('Posted as');
    expect(registry.asked[0]!.capture.check.command).toBe('npm test');
  });

  it('refuses a check that passes or never ran', async () => {
    const registry = await startRegistry();
    const { call } = cli(publishedRepo({ 'add.js': FIXED }), registry.url, ['y']);
    expect((await call('ask', '--title', 't', '--handle', 'a', 'npm test')).text).toContain('nothing to ask');
    expect((await call('ask', '--title', 't', '--handle', 'a', 'no-such-command')).text).toContain('did not run (exit 127)');
    expect(registry.asked).toEqual([]);
  });

  it('sends nothing when the person says no', async () => {
    const registry = await startRegistry();
    const { call } = cli(publishedRepo(), registry.url, ['n']);
    const { text, code: exit } = await call('ask', '--title', 't', '--handle', 'a', 'npm test');
    expect([exit, text]).toEqual([1, expect.stringContaining('Nothing was sent.')]);
    expect(registry.asked).toEqual([]);
  });
});
