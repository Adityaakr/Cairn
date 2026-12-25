import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cli, code, publishedRepo, startRegistry } from './commands.js';
import { BROKEN, FIXED, tempDir, write } from './helpers.js';

const patch = (to: string) => `diff --git a/add.js b/add.js\n--- a/add.js\n+++ b/add.js\n@@ -1 +1 @@\n-${BROKEN}+${to}`;

/** A registry holding one open record, and a folder with a right and a wrong change for it. */
async function openRecord() {
  const registry = await startRegistry();
  const asker = cli(publishedRepo(), registry.url, ['y']);
  const { text } = await asker.call('ask', '--title', 'add subtracts', '--handle', 'grace', 'npm test');
  const id = /Posted as (\S+)\./.exec(text)![1]!;
  const cwd = tempDir();
  write(cwd, { 'fix.patch': patch(FIXED), 'wrong.patch': patch('export const add = () => 0;\n') });
  const get = async (path: string) => (await (await fetch(`${registry.url}${path}`)).json()) as any;
  return { registry, id, cwd, get };
}

describe('cairn answer', () => {
  const before = process.env.CAIRN_HARNESS;
  beforeEach(() => void delete process.env.CAIRN_HARNESS);
  afterEach(() => {
    if (before === undefined) delete process.env.CAIRN_HARNESS;
    else process.env.CAIRN_HARNESS = before;
  });

  it('previews the harness, model and change, then sends exactly what was approved', async () => {
    const { registry, id, cwd, get } = await openRecord();
    const { call } = cli(cwd, registry.url);
    const preview = await call('answer', id, '--patch', 'fix.patch', '--harness', 'openhands', '--model', 'model-a', '--handle', 'ada');
    expect(preview.text).toMatch(/Harness {2}openhands\n {2}Model {4}model-a/);
    expect(preview.text).toContain(`+${FIXED.trim()}`);
    expect(preview.text).toContain('Nothing has been sent.');
    expect((await get(`/records/${id}/answers`)).answers).toEqual([]);

    // A code for an answer cannot send a record, and the file is not read again.
    expect((await call('share', '--approve', code(preview.text))).text).toContain('No preview is waiting');
    write(cwd, { 'fix.patch': 'changed since\n' });
    const sent = await call('answer', '--approve', code(preview.text));
    expect([sent.code, sent.text]).toEqual([0, expect.stringContaining(`${id} is closed and credited to ada`)]);

    expect((await get(`/records/${id}/answers`)).answers).toMatchObject([{ status: 'verified', handle: 'ada', harness: 'openhands', model: 'model-a' }]);
    expect((await get('/scoreboard')).agents).toMatchObject([{ harness: 'openhands', model: 'model-a', solves: 1 }]);
    expect((await call('find', '--id', id)).text).toContain('solved by ada in openhands');
    expect((await call('answer', id, '--patch', 'fix.patch')).code).toBe(1);
  });

  it('takes the harness from CAIRN_HARNESS, and leaves it unknown when nobody says', async () => {
    const { registry, id, cwd, get } = await openRecord();
    process.env.CAIRN_HARNESS = 'opencode';
    const { call } = cli(cwd, registry.url, ['y', 'y']);
    const wrong = await call('answer', id, '--patch', 'wrong.patch', '--handle', 'ada');
    expect([wrong.code, wrong.text]).toEqual([1, expect.stringContaining('turned it down (new_fails)')]);
    delete process.env.CAIRN_HARNESS;
    expect((await call('answer', id, '--patch', 'fix.patch')).code).toBe(0);
    expect((await get(`/records/${id}/answers`)).answers).toMatchObject([{ harness: 'opencode', status: 'rejected' }, { harness: null, status: 'verified' }]);
  });

  it('stops a secret, a file that is not a diff and a closed or unknown record', async () => {
    const { registry, id, cwd, get } = await openRecord();
    write(cwd, { 'key.patch': patch(`export const key = "ghp_${'a1B2'.repeat(9)}";\n`), 'notes.txt': 'just change line 4\n' });
    const { call } = cli(cwd, registry.url, ['y', 'y', 'y', 'y']);
    expect((await call('answer', id, '--patch', 'key.patch', '--handle', 'ada')).text).toContain('Nothing was sent.');
    expect((await call('answer', id, '--patch', 'notes.txt')).text).toContain('not a git diff');
    expect((await call('answer', id, '--patch', 'missing.patch')).text).toContain('could not read');
    expect((await call('answer', id, '--patch', 'fix.patch', '--harness', 'a\nb')).text).toContain('--harness takes one line');
    expect((await call('answer', 'nope', '--patch', 'fix.patch')).text).toContain('No record with that id');
    expect((await get(`/records/${id}/answers`)).answers).toEqual([]);
  });
});
