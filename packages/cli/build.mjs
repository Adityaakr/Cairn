// Bundles the CLI and the self-contained harness plugins. The plugin bundles
// are committed, because harnesses load them straight from a checkout.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const shared = { bundle: true, platform: 'node', target: 'node20', format: 'esm', charset: 'utf8', logLevel: 'warning', absWorkingDir: at('.') };
const note = '// Built from packages/cli/src by `pnpm --filter @cairn/cli build`. Edit the source, not this file.';

export const outputs = (dir = at('../../plugins')) => [
  { ...shared, entryPoints: ['src/hooks/claude-code.entry.ts'], outfile: `${dir}/claude-code/dist/hook.mjs`, banner: { js: note } },
  { ...shared, entryPoints: ['src/hooks/opencode.ts'], outfile: `${dir}/opencode/cairn.js`, banner: { js: note } },
];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await Promise.all(outputs().map((options) => build(options)));
}
