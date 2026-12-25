import type { CairnRecord, CaptureInput } from '@cairn/format';
import { describe, expect, it } from 'vitest';
import { observe } from '../src/core/detector.js';
import { cli, makeRecord, publishedRepo, solve, startRegistry, writeRecord } from './commands.js';
import { BROKEN, FIXED, tempDir } from './helpers.js';

describe('cairn find and status', () => {
  const seed = (records: string) => {
    const capture: CaptureInput = {
      format: 'cairn.capture/1', title: 'Adder subtracts instead of adding', repo: { url: 'https://github.com/example/demo', commit: 'a'.repeat(40) },
      environment: { language: 'typescript' }, check: { command: 'npm test' }, contributor: { handle: 'ada' }, source: { kind: 'session' }, created_at: '2026-12-20T00:00:00Z',
    };
    const change = `diff --git a/add.js b/add.js\n--- a/add.js\n+++ b/add.js\n@@ -1 +1 @@\n-${BROKEN}+\u001b[2J${FIXED}`;
    const record = makeRecord(capture, 'verified', change);
    writeRecord(records, record, change);
    return record;
  };

  it('prints the matching verified change with hostile characters made visible', async () => {
    let record = {} as CairnRecord;
    const registry = await startRegistry((records) => void (record = seed(records)));
    const { call } = cli(tempDir(), registry.url);
    const { text, code: exit } = await call('find', 'adder', 'subtracts');
    expect(exit).toBe(0);
    expect(text).toContain('Adder subtracts instead of adding  verified');
    expect(text).toContain('solved by ada');
    expect(text).toContain(`+<U+001B>[2J${FIXED.trim()}`);
    expect(text).not.toContain('\u001b');

    const json = JSON.parse((await call('find', '--json', 'adder')).text) as { best: { id: string; change_patch: string } };
    expect(json.best.id).toBe(record.id);
    expect((await call('find', '--id', record.id)).text).toContain(record.id);
  });

  it('hides keys and home folders in a pasted error before it searches', async () => {
    const registry = await startRegistry(seed);
    const home = ['', 'Users', 'someone', 'x'].join('/');
    const { text } = await cli(tempDir(), registry.url).call('find', '--json', `adder ${home} ghp_${'a1B2'.repeat(9)}`);
    expect((JSON.parse(text) as { query: string }).query).toBe('adder ~/x [hidden]');
  });

  it('says so when nothing matches or the registry is away', async () => {
    const registry = await startRegistry();
    expect((await cli(tempDir(), registry.url).call('find', 'zebra')).text).toContain('Nobody has shared a fix for this yet.');
    const away = await cli(tempDir(), 'http://127.0.0.1:9').call('find', 'zebra');
    expect([away.code, away.text]).toEqual([1, expect.stringContaining('Could not reach the registry')]);
    expect((await cli(tempDir(), 'http://evil.example').call('find', 'x')).text).toContain('must use https');
  });

  it('reports what is failing and what is waiting', async () => {
    const registry = await startRegistry(seed);
    const root = publishedRepo();
    const { call, store } = cli(root, registry.url);
    const capture = await solve(root, store);
    await observe(store, { harness: 'claude-code', session: 's', cwd: root, command: 'npm run lint', exit: 1, output: '' });
    const { text } = await call('status');
    expect(text).toContain('1 record');
    expect(text).toMatch(/npm run lint {2}since just now, failed 1 time/);
    expect(text).toContain(`${capture.id}  npm test`);
    expect(JSON.parse((await call('status', '--json')).text)).toMatchObject({ registry: { reachable: true, records: 1 }, captures: [{ id: capture.id, shared: null }] });
  });
});

it('rejects commands and flags it does not know', async () => {
  const { call } = cli(tempDir(), 'http://127.0.0.1:9');
  expect((await call('steal')).text).toContain('There is no `cairn steal`');
  expect((await call('find', '--nope')).code).toBe(1);
  expect((await call('--help')).text).toContain('cairn share');
});
