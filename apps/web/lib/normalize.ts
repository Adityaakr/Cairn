import type { Answer, CheckKind, Difficulty, Person, Proof, RecordSummary, Rejection, Run, Side, Status } from "./types";

/**
 * Turns `record.json`, or the registry's shorter cards, into the one shape the
 * pages use. It fills nothing in: what a record does not say stays null.
 */

export const WINDOW_DAYS = 90;
const DAY = 86_400_000;

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
/** Links come from records other people wrote, so only plain web links become an href. */
export const webUrl = (v: unknown): string | null => {
  const s = str(v);
  if (!s || !URL.canParse(s)) return null;
  const { protocol } = new URL(s);
  return protocol === "https:" || protocol === "http:" ? s : null;
};

const STATUSES = new Set(["open", "verified", "rejected"]);
const KINDS = new Set(["test", "types", "lint", "build", "other"]);

/** `owner/name` on GitHub, `host/owner/name` anywhere else. */
export function repoSlug(repo: string): string {
  const clean = repo.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const m = clean.match(/^(?:https?:\/\/|git@)([^/:]+)[/:](.+)$/);
  if (!m) return clean;
  return m[1] === "github.com" ? m[2]! : `${m[1]}/${m[2]}`;
}

function person(v: unknown, machine = false): Person | null {
  if (typeof v === "string" && v) return { handle: v, kind: machine ? "machine" : "person", url: null };
  const o = obj(v);
  const handle = str(o.handle);
  if (!handle) return null;
  const kind = o.kind === "agent" || o.kind === "machine" ? o.kind : "person";
  return { handle, kind, url: webUrl(o.url) };
}

function difficulty(v: unknown): Difficulty | null {
  const o = obj(v);
  const d = {
    toolCalls: num(o.tool_calls),
    costUsd: num(o.cost_usd) ?? num(o.dollars),
    minutes: num(o.minutes),
    humanNudges: num(o.human_nudges),
  };
  return Object.values(d).every((x) => x === null) ? null : d;
}

function run(v: unknown): Run | null {
  const o = obj(v);
  const exitCode = num(o.exit_code);
  if (exitCode === null || (o.side !== "old" && o.side !== "new" && o.side !== "original")) return null;
  const t = obj(o.tests);
  const total = num(t.total);
  return {
    side: o.side as Side,
    attempt: num(o.attempt) ?? 1,
    exitCode,
    timedOut: o.timed_out === true,
    durationMs: num(o.duration_ms),
    tests: total === null ? null : { total, passed: num(t.passed) ?? 0, failed: num(t.failed) ?? 0, skipped: num(t.skipped) ?? 0 },
    log: str(o.log),
  };
}

export function proof(v: unknown): Proof | null {
  const o = obj(v);
  const runs = (Array.isArray(o.runs) ? o.runs : []).map(run).filter((r): r is Run => r !== null);
  if (!runs.length) return null;
  return {
    ranAt: str(o.ran_at),
    platform: str(o.platform),
    runtime: str(o.runtime),
    isolation: str(obj(o.isolation).method),
    runs,
    warnings: list(o.warnings),
  };
}

function rejection(raw: Raw): Rejection | null {
  const o = obj(raw.rejection);
  const message = str(o.message) ?? str(raw.rejected_reason);
  return message ? { code: str(o.code), message, details: list(o.details) } : null;
}

function windowOf(raw: Raw, status: Status, createdAt: string, now: number) {
  if (status !== "verified") return { inWindow: false, opensAt: null };
  if (typeof raw.in_window === "boolean") return { inWindow: raw.in_window, opensAt: raw.in_window ? (str(raw.opens_at) ?? str(raw.window_until)) : null };
  const until = str(raw.window_until);
  // In the engine's format a null window means the contributor opened it at once.
  if (!until && raw.window_until === null && raw.format !== undefined) return { inWindow: false, opensAt: null };
  const end = until ? Date.parse(until) : Date.parse(createdAt) + WINDOW_DAYS * DAY;
  if (Number.isNaN(end)) return { inWindow: true, opensAt: null };
  return { inWindow: end > now, opensAt: new Date(end).toISOString() };
}

export function normalize(value: unknown, now = Date.now()): RecordSummary | null {
  const raw = obj(value);
  const repo = obj(raw.repo);
  const env = obj(raw.environment);
  const runtime = obj(env.runtime);
  const check = obj(raw.check);
  const change = obj(raw.change);
  const source = obj(raw.source);

  const id = str(raw.id);
  const title = str(raw.title);
  const status = str(raw.status);
  const repoUrl = str(repo.url) ?? str(raw.repo);
  const command = str(check.command) ?? str(raw.check);
  const createdAt = str(raw.created_at);
  if (!id || !title || !status || !STATUSES.has(status) || !repoUrl || !command || !createdAt || Number.isNaN(Date.parse(createdAt))) return null;

  const files = num(change.files);
  const kind = str(check.kind) ?? str(raw.check_kind);
  const who = person(raw.contributor, raw.machine === true);
  return {
    id,
    title,
    status: status as Status,
    rejection: status === "rejected" ? rejection(raw) : null,
    repoUrl,
    repoName: repoSlug(repoUrl),
    commit: str(repo.commit) ?? str(raw.commit) ?? "",
    language: str(env.language) ?? str(raw.language),
    runtime: str(runtime.name) ? [str(runtime.name), str(runtime.version)].filter(Boolean).join(" ") : str(raw.runtime),
    packageManager: str(env.package_manager),
    workdir: str(env.workdir),
    lockfile: str(env.lockfile),
    install: str(env.install),
    setup: list(env.setup),
    check: command,
    checkKind: kind && KINDS.has(kind) ? (kind as CheckKind) : null,
    heldFiles: list(check.held_files),
    failure: str(raw.failure) ?? str(raw.error),
    change: files === null ? null : { files, additions: num(change.additions) ?? 0, deletions: num(change.deletions) ?? 0, paths: list(change.paths) },
    difficulty: difficulty(raw.difficulty),
    proof: proof(raw.proof),
    hardened: raw.hardening !== null && raw.hardening !== undefined,
    contributor: who,
    askedBy: person(raw.asked_by),
    source: str(source.kind) ? { kind: str(source.kind)!, url: webUrl(source.url), harness: str(source.harness) } : null,
    licence: str(raw.licence),
    tags: list(raw.tags),
    createdAt,
    ...windowOf(raw, status as Status, createdAt, now),
  };
}

const ANSWER_STATUSES = new Set(["queued", "verifying", "verified", "rejected", "superseded", "error"]);

export function answer(value: unknown): Answer | null {
  const o = obj(value);
  const id = str(o.id);
  const handle = str(o.handle);
  const status = str(o.status);
  if (!id || !handle || !status || !ANSWER_STATUSES.has(status)) return null;
  return {
    id,
    handle,
    harness: str(o.harness),
    model: str(o.model),
    note: str(o.note),
    status: status as Answer["status"],
    reason: str(obj(o.rejection).message) ?? str(o.error) ?? str(o.reason),
    resultId: str(o.result_id),
    submittedAt: str(o.submitted_at) ?? "",
    finishedAt: str(o.finished_at),
  };
}
