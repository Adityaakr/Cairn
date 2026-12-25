import type { Engine } from "./desk.ts";

/** The engine lands in its own package. Until it is there, checks are refused, never waved through. */
export async function loadEngine(): Promise<{ engine: Engine; reason: null } | { engine: null; reason: string }> {
  return { engine: null, reason: "the engine package is not wired up yet" };
}
