// Builds the getcairn package: one self-contained bundle for the command line,
// one for the MCP server, and both harness plugins next to them. Nothing from the
// workspace is left to resolve at run time, so `npx getcairn init` needs no clone.
import { chmodSync, cpSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { outputs as pluginBundles } from '../cli/build.mjs';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const shebang = '#!/usr/bin/env node';
// esbuild's ESM output has no `require`, and a few bundled CommonJS modules call it for Node built-ins.
const requireShim = "import { createRequire as __cairnRequire } from 'node:module'; const require = __cairnRequire(import.meta.url);";
const shared = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  charset: 'utf8',
  logLevel: 'warning',
  legalComments: 'none',
  minifyWhitespace: true,
  minifySyntax: true,
  absWorkingDir: at('.'),
  // From source, so the build needs no other package built first.
  alias: { '@cairn/engine': at('../engine/src/index.ts'), '@cairn/format': at('../format/src/index.ts') },
  banner: { js: `${shebang}\n${requireShim}` },
};

// The engine reads its own package.json for the version it stamps on every proof.
// Bundled, that path would land on this package, so the version is written in instead.
const engineVersion = JSON.parse(readFileSync(at('../engine/package.json'), 'utf8')).version;
const pinEngineVersion = {
  name: 'pin-engine-version',
  setup(b) {
    b.onLoad({ filter: /[\\/]engine[\\/]src[\\/]toolchain\.ts$/ }, (args) => {
      const source = readFileSync(args.path, 'utf8');
      const read = 'await readFile(new URL("../package.json", import.meta.url), "utf8")';
      if (!source.includes(read)) throw new Error('engineVersion() changed shape; update pin-engine-version in packages/getcairn/build.mjs.');
      return { contents: source.replace(read, JSON.stringify(JSON.stringify({ version: engineVersion }))), loader: 'ts' };
    });
  },
};

rmSync(at('dist'), { recursive: true, force: true });

await Promise.all([
  // The model SDK is reached only by the engine's harden step, which the command line never runs.
  build({ ...shared, entryPoints: [at('../cli/src/cairn.entry.ts')], outfile: at('dist/cairn.js'), plugins: [pinEngineVersion], external: ['@anthropic-ai/sdk'] }),
  build({ ...shared, entryPoints: [at('../mcp/src/stdio.ts')], outfile: at('dist/cairn-mcp.js') }),
]);

// The plugins: their manifests, hooks and commands as they are in the repo, with fresh bundles.
cpSync(at('../../plugins'), at('dist/plugins'), { recursive: true, filter: (path) => !path.includes('node_modules') });
await Promise.all(pluginBundles(at('dist/plugins')).map((options) => build(options)));
// The Claude Code plugin carries its own copy of the MCP server, so it keeps working
// after npx clears its cache. `cairn init` writes the .mcp.json that starts it.
cpSync(at('dist/cairn-mcp.js'), at('dist/plugins/claude-code/dist/mcp.mjs'));

for (const bin of ['dist/cairn.js', 'dist/cairn-mcp.js']) chmodSync(at(bin), 0o755);
