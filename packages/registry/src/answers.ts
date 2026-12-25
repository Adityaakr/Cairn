import { type Answer, type RecordJson, WINDOW_DAYS } from "./record.ts";
import type { Store } from "./store.ts";

export type Verdict =
  | { verdict: "verified"; proof: unknown }
  | { verdict: "rejected"; reason: string; proof?: unknown };

/**
 * Reruns a record's check with a proposed change. A verdict is about the change;
 * a thrown error is about the machine, and never counts against the solver.
 */
export type Verifier = (input: { record: RecordJson; dir: string; patch: string }) => Promise<Verdict>;

export interface Submission {
  handle: string;
  model: string | null;
  note: string | null;
  difficulty: Answer["difficulty"];
  patch: string;
}

/**
 * Checks submitted changes one at a time, in the order they arrived. That order
 * is what makes "first verified answer closes the record" fair, and it keeps the
 * machine to a single rebuild.
 */
export class AnswerDesk {
  #store: Store;
  #verify: Verifier;
  #tail: Promise<void> = Promise.resolve();

  constructor(store: Store, verify: Verifier) {
    this.#store = store;
    this.#verify = verify;
    // A restart must not strand answers that were still waiting.
    const waiting = store
      .all()
      .flatMap((s) => s.answers)
      .filter((a) => a.status === "queued" || a.status === "verifying")
      .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));
    for (const a of waiting) this.#enqueue(a);
  }

  submit(recordId: string, s: Submission): { answer: Answer; done: Promise<Answer> } {
    const answer: Answer = {
      id: this.#store.newAnswerId(),
      record_id: recordId,
      handle: s.handle,
      model: s.model,
      note: s.note,
      difficulty: s.difficulty,
      status: "queued",
      reason: null,
      proof: null,
      submitted_at: new Date().toISOString(),
      finished_at: null,
    };
    this.#store.saveAnswer(answer, s.patch);
    return { answer, done: this.#enqueue(answer) };
  }

  /** Resolves when nothing is waiting. */
  idle(): Promise<void> {
    return this.#tail;
  }

  #enqueue(answer: Answer): Promise<Answer> {
    const run = this.#tail.then(() => this.#process(answer));
    this.#tail = run.then(
      () => undefined,
      (err) => console.error(`answer ${answer.id} could not be saved:`, err),
    );
    return run;
  }

  async #process(answer: Answer): Promise<Answer> {
    const finish = (status: Answer["status"], reason: string | null, proof: unknown = null): Answer => {
      const done = { ...answer, status, reason, proof, finished_at: new Date().toISOString() };
      this.#store.saveAnswer(done);
      return done;
    };

    const stored = this.#store.get(answer.record_id);
    if (stored?.record.status !== "open") return finish("superseded", "An earlier answer already passed.");
    this.#store.saveAnswer({ ...answer, status: "verifying" });

    let verdict: Verdict;
    let patch: string;
    try {
      patch = this.#store.answerPatch(answer.record_id, answer.id);
      verdict = await this.#verify({ record: stored.record, dir: this.#store.path(answer.record_id), patch });
    } catch (err) {
      return finish("error", err instanceof Error ? err.message : String(err));
    }
    if (verdict.verdict === "rejected") return finish("rejected", verdict.reason, verdict.proof);

    const now = new Date();
    // The record closes first: if the process dies between the two writes, the
    // record is right and the answer is re-queued, then marked superseded.
    this.#store.close(answer.record_id, patch, {
      contributor: answer.handle,
      model: answer.model,
      difficulty: answer.difficulty,
      proof: verdict.proof,
      solved_at: now.toISOString(),
      // The change is public at once. The runnable task follows the usual window.
      window_until: new Date(now.getTime() + WINDOW_DAYS * 86_400_000).toISOString(),
    });
    return finish("verified", null, verdict.proof);
  }
}
