export type Status = "open" | "verified" | "rejected";
export type CheckKind = "test" | "types" | "lint" | "build" | "other";
export type Side = "original" | "old" | "new";

export interface Person {
  handle: string;
  kind: "person" | "agent" | "machine";
  url: string | null;
}

/** A null field was not measured. It is shown as "not measured", never as zero. */
export interface Difficulty {
  toolCalls: number | null;
  costUsd: number | null;
  minutes: number | null;
  humanNudges: number | null;
}

export interface Run {
  side: Side;
  attempt: number;
  exitCode: number;
  timedOut: boolean;
  durationMs: number | null;
  tests: { total: number; passed: number; failed: number; skipped: number } | null;
  log: string | null;
}

export interface Proof {
  ranAt: string | null;
  platform: string | null;
  runtime: string | null;
  isolation: string | null;
  runs: Run[];
  warnings: string[];
}

export interface Rejection {
  code: string | null;
  message: string;
  details: string[];
}

export interface RecordSummary {
  id: string;
  title: string;
  status: Status;
  rejection: Rejection | null;
  repoUrl: string;
  repoName: string;
  commit: string;
  language: string | null;
  runtime: string | null;
  packageManager: string | null;
  workdir: string | null;
  lockfile: string | null;
  install: string | null;
  setup: string[];
  check: string;
  checkKind: CheckKind | null;
  heldFiles: string[];
  failure: string | null;
  change: { files: number; additions: number; deletions: number; paths: string[] } | null;
  difficulty: Difficulty | null;
  proof: Proof | null;
  hardened: boolean;
  contributor: Person | null;
  askedBy: Person | null;
  source: { kind: string; url: string | null; harness: string | null } | null;
  licence: string | null;
  tags: string[];
  createdAt: string;
  /** Whether the runnable task is still with buyers, and when it opens to everyone. */
  inWindow: boolean;
  opensAt: string | null;
}

export interface Answer {
  id: string;
  handle: string;
  /** What the solver says it was made in, such as claude-code, and the model that wrote it. */
  harness: string | null;
  model: string | null;
  note: string | null;
  status: "queued" | "verifying" | "verified" | "rejected" | "superseded" | "error";
  reason: string | null;
  /** The solved record this answer became. */
  resultId: string | null;
  submittedAt: string;
  finishedAt: string | null;
}

export interface RecordDetail extends RecordSummary {
  instruction: string;
  patch: string | null;
  answers: Answer[];
  files: string[];
  withheld: string[];
  /** Log text by path, for the logs that are public. */
  logs: Record<string, string>;
}

export interface Hit extends RecordSummary {
  /** Lines of the failing output that match the query. */
  matched: string[];
}

export interface Ref {
  id: string;
  title: string;
  repoName: string;
  status: Status;
  at: string;
}

export interface Profile {
  handle: string;
  machine: boolean;
  url: string | null;
  contributions: Ref[];
  solves: Ref[];
  asks: Ref[];
  attempts: { total: number; verified: number; rejected: number };
}

export interface BoardRow {
  rank: number;
  name: string;
  solves: number;
  attempts: number;
  lastSolvedAt: string | null;
}

export interface Scoreboard {
  solvers: BoardRow[];
  harnesses: BoardRow[];
  models: BoardRow[];
  /** One harness running one model. */
  agents: BoardRow[];
  contributors: { name: string; records: number; machine: boolean }[];
  openRecords: number;
}

export interface Feed {
  fresh: RecordSummary[];
  free: RecordSummary[];
}

export interface Filters {
  status?: Status;
  language?: string;
}
