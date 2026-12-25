import { run } from './main.js';

run(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`Cairn hit a problem it did not expect: ${error instanceof Error ? error.message : String(error)}\n`);
    if (process.env.CAIRN_DEBUG) console.error(error);
    process.exitCode = 70;
  },
);
