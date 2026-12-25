import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { publicUrl } from '../src/core/git.js';
import { changedFiles, diff, isPrivatePath, objectEnv, takeSnapshot } from '../src/core/snapshot.js';
import { git } from '../src/core/git.js';
import { Store } from '../src/core/store.js';
import { FIXED, makeRepo, sh, tempDir, write } from './helpers.js';

const list = (root: string, store: Store, tree: string) =>
  git(root, ['ls-tree', '-r', '--name-only', tree], { env: objectEnv(root, store) }).split('\n');

describe('takeSnapshot', () => {
  it('sees edits, new files and deletions, and leaves the repo untouched', () => {
    const root = makeRepo({ 'old.js': 'x\n' });
    const store = new Store(tempDir());
    write(root, { 'add.js': FIXED, 'new dir/ünï.js': 'y\n', 'staged.js': 's\n' });
    rmSync(join(root, 'old.js'));
    sh(root, 'git', 'add', 'staged.js');

    const before = {
      index: readFileSync(join(root, '.git/index')),
      status: sh(root, 'git', 'status', '--porcelain=v2'),
      objects: sh(root, 'git', 'count-objects', '-v'),
      refs: sh(root, 'git', 'for-each-ref'),
    };
    const snap = takeSnapshot(root, store)!;
    expect(readFileSync(join(root, '.git/index')).equals(before.index)).toBe(true);
    expect(sh(root, 'git', 'count-objects', '-v')).toBe(before.objects);
    expect(sh(root, 'git', 'for-each-ref')).toBe(before.refs);
    expect(sh(root, 'git', 'stash', 'list')).toBe('');
    expect(sh(root, 'git', 'status', '--porcelain=v2')).toBe(before.status);

    const files = list(root, store, snap.tree);
    expect(files).toContain('new dir/ünï.js');
    expect(files).toContain('staged.js');
    expect(files).not.toContain('old.js');
    expect(changedFiles(root, store, snap.head, snap.tree).map((f) => f.path).sort()).toEqual(
      ['add.js', 'new dir/ünï.js', 'old.js', 'staged.js'],
    );
  });

  it('sees a same-size edit made in the same second as the commit', () => {
    for (let i = 0; i < 5; i++) {
      const root = makeRepo();
      const store = new Store(tempDir());
      write(root, { 'add.js': FIXED });
      const snap = takeSnapshot(root, store)!;
      expect(changedFiles(root, store, snap.head, snap.tree).map((f) => f.path)).toEqual(['add.js']);
    }
  });

  it('writes a patch that rebuilds the tree exactly, binaries included', () => {
    const root = makeRepo();
    const store = new Store(tempDir());
    write(root, { 'add.js': 'no newline at end' });
    writeFileSync(join(root, 'icon.bin'), Buffer.from([0, 1, 2, 255, 0, 10]));
    const snap = takeSnapshot(root, store)!;
    const patch = diff(root, store, snap.head, snap.tree);

    const clone = tempDir();
    sh(clone, 'git', 'clone', '-q', root, 'c');
    writeFileSync(join(clone, 'p.patch'), patch);
    sh(join(clone, 'c'), 'git', 'apply', '--index', '../p.patch');
    expect(sh(join(clone, 'c'), 'git', 'write-tree').trim()).toBe(snap.tree);
  });

  it('keeps credentials, ignored files and large files out', () => {
    const root = makeRepo({ '.env.production': 'A=1\n' });
    const store = new Store(tempDir());
    write(root, {
      '.env': 'KEY=1\n', 'deploy.pem': 'x', '.env.example': 'KEY=\n', 'node_modules/a.js': 'x',
      '.env.production': 'A=changed\n', 'staged.key': 'x', 'big.txt': 'a'.repeat(3 * 1024 * 1024),
    });
    sh(root, 'git', 'add', 'staged.key');
    const snap = takeSnapshot(root, store)!;
    expect(changedFiles(root, store, snap.head, snap.tree).map((f) => f.path)).toEqual(['.env.example']);
    expect(snap.skipped).toEqual(['.env', '.env.production', 'big.txt', 'deploy.pem', 'staged.key']);
  });

  it('returns null before the first commit', () => {
    const root = tempDir();
    sh(root, 'git', 'init', '-q');
    expect(takeSnapshot(root, new Store(tempDir()))).toBeNull();
  });
});

describe('isPrivatePath', () => {
  it.each(['.env', 'a/.env.local', 'x.pem', 'id_rsa', '.npmrc', 'config/secrets.yml'])('%s', (p) => expect(isPrivatePath(p)).toBe(true));
  it.each(['.env.example', 'env.ts', 'keys.ts', 'src/secrets.ts', 'credentials.ts'])('%s is fine', (p) => expect(isPrivatePath(p)).toBe(false));
});

describe('publicUrl', () => {
  it.each([
    ['git@github.com:a/b.git', 'https://github.com/a/b'],
    ['https://user:token@github.com/a/b.git', 'https://github.com/a/b'],
    ['ssh://git@github.com:22/a/b', 'https://github.com/a/b'],
    ['https://GitHub.com/a/b/', 'https://github.com/a/b'],
  ])('%s', (from, to) => expect(publicUrl(from)).toBe(to));
  it.each(['/srv/git/a.git', '../b', 'file:///a/b', 'http://localhost/a/b'])('%s has none', (from) => expect(publicUrl(from)).toBeNull());
});
