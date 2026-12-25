import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Prover } from './context.js';
import type { Store } from './core/store.js';
import type { Submission } from './submission.js';
import { CairnError, clean } from './ui.js';

type Engine = typeof import('@cairn/engine');

/** Lays a submission out as the capture folder the engine reads. */
export function writeCapture(dir: string, { capture, files }: Submission): void {
  writeFileSync(join(dir, 'capture.json'), JSON.stringify(capture, null, 2), { mode: 0o600 });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text, { mode: 0o600 });
}

/** Loads the engine when it is part of this install. Without it the registry does the proof. */
export async function loadProver(store: Store, log: (line: string) => void): Promise<Prover | null> {
  let engine: Engine;
  try {
    engine = await import('@cairn/engine');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ERR_MODULE_NOT_FOUND') return null;
    throw error;
  }
  return async (submission) => {
    const dir = mkdtempSync(join(store.scratch(), 'proof-'));
    try {
      writeCapture(dir, submission);
      const { status, rejection } = await engine.verify(dir, { log });
      return status === 'rejected' && rejection ? { ok: false, ...rejection } : { ok: true };
    } catch (error) {
      if (!(error instanceof engine.EngineError)) throw error;
      throw new CairnError(`The proof could not run on this machine: ${clean(error.message)}`, 'Nothing was sent. This says nothing about your change.');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}
