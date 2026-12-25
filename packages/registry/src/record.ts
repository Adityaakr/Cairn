import { z } from "zod";

/**
 * The registry's reading of `record.json`. It is deliberately tolerant: the
 * engine owns the format, so unknown keys are kept and optional facts that a
 * record does not carry stay null instead of being guessed.
 */

export const HANDLE = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i;
export const RECORD_ID = /^[a-z0-9][a-z0-9._-]{0,119}$/i;
export const WINDOW_DAYS = 90;

const num = z.number().nullish().transform((v) => v ?? null);
const str = z.string().nullish().transform((v) => v ?? null);

export const Difficulty = z.looseObject({
  tool_calls: num,
  dollars: num,
  minutes: num,
  human_nudges: num,
});

export const RecordJson = z.looseObject({
  id: z.string().regex(RECORD_ID),
  title: z.string().min(1),
  repo: z.string().min(1),
  commit: z.string().min(1),
  language: str,
  runtime: str,
  check: z.string().min(1),
  error: str,
  status: z.enum(["open", "verified", "rejected"]),
  rejected_reason: str,
  difficulty: Difficulty.nullish().transform((v) => v ?? null),
  proof: z.unknown().optional(),
  contributor: str,
  asked_by: str,
  model: str,
  machine: z.boolean().nullish().transform((v) => v ?? false),
  licence: str,
  created_at: z.string().refine((s) => !Number.isNaN(Date.parse(s)), "not a date"),
  window_until: str,
});
export type RecordJson = z.infer<typeof RecordJson>;

export type AnswerStatus = "queued" | "verifying" | "verified" | "rejected" | "superseded" | "error";

export interface Answer {
  id: string;
  record_id: string;
  handle: string;
  model: string | null;
  note: string | null;
  difficulty: z.infer<typeof Difficulty> | null;
  status: AnswerStatus;
  reason: string | null;
  proof: unknown;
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

/**
 * A verified record sits in the paid window until `window_until`; a contributor
 * who skips the window sets that to a date already past. With no date it is 90
 * days after `created_at`, so a record never opens early because a field was
 * left out.
 */
export function windowState(r: RecordJson, now = Date.now()): { in_window: boolean; opens_at: string | null } {
  if (r.status !== "verified") return { in_window: false, opens_at: null };
  const end = r.window_until ? Date.parse(r.window_until) : Date.parse(r.created_at) + WINDOW_DAYS * 86_400_000;
  if (Number.isNaN(end)) return { in_window: true, opens_at: null };
  return { in_window: end > now, opens_at: new Date(end).toISOString() };
}
