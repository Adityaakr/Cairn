import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach } from 'vitest';

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairn-test-')));
  made.push(dir);
  return dir;
}

export function write(root: string, files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

export function sh(cwd: string, file: string, ...args: string[]): string {
  return execFileSync(file, args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
      GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null',
    },
  });
}

export const BROKEN = 'export const add = (a, b) => a - b;\n';
export const FIXED = 'export const add = (a, b) => a + b;\n';

/** A real repo with a real failing check: `node --test` over a wrong `add`. */
export function makeRepo(files: Record<string, string> = {}): string {
  const root = tempDir();
  sh(root, 'git', 'init', '-q', '-b', 'main');
  write(root, {
    'package.json': '{"name":"demo","version":"1.0.0","type":"module","scripts":{"test":"node --test"}}\n',
    'add.js': BROKEN,
    'add.test.js': "import test from 'node:test';\nimport assert from 'node:assert';\nimport { add } from './add.js';\ntest('adds', () => assert.equal(add(1, 2), 3));\n",
    '.gitignore': 'node_modules\n',
    ...files,
  });
  sh(root, 'git', 'add', '-A');
  sh(root, 'git', 'commit', '-q', '-m', 'start');
  sh(root, 'git', 'remote', 'add', 'origin', 'git@github.com:example/demo.git');
  return root;
}

/** Runs a command the way an agent would and reports what a harness reports. */
export function run(cwd: string, command: string): { exit: number; output: string } {
  // NODE_TEST_CONTEXT would make a nested `node --test` report to the outer runner.
  const { NODE_TEST_CONTEXT: _, NODE_OPTIONS: __, ...env } = process.env;
  try {
    return { exit: 0, output: execFileSync('/bin/sh', ['-c', command], { cwd, encoding: 'utf8', env, stdio: 'pipe' }) };
  } catch (error) {
    const e = error as { status: number; stdout: string; stderr: string };
    return { exit: e.status, output: `${e.stdout}${e.stderr}` };
  }
}
