import type { Verifier } from "./answers.ts";

/** The engine lands in its own package. Until it is there, answers are refused, never waved through. */
export async function loadEngine(): Promise<{ verify: Verifier; reason: null } | { verify: null; reason: string }> {
  return { verify: null, reason: "the engine package is not wired up yet" };
}
