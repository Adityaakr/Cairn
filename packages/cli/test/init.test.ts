import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cli } from './commands.js';
import { tempDir } from './helpers.js';

describe('cairn init', () => {
  it('installs and removes the opencode plugin', async () => {
    const config = tempDir();
    process.env.OPENCODE_CONFIG_DIR = config;
    try {
      const { call, store } = cli(tempDir(), 'http://127.0.0.1:9');
      expect((await call('init', '--harness', 'opencode', '--handle', '@ada')).text).toContain('Installed in opencode');
      expect(readdirSync(join(config, 'plugins'))).toEqual(['cairn.js']);
      expect(store.config().handle).toBe('ada');
      expect((await call('init', '--remove', '--harness', 'opencode')).code).toBe(0);
      expect(existsSync(join(config, 'plugins/cairn.js'))).toBe(false);
      expect((await call('init', '--harness', 'vim')).text).toContain('no plugin for vim');
    } finally {
      delete process.env.OPENCODE_CONFIG_DIR;
    }
  });
});
