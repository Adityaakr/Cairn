import { z } from "zod";

export const RECORD_FORMAT = "cairn.record/1";
export const CAPTURE_FORMAT = "cairn.capture/1";
/** Days a runnable task stays with buyers before it opens to everyone. */
export const WINDOW_DAYS = 90;
/** The doc's line for a hard case: ten or more tool calls between red and green. */
export const HARD_TOOL_CALLS = 10;

const ID = /^[a-z0-9](?:[a-z0-9-]{1,78})[a-z0-9]$/;
const COMMIT = /^[0-9a-f]{40}$/;
const HANDLE = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,38})$/;

/** True for a path that stays inside the folder it is resolved against. */
export function isSafeRelativePath(path: string): boolean {
  if (path === "" || path.startsWith("/") || path.includes("\\") || path.includes("\0")) return false;
  return path.split("/").every((part) => part !== "" && part !== "." && part !== ".." && part !== ".git");
}

const relativePath = z.string().refine(isSafeRelativePath, "must be a relative path inside the folder");
const workdir = z.string().refine((p) => p === "." || isSafeRelativePath(p), "must be . or a relative path inside the repo");
const timestamp = z.iso.datetime({ offset: true });
const httpsUrl = z.url({ protocol: /^https$/ });
const oneLine = (max: number) =>
  z.string().trim().min(1).max(max).refine((s) => !/[\r\n]/.test(s), "must be one line");

/** The program that ran the agent, such as claude-code, opencode or openhands. */
export const harnessSchema = oneLine(80);
/** The model the agent used, by the name its maker gives it. */
export const modelSchema = oneLine(80);

/** A public HTTPS repo URL with no credentials. The engine also proves it is public, by cloning without any. */
export const repoUrlSchema = httpsUrl.refine((value) => {
  // zod runs this even when the URL check above has already failed.
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.username === "" && url.password === "" && url.search === "" && url.hash === "";
}, "must be a plain https URL with no credentials, query or fragment");

export const repoSchema = z.strictObject({
  url: repoUrlSchema,
  commit: z.string().regex(COMMIT, "must be a full 40-character commit hash"),
});

export const environmentSchema = z.strictObject({
  language: z.enum(["typescript", "python"]),
  runtime: z.strictObject({
    name: z.enum(["node", "python"]),
    version: z.string().regex(/^\d+(\.\d+){0,2}$/, "must look like 22 or 3.12 or 22.11.0"),
  }),
  package_manager: z.enum(["npm", "pnpm", "yarn", "uv", "pip"]),
  /** Where the check runs, relative to the repo root. */
  workdir: workdir.default("."),
  /** The lockfile the install used, relative to the repo root. Null if the repo has none. */
  lockfile: relativePath.nullable().default(null),
  /** Replaces the default install command, for repos that need something else. */
  install: oneLine(500).nullable().default(null),
  /** Commands run after install and before the check, with no network. For example a build. */
  setup: z.array(oneLine(500)).max(10).default([]),
});

export const checkKindSchema = z.enum(["test", "types", "lint", "build", "other"]);

export const checkSchema = z.strictObject({
  command: oneLine(1000),
  kind: checkKindSchema,
  timeout_sec: z.number().int().positive().max(3600).default(600),
  /** Test files held still: the final version of each is used on both sides. Copies live in tests/files/. */
  held_files: z.array(relativePath).default([]),
  /** Test files that the final version removed because their cases moved elsewhere. */
  removed_files: z.array(relativePath).default([]),
});

export const changeSchema = z.strictObject({
  files: z.number().int().nonnegative(),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  paths: z.array(relativePath),
});

/** What the session really took. A null field was not measured, and is never guessed. */
export const difficultySchema = z.strictObject({
  tool_calls: z.number().int().nonnegative().nullable(),
  cost_usd: z.number().nonnegative().nullable(),
  minutes: z.number().nonnegative().nullable(),
  human_nudges: z.number().int().nonnegative().nullable(),
  /** Ten or more tool calls. Null when tool calls were not measured. */
  hard: z.boolean().nullable(),
});

export const testCountsSchema = z.strictObject({
  total: z.number().int().nonnegative(),
  passed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});

export const runSchema = z.strictObject({
  /** old: the code before the fix. new: the code after it. original: the old code with its own old tests. */
  side: z.enum(["original", "old", "new"]),
  attempt: z.number().int().positive(),
  exit_code: z.number().int(),
  timed_out: z.boolean().default(false),
  duration_ms: z.number().int().nonnegative(),
  /** Null when the check is not a test run, or its output could not be read. */
  tests: testCountsSchema.nullable(),
  log: relativePath.nullable(),
});

export const proofSchema = z.strictObject({
  ran_at: timestamp,
  engine: z.string().min(1),
  platform: z.string().min(1),
  /** The runtime that really ran the check, which can differ from the one captured. */
  runtime: z.string().min(1),
  isolation: z.strictObject({
    network: z.literal("denied"),
    method: z.enum(["sandbox-exec", "bubblewrap", "unshare", "docker"]),
  }),
  runs: z.array(runSchema).min(1),
  warnings: z.array(z.string()).default([]),
});

export const rejectionCodeSchema = z.enum([
  "rebuild_failed",
  "install_failed",
  "setup_failed",
  "check_not_runnable",
  "old_passes",
  "new_fails",
  "unstable",
  "test_file_removed",
  "test_case_removed",
  "test_list_shrunk",
  "test_skipped",
  "no_tests_ran",
  "no_code_change",
  "question_changed",
  "needs_network",
  "timed_out",
  "secret_found",
  "cheatable",
]);

export const rejectionSchema = z.strictObject({
  code: rejectionCodeSchema,
  message: z.string().min(1),
  details: z.array(z.string()).default([]),
});

export const contributorSchema = z.strictObject({
  handle: z.string().regex(HANDLE, "must be 1 to 39 letters, digits, dots, dashes or underscores"),
  kind: z.enum(["person", "agent", "machine"]).default("person"),
  url: httpsUrl.nullable().default(null),
});

export const sourceSchema = z.strictObject({
  /** session: caught live. ask: an open record. mined: from public Git history. release_check: the release checker. */
  kind: z.enum(["session", "ask", "mined", "release_check"]),
  url: httpsUrl.nullable().default(null),
  /** What the fix was made in. On an answered record it is the solver's, as they named it. */
  harness: harnessSchema.nullable().default(null),
});

export const hardeningSchema = z.strictObject({
  hidden_test_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** False while the hidden test is withheld during the buyer window. */
  hidden_test_included: z.boolean(),
  writer: z.string().min(1),
  attacker: z.string().min(1),
  attempts: z.number().int().positive(),
});

const licence = z.string().trim().min(1).max(100);
const title = oneLine(140);
const tags = z.array(z.string().regex(/^[a-z0-9@][a-z0-9@/._-]{0,59}$/)).max(12).default([]);

export const recordSchema = z
  .strictObject({
    format: z.literal(RECORD_FORMAT),
    id: z.string().regex(ID, "must be 3 to 80 lowercase letters, digits and dashes"),
    title,
    status: z.enum(["open", "verified", "rejected"]),
    rejection: rejectionSchema.nullable(),
    repo: repoSchema,
    /** SPDX id of the repo's licence, or NOASSERTION. */
    licence,
    environment: environmentSchema,
    check: checkSchema,
    /** The end of the failing output, cleaned of local paths. This is what an agent searches with. */
    failure: z.string().max(4000).nullable(),
    change: changeSchema.nullable(),
    difficulty: difficultySchema.nullable(),
    proof: proofSchema.nullable(),
    hardening: hardeningSchema.nullable().default(null),
    contributor: contributorSchema,
    /** Who asked, when this record answers an open one. */
    asked_by: contributorSchema.nullable().default(null),
    source: sourceSchema,
    tags,
    created_at: timestamp,
    /** When the paid window ends. Null means the contributor opened it at once. */
    window_until: timestamp.nullable(),
  })
  .superRefine((record, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const runs = record.proof?.runs ?? [];
    const old = runs.filter((run) => run.side === "old");
    const fresh = runs.filter((run) => run.side === "new");

    if ((record.environment.runtime.name === "node") !== (record.environment.language === "typescript")) {
      issue("environment", "typescript runs on node and python runs on python");
    }
    if (record.status === "rejected" && !record.rejection) issue("rejection", "a rejected record needs a reason");
    if (record.status !== "rejected" && record.rejection) issue("rejection", "only a rejected record has a reason");
    if (record.status === "open") {
      if (record.change) issue("change", "an open record has no change yet");
      if (fresh.length > 0) issue("proof", "an open record has no run on fixed code");
    }
    if (record.status === "verified") {
      if (!record.change || record.change.files === 0) issue("change", "a verified record needs a change");
      if (old.length < 2 || old.some((run) => run.exit_code === 0 || run.timed_out)) {
        issue("proof", "a verified record needs two runs that fail on the old code");
      }
      if (fresh.length < 2 || fresh.some((run) => run.exit_code !== 0 || run.timed_out)) {
        issue("proof", "a verified record needs two runs that pass on the new code");
      }
    }
    if (record.window_until && Date.parse(record.window_until) < Date.parse(record.created_at)) {
      issue("window_until", "must not be before created_at");
    }
  });

/** One moment of the working tree, relative to the commit: a patch file, or a folder of whole files. */
export const captureStateSchema = z.union([
  z.strictObject({ patch: relativePath }),
  z.strictObject({ files: relativePath, deleted: z.array(relativePath).default([]) }),
]);

export const sessionSchema = z.strictObject({
  harness: harnessSchema.nullable().default(null),
  started_at: timestamp.nullable().default(null),
  ended_at: timestamp.nullable().default(null),
  tool_calls: z.number().int().nonnegative().nullable().default(null),
  cost_usd: z.number().nonnegative().nullable().default(null),
  human_nudges: z.number().int().nonnegative().nullable().default(null),
});

/** What a plugin, the CLI or the seed miner hands to the engine: capture.json plus the files it names. */
export const captureSchema = z.strictObject({
  format: z.literal(CAPTURE_FORMAT),
  title,
  /** The problem in the asker's words. Goes into instruction.md. */
  problem: z.string().max(20_000).nullable().default(null),
  repo: repoSchema,
  licence: licence.nullable().default(null),
  environment: z.strictObject({
    language: environmentSchema.shape.language,
    /** Left out, the engine reads it from the repo. */
    runtime: environmentSchema.shape.runtime.nullable().default(null),
    package_manager: environmentSchema.shape.package_manager.nullable().default(null),
    workdir: environmentSchema.shape.workdir,
    install: environmentSchema.shape.install,
    setup: environmentSchema.shape.setup,
  }),
  check: z.strictObject({
    command: checkSchema.shape.command,
    kind: checkKindSchema.nullable().default(null),
    timeout_sec: checkSchema.shape.timeout_sec,
  }),
  /** The tree when the check failed. Null means the commit as it is. */
  before: captureStateSchema.nullable().default(null),
  /** The tree when the check passed. Null makes this an open record. */
  after: captureStateSchema.nullable().default(null),
  session: sessionSchema.nullable().default(null),
  contributor: contributorSchema,
  source: sourceSchema,
  tags,
  created_at: timestamp,
  /** False skips the 90-day window and opens everything at once. */
  window: z.boolean().default(true),
});

export type CairnRecord = z.output<typeof recordSchema>;
export type Capture = z.output<typeof captureSchema>;
export type CaptureInput = z.input<typeof captureSchema>;
export type CaptureState = z.output<typeof captureStateSchema>;
export type Session = z.output<typeof sessionSchema>;
export type Difficulty = z.output<typeof difficultySchema>;
export type Environment = z.output<typeof environmentSchema>;
export type Check = z.output<typeof checkSchema>;
export type CheckKind = z.output<typeof checkKindSchema>;
export type Change = z.output<typeof changeSchema>;
export type Proof = z.output<typeof proofSchema>;
export type Run = z.output<typeof runSchema>;
export type TestCounts = z.output<typeof testCountsSchema>;
export type Rejection = z.output<typeof rejectionSchema>;
export type RejectionCode = z.output<typeof rejectionCodeSchema>;
export type Contributor = z.output<typeof contributorSchema>;
export type Hardening = z.output<typeof hardeningSchema>;
