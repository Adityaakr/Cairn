// Bundles the CLI and the self-contained harness plugins. The plugin bundles
// are committed, because harnesses load them straight from a checkout.
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const shared = { bundle: true, platform: 'node', target: 'node22', format: 'esm', charset: 'utf8', logLevel: 'warning', absWorkingDir: at('.') };
const note = '// Built from packages/cli/src by `pnpm --filter @cairn/cli build`. Edit the source, not this file.';

export const outputs = (dir = at('../../plugins')) => [
  { ...shared, target: 'node20', entryPoints: ['src/hooks/claude-code.entry.ts'], outfile: `${dir}/claude-code/dist/hook.mjs`, banner: { js: note } },
  { ...shared, target: 'node20', entryPoints: ['src/hooks/opencode.ts'], outfile: `${dir}/opencode/cairn.js`, banner: { js: note } },
];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await Promise.all([
    ...outputs().map((options) => build(options)),
    // The engine is loaded only when a share needs its proof.
    build({ ...shared, external: ['@cairn/engine'], entryPoints: ['src/cairn.entry.ts'], outfile: 'dist/cairn.js', banner: { js: '#!/usr/bin/env node' } }),
  ]);
  // `cairn init` installs from here, so the published package carries both plugins.
  rmSync(at('dist/plugins'), { recursive: true, force: true });
  cpSync(at('../../plugins'), at('dist/plugins'), { recursive: true });
}
