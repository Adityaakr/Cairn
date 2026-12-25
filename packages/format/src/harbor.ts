import { parse, stringify } from "smol-toml";
import { z } from "zod";
import type { CairnRecord, Environment } from "./schema.js";

/** The Harbor task schema version these files follow. */
export const HARBOR_SCHEMA_VERSION = "1.4";
export const HARBOR_ORG = "cairn";

/** The parts of Harbor's task.toml that a Cairn record uses. Unknown keys pass, as Harbor allows. */
export const harborTaskSchema = z.looseObject({
  schema_version: z.string(),
  task: z.looseObject({
    name: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*\/[a-zA-Z0-9][a-zA-Z0-9._-]*$/),
    description: z.string().optional(),
    keywords: z.array(z.string()).optional(),
  }),
  metadata: z.looseObject({ cairn: z.looseObject({ id: z.string(), commit: z.string() }) }),
  environment: z.looseObject({ network_mode: z.enum(["no-network", "public", "allowlist"]) }),
  verifier: z.looseObject({ network_mode: z.literal("no-network"), timeout_sec: z.number().positive() }),
});

export function parseTaskToml(text: string): z.output<typeof harborTaskSchema> {
  return harborTaskSchema.parse(parse(text));
}

export function renderTaskToml(record: CairnRecord): string {
  return `${stringify({
    schema_version: HARBOR_SCHEMA_VERSION,
    task: {
      name: `${HARBOR_ORG}/${record.id}`,
      description: record.title,
      authors: [{ name: record.contributor.handle }],
      keywords: [record.environment.language, record.check.kind, ...record.tags],
    },
    metadata: {
      cairn: {
        id: record.id,
        status: record.status,
        repo: record.repo.url,
        commit: record.repo.commit,
        licence: record.licence,
        check: record.check.command,
      },
      // The check runs in the repo the agent edited, so the verifier shares its container.
      harbor: { lint: { ignore: ["shared-verifier"] } },
    },
    environment: { network_mode: "public", build_timeout_sec: 1800, cpus: 2, memory_mb: 4096, storage_mb: 10240 },
    agent: { timeout_sec: 3600 },
    verifier: { environment_mode: "shared", network_mode: "no-network", timeout_sec: record.check.timeout_sec + 60 },
  })}\n`;
}

/** Quotes a value for a POSIX shell. */
export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

export function renderInstruction(record: CairnRecord, problem: string | null): string {
  const where = record.environment.workdir === "." ? "`/app`" : `\`/app/${record.environment.workdir}\``;
  const parts = [`# ${record.title}`];
  if (problem?.trim()) parts.push(problem.trim());
  parts.push(`The repo is in \`/app\`. This check fails when run from ${where}:`, fence(record.check.command, "sh"));
  if (record.failure?.trim()) parts.push("It ends with:", fence(record.failure.trim(), "text"));
  parts.push("Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.");
  return `${parts.join("\n\n")}\n`;
}

function fence(text: string, language: string): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((match) => match[0].length));
  const ticks = "`".repeat(longest + 1);
  return `${ticks}${language}\n${text}\n${ticks}`;
}

/** Shell lines that install dependencies, run from the folder that holds the lockfile. */
export function installCommands(environment: Environment): string[] {
  if (environment.install) return [environment.install];
  switch (environment.package_manager) {
    case "npm":
      return ["npm ci"];
    case "pnpm":
      return ["pnpm install --frozen-lockfile"];
    case "yarn":
      return ["if yarn --version | grep -q '^1\\.'; then yarn install --frozen-lockfile; else yarn install --immutable; fi"];
    case "uv":
      return ["uv sync --frozen"];
    case "pip":
      return ["uv venv --allow-existing .venv", "uv pip install --python .venv -r /opt/cairn/requirements.lock", "if [ -f pyproject.toml ] || [ -f setup.py ]; then uv pip install --python .venv --no-deps -e .; fi"];
  }
}

function inDir(dir: string, command: string): string {
  return dir === "/app" ? command : `cd ${shellQuote(dir)} && ${command}`;
}

function appDir(relative: string): string {
  return relative === "." || relative === "" ? "/app" : `/app/${relative}`;
}

function installDir(environment: Environment): string {
  if (environment.install || !environment.lockfile) return appDir(environment.workdir);
  const slash = environment.lockfile.lastIndexOf("/");
  return appDir(slash === -1 ? "." : environment.lockfile.slice(0, slash));
}

/**
 * The agent's starting point: the commit, the state it was in when the check failed, and its dependencies.
 * `locks` names files in environment/ that stand in for a lockfile the repo does not have.
 */
export function renderDockerfile(record: CairnRecord, locks: string[] = []): string {
  const env = record.environment;
  const node = env.runtime.name === "node";
  const dir = installDir(env);
  const lines = [
    node ? `FROM node:${env.runtime.version}-bookworm-slim` : `FROM python:${env.runtime.version}-slim-bookworm`,
    "RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates build-essential && rm -rf /var/lib/apt/lists/*",
  ];
  if (node) lines.push("RUN corepack enable || npm install -g corepack && corepack enable", "ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=1");
  else lines.push("COPY --from=ghcr.io/astral-sh/uv:0.9.7 /uv /usr/local/bin/uv", `ENV CI=1 VIRTUAL_ENV=${dir}/.venv PATH=${dir}/.venv/bin:$PATH`);
  lines.push(
    "WORKDIR /app",
    `RUN git init -q . && git remote add origin ${shellQuote(record.repo.url)} && git fetch -q --depth 1 origin ${record.repo.commit} && git checkout -q FETCH_HEAD`,
    "COPY . /opt/cairn/",
    "RUN if [ -s /opt/cairn/before.patch ]; then git apply --binary --whitespace=nowarn /opt/cairn/before.patch; fi",
  );
  if (locks.includes("package-lock.json")) lines.push(`RUN cp /opt/cairn/package-lock.json ${shellQuote(`${dir}/package-lock.json`)}`);
  for (const command of installCommands(env)) lines.push(`RUN ${inDir(dir, command)}`);
  for (const command of env.setup) lines.push(`RUN ${inDir(appDir(env.workdir), command)}`);
  return `${lines.join("\n")}\n`;
}

/** Harbor's verifier: put the final tests in place, run the check, write the reward. */
export function renderTestScript(record: CairnRecord): string {
  const lines = [
    "#!/bin/bash",
    "# Holds the test still: the final version of every test file replaces whatever is in the repo.",
    "mkdir -p /logs/verifier",
    "echo 0 > /logs/verifier/reward.txt",
    "if [ -d /tests/files ]; then cp -R /tests/files/. /app/; fi",
  ];
  for (const path of record.check.removed_files) lines.push(`rm -f ${shellQuote(`/app/${path}`)}`);
  lines.push(`cd ${shellQuote(appDir(record.environment.workdir))} || exit 1`);
  // Setup output, such as a build, has to come from the code being judged.
  const steps = [...record.environment.setup, record.check.command].map((command) => `bash -c ${shellQuote(command)}`);
  lines.push(
    `${steps.join(" && ")} || exit 0`,
    "# Buyers get a hidden test during the paid window. It joins this folder when the window opens.",
    "if [ -f /tests/hidden.sh ]; then bash /tests/hidden.sh || exit 0; fi",
    "echo 1 > /logs/verifier/reward.txt",
  );
  return `${lines.join("\n")}\n`;
}

/** Harbor's oracle: apply the change, and reinstall if it touched the dependencies. */
export function renderSolveScript(record: CairnRecord): string {
  const lines = ["#!/bin/bash", "set -euo pipefail", "cd /app", "git apply --binary --whitespace=nowarn /solution/change.patch"];
  const touchesDependencies = record.change?.paths.some((path) =>
    /(^|\/)(package\.json|package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|pyproject\.toml|uv\.lock|requirements[^/]*\.txt)$/.test(path),
  );
  if (touchesDependencies) {
    lines.push(`cd ${shellQuote(installDir(record.environment))}`, "if [ -f /solution/requirements.lock ]; then cp /solution/requirements.lock /opt/cairn/requirements.lock; fi");
    lines.push("if [ -f /solution/package-lock.json ]; then cp /solution/package-lock.json package-lock.json; fi");
    lines.push(...installCommands(record.environment));
  }
  return `${lines.join("\n")}\n`;
}
