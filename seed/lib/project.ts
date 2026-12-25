import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { run, type RunResult } from "./sandbox.ts";

export interface SideRun { exitCode: number; ms: number; passed: string[]; failed: string[] }

/** pnpm 12 cannot open its store lock inside the sandbox. Version 11 reads the same lockfile. */
export const PNPM_11 = "pnpm_config_pm_on_fail=ignore npx -y pnpm@11.26.0 install --frozen-lockfile --ignore-scripts";

/** The install a capture must ask for because the repo pins pnpm 12, or null. */
export function installOverride(manifest: string): string | null {
  return Number(/"packageManager":\s*"pnpm@(\d+)/.exec(manifest)?.[1] ?? 0) >= 12 ? PNPM_11 : null;
}

export class Skip extends Error {}

const tools = new Map<string, Promise<string>>();
/** Installs one pinned package manager, once, and returns the path of its command. */
export function tool(work: string, name: string, pkg: string, version: string): Promise<string> {
  const key = `${pkg}@${version}`;
  const prefix = join(work, "home", "tools", `${name}-${version}`);
  const bin = join(prefix, "node_modules", ".bin", name);
  if (!tools.has(key)) tools.set(key, (async () => {
    if (existsSync(bin)) return bin;
    mkdirSync(prefix, { recursive: true });
    const result = await run(["npm", "install", "--no-audit", "--no-fund", "--prefix", prefix, key], { cwd: work, work, network: true });
    if (result.exitCode !== 0) throw new Skip(`could not install ${key}`);
    return bin;
  })());
  return tools.get(key)!;
}

export interface Plan { install: string[]; exec: string[]; runtime: string }

/** How to install a checkout from its lockfile, and how to start its test runner. */
export async function installPlan(work: string, dir: string, lockfile: string): Promise<Plan> {
  const node = `node ${process.versions.node}`;
  if (lockfile === "uv.lock") {
    const project = readFileSync(join(dir, "pyproject.toml"), "utf8");
    const section = project.split(/^\[dependency-groups\]\s*$/m)[1]?.split(/^\[(?!\[)[a-z]/m)[0] ?? "";
    const groups = [...section.matchAll(/^([\w-]+)\s*=/gm)].map((m) => m[1]!).filter((g) => /^(tests?|testing|dev)$/.test(g));
    // A dev group often pulls in linters and type checkers that a test run never uses.
    const wanted = groups.some((g) => g !== "dev") ? groups.filter((g) => g !== "dev") : groups;
    const extras = /^\[project\.optional-dependencies\]/m.test(project) ? ["--all-extras"] : [];
    return {
      install: ["uv", "sync", "--frozen", "--no-default-groups", "--python", "3.12", ...extras, ...wanted.flatMap((g) => ["--group", g])],
      exec: [".venv/bin/python", "-m", "pytest"], runtime: "python 3.12",
    };
  }
  if (lockfile === "poetry.lock") throw new Skip("poetry lockfiles are not supported");
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const [manager, version] = String(pkg.packageManager ?? "").split("+")[0]!.split("@");
  const all = { ...pkg.dependencies, ...pkg.devDependencies };
  const runner = all.vitest ? "vitest" : all.jest ? "jest" : undefined;
  if (!runner) throw new Skip("no vitest or jest at the root");
  const bin = runner === "vitest" ? ["vitest", "run"] : ["jest"];
  switch (lockfile) {
    case "pnpm-lock.yaml": {
      const format = /lockfileVersion: '?(\d+)/.exec(readFileSync(join(dir, lockfile), "utf8"))?.[1];
      const pinned = manager === "pnpm" ? version! : Number(format) >= 9 ? "9" : "8";
      // pnpm 12 locks its store in a way the sandbox refuses. Version 11 reads the same lockfile.
      const pnpm = [await tool(work, "pnpm", "pnpm", Number(pinned.split(".")[0]) >= 12 ? "11.26.0" : pinned)];
      return { install: [...pnpm, "install", "--frozen-lockfile", "--ignore-scripts"], exec: [`node_modules/.bin/${bin[0]}`, ...bin.slice(1)], runtime: node };
    }
    case "package-lock.json":
      return { install: ["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"], exec: [`node_modules/.bin/${bin[0]}`, ...bin.slice(1)], runtime: node };
    case "yarn.lock": {
      if (manager !== "yarn") throw new Skip("yarn version not pinned");
      const yarn = [await tool(work, "yarn", "@yarnpkg/cli-dist", version!)];
      return { install: [...yarn, "install", "--immutable", "--mode=skip-build"], exec: [...yarn, ...bin], runtime: node };
    }
    default: throw new Skip(`lockfile ${lockfile} not supported`);
  }
}

/** Runs test files with no network and reads which cases passed and failed. */
export async function check(work: string, dir: string, jobWork: string, exec: string[], tests: string[]): Promise<SideRun & { raw: RunResult }> {
  const report = join(jobWork, "tmp", "report");
  rmSync(report, { force: true });
  const python = exec.includes("pytest");
  const reporter = python ? ["-q", "-p", "no:cacheprovider", `--junitxml=${report}`]
    : exec.some((a) => a.endsWith("jest")) ? ["--json", `--outputFile=${report}`]
    : ["--reporter=json", `--outputFile=${report}`, "--coverage.enabled=false"];
  const raw = await run([...exec, ...tests, ...reporter], { cwd: dir, work, network: false, env: { TMPDIR: join(jobWork, "tmp") } });
  const passed: string[] = [];
  const failed: string[] = [];
  if (existsSync(report)) {
    const text = readFileSync(report, "utf8");
    if (python) {
      for (const m of text.matchAll(/<testcase classname="([^"]*)" name="([^"]*)"[^>]*?(\/>|>([\s\S]*?)<\/testcase>)/g)) {
        const body = m[4] ?? "";
        if (/<skipped/.test(body)) continue;
        (/<(failure|error)/.test(body) ? failed : passed).push(`${m[1]}::${m[2]}`);
      }
    } else {
      for (const file of JSON.parse(text).testResults) for (const t of file.assertionResults) {
        if (t.status === "passed") passed.push(t.fullName.trim());
        else if (t.status === "failed") failed.push(t.fullName.trim());
      }
    }
  }
  return { exitCode: raw.exitCode, ms: raw.ms, passed, failed, raw };
}
