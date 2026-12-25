import { describe, expect, it } from 'vitest';
import { classify, findCheckRuns } from '../src/core/checks.js';
import { parseShell } from '../src/core/shell.js';

const kind = (line: string) => classify(parseShell(line)![0]!.words);

describe('classify', () => {
  it.each([
    ['npm test', 'test'],
    ['npm t', 'test'],
    ['npm run test:unit', 'test'],
    ['pnpm --filter web test', 'test'],
    ['pnpm -w run lint', 'lint'],
    ['npm -w packages/a run build', 'build'],
    ['yarn workspace web test', 'test'],
    ['pnpm vitest run src/a.test.ts', 'test'],
    ['npx --yes vitest run', 'test'],
    ['CI=1 npm test', 'test'],
    ['timeout 120 pytest -x', 'test'],
    ['timeout -k 5 120 pytest', 'test'],
    ['./node_modules/.bin/tsc --noEmit', 'typecheck'],
    ['npm run check', 'check'],
    ['npm run type-check', 'typecheck'],
    ['python3 -m pytest tests/', 'test'],
    ['python -m unittest discover', 'test'],
    ['uv run --with foo pytest', 'test'],
    ['poetry run mypy src', 'typecheck'],
    ['ruff check .', 'lint'],
    ['ruff format --check .', 'lint'],
    ['node --test', 'test'],
    ['make test', 'test'],
    ['make -C sub lint', 'lint'],
    ['turbo run build', 'build'],
    ['bun test', 'test'],
    ['playwright test', 'test'],
  ])('%s is a %s', (line, expected) => expect(kind(line)).toBe(expected));

  it.each([
    'npm ci',
    'npm install',
    'pnpm add vitest',
    'npm run dev',
    'npm run lint:fix',
    'eslint --fix .',
    'jest -u',
    'vitest --watch',
    'tsc --version',
    'pytest --collect-only',
    'python script.py',
    'node server.js',
    'ruff format .',
    'prettier --write .',
    'cat test',
    'git status',
    'ls tests',
    'constructor',
    'toString',
  ])('%s is not a check', (line) => expect(kind(line)).toBeNull());
});

const runs = (command: string, exit = 0, output = '') =>
  findCheckRuns(command, exit, output).map((r) => [r.command, r.exit, r.source, r.dir]);

describe('findCheckRuns', () => {
  it('credits the exit code to a plain check', () => {
    expect(runs('npm test', 1)).toEqual([['npm test', 1, 'exit-code', null]]);
    expect(runs('npm test 2>&1', 0)).toEqual([['npm test', 0, 'exit-code', null]]);
  });

  it('keeps quoting so the check can be run again', () => {
    expect(runs(`npx vitest run -t "adds 'two' numbers" > out.txt`, 1)).toEqual([
      [`npx vitest run -t "adds 'two' numbers"`, 1, 'exit-code', null],
    ]);
  });

  it('separates the directory from the check', () => {
    expect(runs('cd packages/web && npm test', 1)).toEqual([['npm test', 1, 'exit-code', 'packages/web']]);
    expect(runs('(cd a && cd b && npm test)', 1)).toEqual([['npm test', 1, 'exit-code', 'a/b']]);
    expect(runs('cd "/tmp/my repo"\nnpm test', 0)).toEqual([['npm test', 0, 'exit-code', '/tmp/my repo']]);
  });

  it('credits a passing chain to every check in it', () => {
    expect(runs('npm run lint && npm test', 0)).toEqual([
      ['npm run lint', 0, 'exit-code', null],
      ['npm test', 0, 'exit-code', null],
    ]);
  });

  it('does not guess which part of a failing chain failed', () => {
    expect(runs('npm run lint && npm test', 1)).toEqual([]);
    expect(runs('npm install && npm test', 1)).toEqual([]);
  });

  it('never trusts an exit code that a pipe, fallback or later command replaced', () => {
    expect(runs('npm test | tail -5', 0)).toEqual([]);
    expect(runs('npm test || true', 0)).toEqual([]);
    expect(runs('npm test; ls', 0)).toEqual([]);
    expect(runs('npm test &', 0)).toEqual([]);
  });

  it('reads the tool summary when the exit code is masked', () => {
    expect(runs('npx vitest run 2>&1 | tail -20', 0, ' Tests  2 failed | 3 passed (5)')).toEqual([
      ['npx vitest run', 1, 'output', null],
    ]);
    expect(runs('npx vitest run 2>&1 | tail -20', 0, '\u001b[32m Tests  5 passed (5)\u001b[0m')).toEqual([
      ['npx vitest run', 0, 'output', null],
    ]);
    expect(runs('npx tsc --noEmit | head -20', 0, 'src/a.ts(1,1): error TS2322: no')).toEqual([
      ['npx tsc --noEmit', 1, 'output', null],
    ]);
    expect(runs('npx tsc --noEmit | head -20', 0, '')).toEqual([['npx tsc --noEmit', 0, 'output', null]]);
  });

  it('does not read success through a filter that could hide failures', () => {
    expect(runs('npx tsc --noEmit | grep src/a', 1, '')).toEqual([]);
    expect(runs('npx vitest run | grep passed', 0, 'Tests  5 passed (5)')).toEqual([]);
  });

  it('reads an echoed exit code', () => {
    expect(runs('npm test; echo "exit: $?"', 0, 'blah\nexit: 1')).toEqual([['npm test', 1, 'echoed', null]]);
    expect(runs('npm test > log; echo "EXIT=$?"', 0, 'EXIT=0')).toEqual([['npm test', 0, 'echoed', null]]);
    expect(runs('npm test | tail -3; echo "${PIPESTATUS[0]}"', 0, 'x\n1')).toEqual([['npm test', 1, 'echoed', null]]);
    // `$?` after a pipe belongs to tail.
    expect(runs('npm test | tail -3; echo "exit $?"', 0, 'exit 0')).toEqual([]);
  });

  it('trusts a pipe under pipefail', () => {
    expect(runs('set -o pipefail; npm test | tail -3', 1)).toEqual([['npm test', 1, 'exit-code', null]]);
  });

  it('ignores runs that never really happened', () => {
    for (const exit of [124, 126, 127, 130, 137, 143]) expect(runs('npm test', exit)).toEqual([]);
  });

  it('ignores grammar it does not follow', () => {
    expect(runs('for i in 1 2; do npm test; done')).toEqual([]);
    expect(runs('cat <<EOF\nnpm test\nEOF')).toEqual([]);
    expect(runs('npm test "unterminated')).toEqual([]);
  });

  it('is not fooled by a check named inside a string', () => {
    expect(runs('git commit -m "npm test && vitest"')).toEqual([]);
    expect(runs('echo $(npm test)')).toEqual([]);
  });
});
