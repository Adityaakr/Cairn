import { copyFileSync, existsSync, lstatSync, rmSync, statSync, utimesSync } from 'node:fs';
import { basename, isAbsolute, join } from 'node:path';
import { git, gitBuffer, tryGit } from './git.js';
import type { FileChange, Store } from './store.js';

export interface Snapshot {
  head: string;
  tree: string;
  skipped: string[];
}

const MAX_FILE_BYTES = 2 * 1024 * 1024;
/** More untracked files than this means something is missing from .gitignore. */
const MAX_UNTRACKED = 2_000;

/** Files that usually hold credentials. They never enter a snapshot. */
export function isPrivatePath(path: string): boolean {
  const name = basename(path).toLowerCase();
  if (/^\.env(\.|$)/.test(name)) return !/\.(example|sample|template|defaults?|dist)$/.test(name);
  return (
    /\.(pem|key|p12|pfx|jks|keystore|kdbx|ovpn)$/.test(name) ||
    /^id_(rsa|dsa|ecdsa|ed25519)$/.test(name) ||
    /^(\.npmrc|\.pypirc|\.netrc|\.git-credentials|\.htpasswd|credentials|credentials\.json|service-account.*\.json|secrets?\.(json|ya?ml|toml))$/.test(name)
  );
}

function split(raw: string): string[] {
  return raw.split('\0').filter(Boolean);
}

const known = new Map<string, { index: string; objects: string }>();

/** Where git keeps this worktree's index and objects. Asked for once per process. */
function gitPaths(root: string): { index: string; objects: string } {
  let paths = known.get(root);
  if (!paths) {
    const [index, objects] = git(root, ['rev-parse', '--git-path', 'index', '--git-path', 'objects'])
      .split('\n')
      .map((path) => (isAbsolute(path) ? path : join(root, path)));
    paths = { index: index!, objects: objects! };
    known.set(root, paths);
  }
  return paths;
}

/** Environment that lets git read snapshot objects next to the repo's own. */
export function objectEnv(root: string, store: Store): Record<string, string> {
  return { GIT_OBJECT_DIRECTORY: store.objects(root), GIT_ALTERNATE_OBJECT_DIRECTORIES: gitPaths(root).objects };
}

/**
 * Writes the whole working tree, untracked files included, as a git tree.
 *
 * It works on a copy of the index and writes objects to Cairn's own folder, so
 * the user's index, stash, refs and object store are left exactly as they were.
 */
export function takeSnapshot(root: string, store: Store): Snapshot | null {
  const head = tryGit(root, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  if (!head) return null;

  const realIndex = gitPaths(root).index;
  const tempIndex = join(store.scratch(), `index-${process.pid}-${Math.random().toString(36).slice(2)}`);
  const env = { ...objectEnv(root, store), GIT_INDEX_FILE: tempIndex };

  try {
    if (existsSync(realIndex)) {
      copyFileSync(realIndex, tempIndex);
      // Git rereads a file only when it is not older than the index. A fresh
      // timestamp on the copy would hide a same-size edit made just after the
      // index was written, so the copy keeps the original's age.
      const age = Math.floor(statSync(realIndex).mtimeMs / 1000);
      utimesSync(tempIndex, age, age);
    } else git(root, ['read-tree', head], { env });

    const skipped: string[] = [];
    const staged = split(git(root, ['diff', '--cached', '--name-only', '--no-renames', '-z', head], { env })).filter(isPrivatePath);
    if (staged.length > 0) {
      git(root, ['reset', '-q', head, '--', ...staged.map((p) => `:(top,literal)${p}`)], { env });
      skipped.push(...staged);
    }

    // With -t each path is tagged, and `?` marks the untracked ones.
    const listed = split(git(root, ['ls-files', '-t', '-m', '-d', '-o', '--exclude-standard', '-z'], { env }));
    const tracked = listed.filter((entry) => entry[0] !== '?').map((entry) => entry.slice(2));
    let untracked = listed.filter((entry) => entry[0] === '?').map((entry) => entry.slice(2));
    if (untracked.length > MAX_UNTRACKED) {
      skipped.push(`${untracked.length} untracked files`);
      untracked = [];
    }

    const keep = [...new Set([...tracked, ...untracked])].filter((path) => {
      // A trailing slash is another repository checked out inside this one.
      if (path.endsWith('/')) return false;
      let size = 0;
      try {
        size = lstatSync(join(root, path)).size;
      } catch {
        // Deleted files have no size and belong in the snapshot as deletions.
      }
      if (!isPrivatePath(path) && size <= MAX_FILE_BYTES) return true;
      skipped.push(path);
      return false;
    });
    if (keep.length > 0) {
      git(root, ['update-index', '--add', '--remove', '-z', '--stdin'], { env, input: `${keep.join('\0')}\0` });
    }
    return { head, tree: git(root, ['write-tree'], { env }), skipped: [...new Set(skipped)].sort() };
  } finally {
    rmSync(tempIndex, { force: true });
    rmSync(`${tempIndex}.lock`, { force: true });
  }
}

const DIFF = ['diff-tree', '-r', '--no-renames', '--no-ext-diff', '--no-textconv', '--no-color'];

/** A patch between two trees or commits that `git apply` can replay exactly. */
export function diff(root: string, store: Store, from: string, to: string): Buffer {
  return gitBuffer(root, [...DIFF, '-p', '--binary', '--full-index', '--src-prefix=a/', '--dst-prefix=b/', from, to], {
    env: objectEnv(root, store),
  });
}

export function changedFiles(root: string, store: Store, from: string, to: string): FileChange[] {
  const raw = git(root, [...DIFF, '--numstat', '-z', from, to], { env: objectEnv(root, store) });
  return split(raw).map((line) => {
    const [added, removed, ...path] = line.split('\t');
    return {
      path: path.join('\t'),
      added: added === '-' ? null : Number(added),
      removed: removed === '-' ? null : Number(removed),
    };
  });
}
