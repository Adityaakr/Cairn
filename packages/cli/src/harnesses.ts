import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registryUrl } from './context.js';
import type { Store } from './core/store.js';
import { CairnError } from './ui.js';

export type HarnessId = 'claude-code' | 'opencode';

export interface HarnessSetup {
  id: HarnessId;
  name: string;
  /** True when the harness is on this machine. */
  present(): boolean;
  installed(): boolean;
  install(store: Store): void;
  remove(store: Store): void;
  /** What the person has to do for it to take effect. */
  after: string;
}

/** The plugins ship next to the built CLI, and sit in plugins/ in a checkout. */
function pluginSource(id: HarnessId): string {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const dir of [join(here, 'plugins'), join(here, '../../../plugins')]) {
    const marker = id === 'claude-code' ? join(dir, id, 'dist/hook.mjs') : join(dir, id, 'cairn.js');
    if (existsSync(marker)) return join(dir, id);
  }
  throw new CairnError('The Cairn plugins are missing from this install.', 'Build them with `pnpm --filter @cairn/cli build`.');
}

function run(file: string, args: string[]): string {
  try {
    return execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 });
  } catch (error) {
    const e = error as NodeJS.ErrnoException & { stderr?: string; stdout?: string };
    if (e.code === 'ENOENT') throw new CairnError(`${file} is not on your PATH.`);
    throw new CairnError(`\`${file} ${args.join(' ')}\` failed: ${(e.stderr || e.stdout || e.message).trim().split('\n')[0]}`);
  }
}

function onPath(file: string): boolean {
  try {
    execFileSync('/bin/sh', ['-c', `command -v ${file}`], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const PLUGIN = 'cairn@cairn';

/**
 * The npm package puts the MCP server inside the plugin as dist/mcp.mjs. This starts it
 * from the installed copy, against the registry and handle `cairn init` was given.
 */
function mcpConfig(store: Store): string {
  const handle = store.config().handle;
  const env: Record<string, string> = { CAIRN_API: registryUrl(store), CAIRN_HARNESS: 'claude-code' };
  if (handle) env.CAIRN_HANDLE = handle;
  return `${JSON.stringify({ mcpServers: { cairn: { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/dist/mcp.mjs'], env } } }, null, 2)}\n`;
}

const claudeCode: HarnessSetup = {
  id: 'claude-code',
  name: 'Claude Code',
  after: 'Restart Claude Code, or run /reload-plugins in an open session.',
  present: () => onPath('claude'),
  installed: () => {
    const config = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
    try {
      const settings = JSON.parse(readFileSync(join(config, 'settings.json'), 'utf8')) as { enabledPlugins?: Record<string, unknown> };
      return settings.enabledPlugins?.[PLUGIN] === true;
    } catch {
      return false;
    }
  },
  install(store) {
    // Claude Code installs from a marketplace, which can be a local folder.
    const market = join(store.home, 'plugins', 'claude-code');
    const again = this.installed();
    rmSync(market, { recursive: true, force: true });
    mkdirSync(join(market, '.claude-plugin'), { recursive: true, mode: 0o700 });
    cpSync(pluginSource('claude-code'), join(market, 'cairn'), { recursive: true });
    if (existsSync(join(market, 'cairn/dist/mcp.mjs'))) writeFileSync(join(market, 'cairn/.mcp.json'), mcpConfig(store));
    writeFileSync(
      join(market, '.claude-plugin/marketplace.json'),
      `${JSON.stringify({ name: 'cairn', owner: { name: 'Cairn' }, plugins: [{ name: 'cairn', source: './cairn', description: 'Turns a fix your agent found into a public record.' }] }, null, 2)}\n`,
    );
    // The installed copy is a snapshot, so an upgrade has to replace it.
    if (again) run('claude', ['plugin', 'uninstall', PLUGIN]);
    run('claude', ['plugin', 'marketplace', 'add', market]);
    run('claude', ['plugin', 'install', PLUGIN]);
  },
  remove(store) {
    if (this.installed()) run('claude', ['plugin', 'uninstall', PLUGIN]);
    const market = join(store.home, 'plugins', 'claude-code');
    if (existsSync(market)) {
      run('claude', ['plugin', 'marketplace', 'remove', 'cairn']);
      rmSync(market, { recursive: true, force: true });
    }
  },
};

function opencodeFile(): string {
  const config = process.env.OPENCODE_CONFIG_DIR || join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'opencode');
  return join(config, 'plugins', 'cairn.js');
}

const opencode: HarnessSetup = {
  id: 'opencode',
  name: 'opencode',
  after: 'Restart opencode.',
  present: () => onPath('opencode'),
  installed: () => existsSync(opencodeFile()),
  install() {
    mkdirSync(dirname(opencodeFile()), { recursive: true });
    cpSync(join(pluginSource('opencode'), 'cairn.js'), opencodeFile());
  },
  remove() {
    rmSync(opencodeFile(), { force: true });
  },
};

export const HARNESSES: HarnessSetup[] = [claudeCode, opencode];
