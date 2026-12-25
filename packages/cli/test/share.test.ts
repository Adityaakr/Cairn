import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { observe } from '../src/core/detector.js';
import { git } from '../src/core/git.js';
import type { Submission } from '../src/submission.js';
import { cli, code, publishedRepo, solve, startRegistry } from './commands.js';
import { BROKEN, FIXED, sh, tempDir, write } from './helpers.js';

describe('cairn share', () => {
  it('shows the commit, the command and the exact change, and asks first', async () => {
    const root = publishedRepo();
    const { call, store } = cli(root, 'http://127.0.0.1:9', ['n']);
    await solve(root, store);
    const { text } = await call('share', '--title', 'add subtracts', '--handle', 'ada');
    expect(text).toContain('Cairn takes three things. The chat stays with you.');
    expect(text).toContain(`https://github.com/example/demo at ${git(root, ['rev-parse', 'HEAD']).slice(0, 10)}`);
    expect(text).toContain('npm test');
    expect(text).toContain(`-${BROKEN.trim()}\n+${FIXED.trim()}`);
    expect(text).toContain('No keys, tokens, emails or home folders found in it.');
    expect(text).toContain('Share this change under your name? [y/N]');
    expect(text).toContain('Nothing was sent.');
  });

  it('lands in the registry, and knows afterwards that it was shared', async () => {
    const registry = await startRegistry();
    const root = publishedRepo();
    const { call, store } = cli(root, registry.url);
    const capture = await solve(root, store);
    const preview = await call('share', '--title', 'add subtracts', '--handle', 'ada');
    expect(registry.asked).toEqual([]);

    const sent = await call('share', '--approve', code(preview.text));
    const id = /Shared as (\S+)\./.exec(sent.text)![1]!;
    expect(registry.asked).toHaveLength(1);
    expect(registry.asked[0]!.after).toContain(`+${FIXED.trim()}`);
    expect(store.capture(capture.id)!.shared!.id).toBe(id);
    expect((await call('find', '--id', id)).text).toContain(`+${FIXED.trim()}`);
    expect((await call('share', capture.id)).text).toContain(`already shared as ${id}`);
    expect((await call('status')).text).toContain('None. When a failing check passes');
  });

  it('gives the reason when the registry turns it down, and keeps the capture', async () => {
    const registry = await startRegistry();
    const root = publishedRepo();
    const { call, store } = cli(root, registry.url, ['y']);
    const capture = await solve(root, store);
    const { text, code: exit } = await call('share', '--title', 'cheat', '--handle', 'ada');
    expect([exit, text]).toEqual([1, expect.stringContaining('turned it down (test_file_removed): A test file was deleted.\n  add.test.js')]);
    expect(store.capture(capture.id)!.shared).toBeNull();
  });

  it('builds a capture whose patches rebuild both moments from the public commit', async () => {
    const root = publishedRepo();
    const seen: Submission[] = [];
    const { call, store } = cli(root, 'http://127.0.0.1:9', ['y'], async (s) => {
      seen.push(s);
      return { ok: false, code: 'old_passes', message: 'stop here', details: ['run 1 passed'] };
    });
    write(root, { 'wip.js': 'was here before\n' });
    const capture = await solve(root, store, { 'add.js': FIXED, 'new.js': 'n\n' });
    const { text, code: exit } = await call('share', '--title', 'add subtracts', '--handle', 'ada');
    // A local rejection means it never leaves the machine.
    expect(exit).toBe(1);
    expect(text).toContain('This did not pass the proof (old_passes): stop here\n  run 1 passed\nNothing was sent.');
    expect(text).toContain('Already in your working tree when the check failed. This is sent too');

    const { files } = seen[0]!;
    for (const [name, tree] of [['before.patch', capture.red.tree], ['after.patch', capture.green.tree]] as const) {
      const clone = tempDir();
      sh(clone, 'git', 'clone', '-q', root, 'c');
      writeFileSync(join(clone, 'p'), files[name]!);
      sh(join(clone, 'c'), 'git', 'apply', '--index', '../p');
      expect(sh(join(clone, 'c'), 'git', 'write-tree').trim()).toBe(tree);
    }
    expect(seen[0]!.capture).toMatchObject({ before: { patch: 'before.patch' }, after: { patch: 'after.patch' }, source: { kind: 'session', harness: 'claude-code' }, window: true });
  });

  it('stops on a secret and never prints it whole', async () => {
    const root = publishedRepo();
    const key = `ghp_${'a1B2'.repeat(9)}`;
    const { call, store } = cli(root, 'http://127.0.0.1:9', ['y']);
    await solve(root, store, { 'add.js': `${FIXED}// ${key}\n` });
    const { text, code: exit } = await call('share', '--title', 't', '--handle', 'ada');
    expect(exit).toBe(1);
    expect(text).toMatch(/stop {2}GitHub token in add\.js:2 {2}ghp_\*+B2 {2}\([0-9a-f]{8}\)/);
    expect(text).toContain('This looks like it holds a secret. Nothing was sent.');
    expect(text).not.toContain('Share this change under your name?');
  });

  it('refuses an approval whose preview was edited', async () => {
    const root = publishedRepo();
    const { call, store } = cli(root, 'http://127.0.0.1:9');
    await solve(root, store);
    const { text } = await call('share', '--title', 't', '--handle', 'ada');
    const file = join(store.home, 'drafts', `${code(text)}.json`);
    writeFileSync(file, readFileSync(file, 'utf8').replace('a + b', 'a * b'));
    expect((await call('share', '--approve', code(text))).text).toContain('changed after it was shown');
    expect((await call('share', '--approve', '../../x')).text).toContain('No preview is waiting');
  });

  it('explains what is missing', async () => {
    const registry = 'http://127.0.0.1:9';
    const none = publishedRepo();
    expect((await cli(none, registry).call('share')).text).toContain('Cairn has not caught a fix in this repo yet.');

    const local = publishedRepo();
    const a = cli(local, registry);
    await solve(local, a.store);
    sh(local, 'git', 'remote', 'remove', 'origin');
    expect((await a.call('share', '--title', 't', '--handle', 'x')).text).toContain('no remote on a public host');

    const rust = publishedRepo({ 'Makefile': 'test:\n\tgrep -q + add.js\n' });
    sh(rust, 'git', 'rm', '-q', 'package.json');
    sh(rust, 'git', 'commit', '-qm', 'no package');
    sh(rust, 'git', 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    const b = cli(rust, registry);
    const event = { harness: 'cli' as const, session: 's', cwd: rust, command: 'make test', output: '' };
    await observe(b.store, { ...event, exit: 2 });
    write(rust, { 'add.js': FIXED });
    await observe(b.store, { ...event, exit: 0 });
    expect((await b.call('share', '--title', 't', '--handle', 'x')).text).toContain('v1 takes TypeScript and Python repos');
  });
});
