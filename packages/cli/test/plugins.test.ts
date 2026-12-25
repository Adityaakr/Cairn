import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { beforeAll, describe, expect, it } from 'vitest';
import { outputs } from '../build.mjs';
import { Store } from '../src/core/store.js';
import { Cairn } from '../src/hooks/opencode.js';
import { FIXED, makeRepo, run, tempDir, write } from './helpers.js';

const plugins = fileURLToPath(new URL('../node_modules/.cache/cairn-plugins', import.meta.url));
const committed = fileURLToPath(new URL('../../../plugins', import.meta.url));
beforeAll(async () => {
  await Promise.all(outputs(plugins).map((options) => build(options)));
});

describe('an opencode session', () => {
  it('captures the same moment with the cost opencode reports', async () => {
    const root = makeRepo();
    const home = tempDir();
    process.env.CAIRN_HOME = home;
    const toasts: string[] = [];
    const later = Date.now() + 60_000;
    try {
      const hooks = await Cairn({
        directory: root,
        client: {
          session: {
            messages: async () => ({
              data: [
                { info: { role: 'user', time: { created: 1 } }, parts: [{ type: 'text' }] },
                { info: { role: 'user', time: { created: later } }, parts: [{ type: 'text' }] },
                {
                  info: { role: 'assistant', time: { created: later }, cost: 0.0125, tokens: { input: 5, output: 5, reasoning: 0, cache: { read: 90, write: 0 } } },
                  parts: [{ type: 'tool', state: { time: { start: later } } }, { type: 'tool', state: { time: { start: later } } }],
                },
              ],
            }),
          },
          tui: { showToast: async ({ body }) => toasts.push(body.message) },
        },
      });
      const bash = async (command: string) => {
        const { exit, output } = run(root, command);
        await hooks['tool.execute.after']({ tool: 'bash', sessionID: 'ses_1', args: { command } }, { output, metadata: { exit, output } });
      };
      await bash('npm test');
      write(root, { 'add.js': FIXED });
      await bash('npm test');
    } finally {
      delete process.env.CAIRN_HOME;
    }
    expect(toasts).toEqual([expect.stringContaining('`npm test` was failing and now passes (1 file changed, 2 tool calls)')]);
    expect(new Store(home).captures()[0]).toMatchObject({
      harness: 'opencode',
      difficulty: { tool_calls: 2, nudges: 1, dollars: 0.0125, tokens: 100 },
    });
  });
});

describe('the committed plugins', () => {
  it.each(['claude-code/dist/hook.mjs', 'opencode/cairn.js'])('%s matches its source', (file) => {
    expect(readFileSync(join(committed, file), 'utf8') === readFileSync(join(plugins, file), 'utf8')).toBe(true);
  });
});
