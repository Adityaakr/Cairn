import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { VerifyOptions, VerifyResult } from "@cairn/engine";
import { type CaptureInput, HARD_TOOL_CALLS } from "@cairn/format";
import type { Built, Engine } from "./desk.ts";

type EngineModule = typeof import("@cairn/engine");

/** Without an engine, checks are refused and never waved through. */
export async function loadEngine(options: VerifyOptions = {}): Promise<{ engine: Engine; reason: null } | { engine: null; reason: string }> {
  try {
    return { engine: connect(await import("@cairn/engine"), options), reason: null };
  } catch (err) {
    return { engine: null, reason: `the engine did not load (${(err as Error).message.split("\n")[0]}). Run "pnpm build" in the repo first` };
  }
}

/**
 * Never hardens: that calls a paid model, and a stranger's submission must not
 * be able to spend money.
 */
function connect({ publish, verify, verifyAnswer }: EngineModule, options: VerifyOptions): Engine {
  const finish = async (result: VerifyResult, out: string): Promise<Built> => ({
    record: result.record,
    rejection: result.rejection,
    dir: result.status === "rejected" ? null : await publish(result, join(out, "records")),
  });
  return {
    async ask({ capture, before, after, out }) {
      const dir = join(out, "capture");
      await mkdir(dir);
      const named: CaptureInput = {
        ...capture,
        before: before === null ? null : { patch: "before.patch" },
        after: after === null ? null : { patch: "after.patch" },
      };
      await writeFile(join(dir, "capture.json"), JSON.stringify(named));
      if (before !== null) await writeFile(join(dir, "before.patch"), before);
      if (after !== null) await writeFile(join(dir, "after.patch"), after);
      return finish(await verify(dir, options), out);
    },
    async answer({ openDir, patch, solver, harness, difficulty, out }) {
      const calls = difficulty?.tool_calls ?? null;
      const measured = difficulty && { ...difficulty, hard: calls === null ? null : calls >= HARD_TOOL_CALLS };
      const result = await verifyAnswer(openDir, { patch, contributor: solver, harness, difficulty: measured }, options);
      // The question was fetched before, so a fetch that fails now is an outage and not the solver's doing.
      if (result.rejection?.code === "rebuild_failed" && result.rejection.message.includes("could not be fetched")) {
        throw new Error("The repo could not be fetched just now. Send the answer again later.");
      }
      return finish(result, out);
    },
  };
}
