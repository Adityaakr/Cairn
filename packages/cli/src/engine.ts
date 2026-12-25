import type { Prover } from './context.js';

/** Loads the engine when it is part of this install. Without it the registry does the proof. */
export async function loadProver(): Promise<Prover | null> {
  return null;
}
