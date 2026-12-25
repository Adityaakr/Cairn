import type { CairnRecord, Change, Difficulty, Proof, Rejection } from "@cairn/format";
import { isWindowOpen } from "@cairn/format";

/**
 * queued, verifying: waiting for a verdict.
 * verified, rejected: the engine ran the check and decided.
 * superseded: an earlier answer had already closed the record.
 * error: this machine failed. It never counts against the solver.
 */
export type AnswerStatus = "queued" | "verifying" | "verified" | "rejected" | "superseded" | "error";

export interface Answer {
  id: string;
  /** The open record this answers. */
  record_id: string;
  handle: string;
  /** What the solver worked in, such as claude-code or openhands, and the model it ran. Self-reported. */
  harness: string | null;
  model: string | null;
  note: string | null;
  /** Self-reported by the solver, or null fields where it was not measured. */
  difficulty: Omit<Difficulty, "hard"> | null;
  status: AnswerStatus;
  rejection: Rejection | null;
  /** What went wrong on this machine. Only with status error. */
  error: string | null;
  proof: Proof | null;
  change: Change | null;
  submitted_at: string;
  finished_at: string | null;
}

/** `owner/name` for a GitHub URL, `host/owner/name` for anything else. */
export function repoSlug(repo: string): string {
  const clean = repo.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const m = clean.match(/^(?:https?:\/\/|git@)([^/:]+)[/:](.+)$/);
  if (!m) return clean;
  return m[1] === "github.com" ? m[2]! : `${m[1]}/${m[2]}`;
}

/** Only a verified record is sold, so only a verified record can be inside the paid window. */
export function inWindow(record: CairnRecord, now = new Date()): boolean {
  return record.status === "verified" && !isWindowOpen(record, now);
}
