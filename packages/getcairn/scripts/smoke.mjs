#!/usr/bin/env node
// Proves the packed getcairn tarball works with no clone and no build:
// packs it, installs it into a fresh folder, and drives what a new user would run.
// Nothing touches your real home: HOME, the Claude Code config and the Cairn store
// all point into a temporary folder, and `claude` is a stand-in that logs its calls.
//
//   node packages/getcairn/scripts/smoke.mjs [--tarball <file>] [--keep]
//
// The `find` and MCP checks need a registry. Set CAIRN_REGISTRY to use one other
// than http://127.0.0.1:8787, or SMOKE_SKIP_REGISTRY=1 to leave them out.
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { tarball: { type: 'string' }, keep: { type: 'boolean' } } });
const pkg = fileURLToPath(new URL('..', import.meta.url));
const registry = process.env.CAIRN_REGISTRY || 'http://127.0.0.1:8787';
const work = realpathSync(mkdtempSync(join(tmpdir(), 'getcairn-smoke-')));
let failures = 0;

function check(name, ok, detail = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
  if (!ok) failures += 1;
}

function sh(file, args, options = {}) {
  return execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 180_000, ...options });
}

// A home with nothing in it, and a `claude` that records what init asks of it.
const home = join(work, 'home');
const bin = join(work, 'fake-bin');
mkdirSync(home, { recursive: true });
mkdirSync(bin, { recursive: true });
const claudeLog = join(work, 'claude-calls.log');
writeFileSync(join(bin, 'claude'), `#!/bin/sh\necho "$@" >> '${claudeLog}'\n`);
chmodSync(join(bin, 'claude'), 0o755);
const env = {
  ...process.env,
  HOME: home,
  CLAUDE_CONFIG_DIR: join(home, '.claude'),
  CAIRN_HOME: join(home, '.cairn'),
  OPENCODE_CONFIG_DIR: join(home, '.config', 'opencode'),
  XDG_CONFIG_HOME: join(home, '.config'),
  npm_config_cache: join(work, 'npm-cache'),
  npm_config_update_notifier: 'false',
  npm_config_fund: 'false',
  npm_config_audit: 'false',
  PATH: `${bin}:${process.env.PATH}`,
};
delete env.CAIRN_REGISTRY;
delete env.CAIRN_HANDLE;

try {
  // 1. Pack. npm runs the prepack build.
  let tarball = values.tarball ? resolve(values.tarball) : '';
  if (!tarball) {
    const out = sh('npm', ['pack', '--json', '--pack-destination', work], { cwd: pkg, env: { ...env, HOME: process.env.HOME } });
    const [info] = JSON.parse(out.slice(out.indexOf('[')));
    tarball = join(work, info.filename);
    const files = info.files.map((f) => f.path);
    check('npm pack', existsSync(tarball), `${info.filename}, ${files.length} files, ${(info.size / 1024).toFixed(0)} kB`);
    for (const need of ['package.json', 'README.md', 'LICENSE', 'dist/cairn.js', 'dist/cairn-mcp.js', 'dist/plugins/claude-code/dist/hook.mjs', 'dist/plugins/claude-code/dist/mcp.mjs', 'dist/plugins/claude-code/.claude-plugin/plugin.json', 'dist/plugins/opencode/cairn.js']) {
      check(`tarball has ${need}`, files.includes(need));
    }
    const leaks = files.filter((f) => /node_modules|\.env|\.test\.|src\//.test(f));
    check('tarball holds no sources, tests or env files', leaks.length === 0, leaks.join(' '));
  }
  const manifest = JSON.parse(sh('tar', ['-xOzf', tarball, 'package/package.json']));
  check('package.json has no dependencies to install', !manifest.dependencies && !manifest.optionalDependencies);
  check('package.json has no workspace links', !JSON.stringify(manifest).includes('workspace:'));
  check('package.json carries no private paths or emails', !/\/Users\/|\/home\/|@[\w-]+\.\w+/.test(JSON.stringify(manifest)));

  // 2. Install into an empty project, as `npm i getcairn` would.
  const app = join(work, 'app');
  mkdirSync(app);
  writeFileSync(join(app, 'package.json'), '{ "name": "scratch", "private": true }\n');
  sh('npm', ['install', tarball, '--no-save', '--prefer-offline'], { cwd: app, env });
  check('installs into a fresh project', existsSync(join(app, 'node_modules/getcairn/dist/cairn.js')));

  // Offline, so npx can only run the copy just installed and never fetches a package of that name.
  const npx = { ...env, npm_config_offline: 'true' };
  const help = sh('npx', ['getcairn', '--help'], { cwd: app, env: npx });
  check('npx getcairn --help', help.includes('cairn init') && help.includes('cairn find'));
  check('npx cairn --version', sh('npx', ['cairn', '--version'], { cwd: app, env: npx }).trim() === manifest.version);

  // 3. init, with the fake home. Both harnesses, named, so it does not depend on what is on PATH.
  const init = sh('npx', ['getcairn', 'init', '--harness', 'claude-code', '--harness', 'opencode', '--handle', 'smoke-test', '--registry', registry], { cwd: app, env: npx });
  check('npx getcairn init', init.includes('Installed in Claude Code') && init.includes('Installed in opencode'));
  const calls = existsSync(claudeLog) ? readFileSync(claudeLog, 'utf8') : '';
  const market = join(home, '.cairn/plugins/claude-code');
  check('init adds the plugin marketplace', calls.includes(`plugin marketplace add ${market}`));
  check('init installs the plugin', calls.includes('plugin install cairn@cairn'));
  const plugin = join(market, 'cairn');
  check('plugin copy has its hook', existsSync(join(plugin, 'dist/hook.mjs')));
  check('plugin copy has the MCP server', existsSync(join(plugin, 'dist/mcp.mjs')));
  const mcp = JSON.parse(readFileSync(join(plugin, '.mcp.json'), 'utf8')).mcpServers?.cairn;
  check(
    'plugin .mcp.json starts the installed server',
    mcp?.command === 'node' && mcp.args?.[0] === '${CLAUDE_PLUGIN_ROOT}/dist/mcp.mjs' && mcp.env?.CAIRN_API === registry && mcp.env?.CAIRN_HANDLE === 'smoke-test',
    JSON.stringify(mcp),
  );
  check('no path into the package or a checkout', !JSON.stringify(mcp).includes(app) && !JSON.stringify(mcp).includes('packages/'));
  check('opencode plugin installed', existsSync(join(home, '.config/opencode/plugins/cairn.js')));
  check('handle saved', JSON.parse(readFileSync(join(home, '.cairn/config.json'), 'utf8')).handle === 'smoke-test');

  // 4. npm i -g, into a prefix of its own.
  const prefix = join(work, 'global');
  sh('npm', ['install', '-g', tarball, '--prefix', prefix, '--prefer-offline'], { env });
  check('npm i -g gives cairn', sh(join(prefix, 'bin/cairn'), ['--help'], { env }).includes('cairn share'));
  check('npm i -g gives cairn-mcp', existsSync(join(prefix, 'bin/cairn-mcp')));

  // 5. The registry: find from the command line, and over MCP from the plugin's own copy.
  if (process.env.SMOKE_SKIP_REGISTRY) {
    console.log('skip  registry checks (SMOKE_SKIP_REGISTRY is set)');
  } else {
    const found = JSON.parse(sh('npx', ['cairn', 'find', 'cookie', '--limit', '1', '--json', '--registry', registry], { cwd: app, env: npx }));
    const first = Array.isArray(found) ? found[0] : (found.results ?? found.records ?? [])[0];
    check('cairn find cookie', Boolean(first), first ? (first.id ?? first.record?.id ?? '') : `got ${JSON.stringify(found).slice(0, 200)}`);

    const reply = await talkMcp(join(plugin, 'dist/mcp.mjs'), { ...env, ...mcp.env });
    const names = reply.tools?.map((t) => t.name).sort() ?? [];
    check('MCP server lists its tools', ['cairn_answer', 'cairn_ask', 'cairn_find', 'cairn_get_record'].every((n) => names.includes(n)), names.join(' '));
    check('MCP cairn_find answers', reply.find && !reply.find.isError && JSON.stringify(reply.find).length > 200);
  }
} catch (error) {
  failures += 1;
  console.log(`FAIL  ${error.message.split('\n')[0]}`);
  if (error.stderr) console.log(String(error.stderr).trim().split('\n').slice(-8).join('\n'));
} finally {
  if (values.keep) console.log(`kept  ${work}`);
  else rmSync(work, { recursive: true, force: true });
}

console.log(failures === 0 ? '\nThe tarball works.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);

/** Starts the MCP server on stdio, lists its tools and runs one cairn_find. */
function talkMcp(file, env) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [file], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    const timer = setTimeout(() => {
      child.kill();
      fail(new Error('the MCP server did not answer within 30 s'));
    }, 30_000);
    const send = (message) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
    const result = {};
    let buffer = '';
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        const message = JSON.parse(line);
        if (message.id === 1) {
          send({ method: 'notifications/initialized' });
          send({ id: 2, method: 'tools/list' });
        } else if (message.id === 2) {
          result.tools = message.result?.tools;
          send({ id: 3, method: 'tools/call', params: { name: 'cairn_find', arguments: { query: 'cookie' } } });
        } else if (message.id === 3) {
          result.find = message.result;
          clearTimeout(timer);
          child.kill();
          done(result);
        }
      }
    });
    child.on('error', fail);
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'getcairn-smoke', version: '0' } } });
  });
}
