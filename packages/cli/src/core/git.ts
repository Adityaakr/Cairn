import { execFileSync } from 'node:child_process';

export interface GitOptions {
  env?: Record<string, string>;
  input?: string | Buffer;
  /** Milliseconds before git is stopped. */
  timeout?: number;
}

/** Variables that would point git at another repository, for example inside a git hook. */
const INHERITED = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_PREFIX', 'GIT_NAMESPACE'];

export function gitBuffer(cwd: string, args: string[], options: GitOptions = {}): Buffer {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of INHERITED) delete env[name];
  return execFileSync('git', ['-c', 'core.fsmonitor=false', '-c', 'core.quotePath=false', ...args], {
    cwd,
    env: { ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', ...options.env },
    input: options.input ?? '',
    timeout: options.timeout ?? 20_000,
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

export function git(cwd: string, args: string[], options: GitOptions = {}): string {
  return gitBuffer(cwd, args, options).toString('utf8').trimEnd();
}

export function tryGit(cwd: string, args: string[], options: GitOptions = {}): string | null {
  try {
    return git(cwd, args, options);
  } catch {
    return null;
  }
}

export function repoRoot(dir: string): string | null {
  return tryGit(dir, ['rev-parse', '--show-toplevel']) || null;
}

/**
 * Turns any common remote form into a plain https URL with no credentials in
 * it, or null when the remote is not on a host.
 */
export function publicUrl(remote: string): string | null {
  const scp = /^(?:[^@/]+@)?([^:/]+\.[^:/]+):(?!\/\/)(.+)$/.exec(remote);
  let host: string;
  let path: string;
  if (scp) {
    host = scp[1]!;
    path = scp[2]!;
  } else {
    let url: URL;
    try {
      url = new URL(remote);
    } catch {
      return null;
    }
    if (!/^(https?|ssh|git):$/.test(url.protocol) || !url.hostname.includes('.')) return null;
    host = url.hostname;
    path = url.pathname;
  }
  path = path.replace(/^\/+/, '').replace(/\/+$/, '').replace(/\.git$/, '');
  return path ? `https://${host.toLowerCase()}/${path}` : null;
}

export interface Remote {
  name: string;
  url: string;
}

/** The remote a reader could clone from: origin first, then upstream, then the rest. */
export function publicRemote(root: string): Remote | null {
  const names = (tryGit(root, ['remote']) ?? '').split('\n').filter(Boolean);
  const order = [...new Set(['origin', 'upstream', ...names])].filter((n) => names.includes(n));
  for (const name of order) {
    const raw = tryGit(root, ['remote', 'get-url', name]);
    const url = raw ? publicUrl(raw) : null;
    if (url) return { name, url };
  }
  return null;
}
