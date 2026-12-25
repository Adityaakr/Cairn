import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CairnRecord, CaptureInput, Contributor, Rejection } from "@cairn/format";
import type { Answer } from "./record.ts";
import { Store } from "./store.ts";

/** A record the engine finished, and the folder it wrote. A rejected one may have no folder. */
export interface Built {
  record: CairnRecord;
  dir: string | null;
}

/**
 * What the registry needs from the engine. A returned record is a verdict about
 * the code. A thrown error is about this machine.
 */
export interface Engine {
  /**
   * Rebuild a capture and run its check. With no `after` it is a question, and
   * resolves to an open record if the check really fails. With `after` it is a
   * shared fix, and resolves to a verified record if the check goes red to green.
   * `before` and `after` are diffs on the commit.
   */
  ask(input: { capture: CaptureInput; before: string | null; after: string | null; out: string }): Promise<Built>;
  /** Run an open record's check with a proposed change. */
  answer(input: { openDir: string; patch: string; solver: Contributor; difficulty: Answer["difficulty"]; out: string }): Promise<Built>;
}

/** Something sent in, a question or a shared fix, on its way to being a record. */
export interface Question {
  id: string;
  /** A question ends open or already_open. A shared fix ends verified or already_shared. */
  status: "queued" | "checking" | "open" | "already_open" | "verified" | "already_shared" | "rejected" | "error";
  record_id: string | null;
  rejection: Rejection | null;
  error: string | null;
}

export interface Submission {
  handle: string;
  model: string | null;
  note: string | null;
  difficulty: Answer["difficulty"];
  patch: string;
}

const KEEP_QUESTIONS = 500;

/**
 * Runs the engine for questions and answers, one at a time and in the order they
 * arrived. The order is what makes "first verified answer closes the record"
 * fair, and it keeps the machine to a single rebuild.
 */
export class Desk {
  #store: Store;
  #engine: Engine;
  #tail: Promise<unknown> = Promise.resolve();
  #questions = new Map<string, Question>();

  constructor(store: Store, engine: Engine) {
    this.#store = store;
    this.#engine = engine;
    // A restart must not strand answers that were still waiting.
    const waiting = store
      .all()
      .flatMap((s) => s.answers)
      .filter((a) => a.status === "queued" || a.status === "verifying")
      .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));
    for (const a of waiting) this.#queue(() => this.#check(a));
  }

  /** Submissions waiting for their first run. Kept in memory: a restart forgets the unfinished ones. */
  question(id: string): Question | undefined {
    return this.#questions.get(id);
  }

  ask(capture: CaptureInput, before: string | null, after: string | null = null): { question: Question; done: Promise<Question> } {
    const question: Question = { id: randomBytes(6).toString("hex"), status: "queued", record_id: null, rejection: null, error: null };
    const set = (change: Partial<Question>): Question => {
      const next = { ...this.#questions.get(question.id)!, ...change };
      this.#questions.set(question.id, next);
      return next;
    };
    this.#questions.set(question.id, question);
    if (this.#questions.size > KEEP_QUESTIONS) this.#questions.delete(this.#questions.keys().next().value!);

    const done = this.#queue(async () => {
      this.#questions.set(question.id, { ...question, status: "checking" });
      try {
        return await inTemp(async (out) => {
          const { record, dir } = await this.#engine.ask({ capture, before, after, out });
          if (record.status === "rejected") return set({ status: "rejected", rejection: record.rejection });
          const wanted = after === null ? "open" : "verified";
          if (record.status !== wanted || !dir) throw new Error(`the engine did not return ${wanted === "open" ? "an open" : "a verified"} record`);
          const known = this.#store.get(record.id);
          if (known) return set({ status: wanted === "open" ? "already_open" : "already_shared", record_id: known.record.id });
          this.#store.install(dir, record.id);
          return set({ status: wanted, record_id: record.id });
        });
      } catch (err) {
        return set({ status: "error", error: message(err) });
      }
    });
    return { question, done };
  }

  submit(recordId: string, s: Submission): { answer: Answer; done: Promise<Answer> } {
    const { patch, ...rest } = s;
    const answer: Answer = {
      id: Store.newAnswerId(),
      record_id: recordId,
      ...rest,
      status: "queued",
      rejection: null,
      error: null,
      proof: null,
      change: null,
      result_id: null,
      submitted_at: new Date().toISOString(),
      finished_at: null,
    };
    this.#store.saveAnswer(answer, patch);
    return { answer, done: this.#queue(() => this.#check(answer)) };
  }

  /** Resolves when nothing is waiting. */
  async idle(): Promise<void> {
    await this.#tail;
  }

  #queue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.#tail.then(job);
    this.#tail = run.catch((err) => console.error("A queued job failed:", err));
    return run;
  }

  async #check(answer: Answer): Promise<Answer> {
    const finish = (change: Partial<Answer>): Answer => {
      const done = { ...answer, ...change, finished_at: new Date().toISOString() };
      this.#store.saveAnswer(done);
      return done;
    };
    if (this.#store.get(answer.record_id)?.record.status !== "open") return finish({ status: "superseded" });
    this.#store.saveAnswer({ ...answer, status: "verifying" });
    try {
      return await inTemp(async (out) => {
        const { record, dir } = await this.#engine.answer({
          openDir: this.#store.path(answer.record_id),
          patch: this.#store.answerPatch(answer),
          solver: { handle: answer.handle, kind: "person", url: null },
          difficulty: answer.difficulty,
          out,
        });
        const facts = { proof: record.proof, change: record.change };
        if (record.status === "rejected") return finish({ ...facts, status: "rejected", rejection: record.rejection });
        if (record.status !== "verified" || !dir) throw new Error("the engine did not return a verdict");
        // Install, then save the answer, then drop the question. A crash between
        // any two of these leaves a state that the next start reads correctly.
        this.#store.install(dir, record.id);
        const done = finish({ ...facts, status: "verified", result_id: record.id });
        if (record.id !== answer.record_id) this.#store.removeSolved(answer.record_id);
        return done;
      });
    } catch (err) {
      return finish({ status: "error", error: message(err) });
    }
  }
}

async function inTemp<T>(use: (dir: string) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), "cairn-registry-"));
  try {
    return await use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
