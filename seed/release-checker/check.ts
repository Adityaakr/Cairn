// The release checker: a machine contributor. For each watched repo it moves one direct dependency
// to its newest release. If a check that was green turns red, it writes a capture with no fix,
// which the engine turns into an open record.
// Usage: node check.ts <watch.json> <clones dir> <work dir> <captures dir> [repo]
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { captureSchema, type CaptureInput } from "@cairn/format";
import { installOverride, installPlan, type Plan } from "../lib/project.ts";
import { run } from "../lib/sandbox.ts";
import { isBreaking, pythonDirect, uvPins } from "./versions.ts";

interface Watched { repo: string; licence: string; lockfile: string; checks: ("test" | "types")[]; skip?: string[] }

const [watchFile, clones, work, out, only] = process.argv.slice(2);
if (!watchFile || !clones || !work || !out) throw new Error("usage: check.ts <watch.json> <clones> <work> <captures> [repo]");
const MAX_BUMPS = 12;
const INSTALL_MS = 180_000;

async function latest(python: boolean, name: string): Promise<string | undefined> {
  const url = python ? `https://pypi.org/pypi/${name}/json` : `https://registry.npmjs.org/${name.replace("/", "%2f")}/latest`;
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
  if (!response?.ok) return undefined;
  const body = (await response.json()) as { version?: string; info?: { version: string } };
  return python ? body.info?.version : body.version;
}

async function watch(target: Watched): Promise<void> {
  const python = target.lockfile === "uv.lock";
  const slug = target.repo.replace("/", "-").toLowerCase();
  const job = join(work!, `release-${slug}`);
  rmSync(job, { recursive: true, force: true });
  mkdirSync(join(job, "tmp"), { recursive: true });
  const dir = join(job, "repo");
  const git = (...args: string[]) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
  const log = (message: string) => {
    console.log(`${target.repo}: ${message}`);
    appendFileSync(join(out!, "log.jsonl"), JSON.stringify({ at: new Date().toISOString(), repo: target.repo, message }) + "\n");
  };
  try {
    execFileSync("git", ["clone", "-q", "--shared", join(clones!, target.repo.replace("/", "_")), dir]);
    const commit = git("rev-parse", "HEAD").trim();
    const plan: Plan = await installPlan(work!, dir, target.lockfile);
    const install = () => run(plan.install, { cwd: dir, work: work!, network: true, timeoutMs: INSTALL_MS });
    const commands = {
      test: plan.exec,
      types: ["node_modules/.bin/tsc", "--noEmit"],
    };
    const check = (kind: "test" | "types") => run(commands[kind], { cwd: dir, work: work!, network: false });
    if ((await install()).exitCode !== 0) return log("the lockfile install failed, so nothing was checked");
    const green: ("test" | "types")[] = [];
    for (const kind of target.checks) {
      const result = await check(kind);
      if (result.exitCode === 0) green.push(kind);
      else log(`${kind} is already red at ${commit.slice(0, 7)}, so it cannot show a break`);
    }
    if (!green.length) return;

    const installed = new Map<string, string>();
    if (python) {
      const pins = uvPins(readFileSync(join(dir, "uv.lock"), "utf8"));
      for (const name of pythonDirect(readFileSync(join(dir, "pyproject.toml"), "utf8"))) {
        if (pins.has(name)) installed.set(name, pins.get(name)!);
      }
    } else {
      const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
      for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
        const manifest = join(dir, "node_modules", name, "package.json");
        if (existsSync(manifest)) installed.set(name, JSON.parse(readFileSync(manifest, "utf8")).version);
      }
    }
    const newest = await Promise.all([...installed].filter(([n]) => !target.skip?.includes(n)).map(async ([name, from]) => ({ name, from, to: await latest(python, name) })));
    const bumps = newest.filter((b): b is typeof b & { to: string } => !!b.to && isBreaking(b.from, b.to)).slice(0, MAX_BUMPS);
    log(`${green.join(" and ")} green at ${commit.slice(0, 7)}, ${bumps.length} breaking release(s) to try`);

    for (const { name, from, to } of bumps) {
      git("checkout", "-q", "-f", "HEAD");
      const pkg = python ? {} : JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
      const dev = !pkg.dependencies?.[name];
      const manager = plan.install[0]!;
      const bump = python ? ["uv", "lock", "--upgrade-package", `${name}==${to}`]
        : target.lockfile === "package-lock.json" ? ["npm", "install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund", dev ? "-D" : "-P", `${name}@${to}`]
        : target.lockfile === "yarn.lock" ? [manager, "up", "--mode=update-lockfile", `${name}@${to}`]
        : [manager, "add", "--lockfile-only", "--ignore-scripts", dev ? "-D" : "-P", `${name}@${to}`];
      const moved = await run(bump, { cwd: dir, work: work!, network: true, timeoutMs: INSTALL_MS });
      const patch = git("diff", "--binary", "HEAD");
      if (moved.exitCode !== 0 || !patch) { log(`${name} ${from} to ${to}: the repo's own ranges refuse it`); continue; }
      if (python && uvPins(readFileSync(join(dir, "uv.lock"), "utf8")).get(name) !== to) { log(`${name} ${to}: not selected by the lock`); continue; }
      if ((await install()).exitCode !== 0) { log(`${name} ${from} to ${to}: install failed`); continue; }
      for (const kind of green) {
        const first = await check(kind);
        if (first.exitCode === 0) { log(`${name} ${from} to ${to}: ${kind} still green`); continue; }
        if (first.timedOut || (await check(kind)).exitCode === 0) { log(`${name} ${from} to ${to}: ${kind} is not stable, not filed`); continue; }
        const command = commands[kind].map((part) => part.replace(/^node_modules\/\.bin\//, "npx ").replace(/^\.venv\/bin\//, "")).join(" ");
        const capture: CaptureInput = {
          format: "cairn.capture/1",
          title: `${name} ${to} turns the ${kind === "test" ? "tests" : "type check"} of ${target.repo} red`,
          problem: [
            `At this commit \`${command}\` passes with ${name} ${from}, the version in the lockfile.`,
            `With ${name} ${to} and nothing else asked for, it fails. Make it pass with ${name} ${to} still installed.`,
          ].join("\n\n"),
          repo: { url: `https://github.com/${target.repo}`, commit },
          licence: target.licence,
          environment: python
            ? { language: "python", runtime: { name: "python", version: "3.12" }, install: plan.install.join(" ").replace(" --python 3.12", "") }
            : { language: "typescript", install: installOverride(readFileSync(join(dir, "package.json"), "utf8")) },
          check: { command, kind },
          before: { patch: "before.patch" },
          contributor: { handle: "release-checker", kind: "machine" },
          source: { kind: "release_check", url: python ? `https://pypi.org/project/${name}/${to}/` : `https://www.npmjs.com/package/${name}/v/${to}` },
          tags: [name.toLowerCase(), "breaking-release"],
          created_at: new Date().toISOString(),
          window: false,
        };
        captureSchema.parse(capture);
        const folder = join(out!, `${slug}-${name.replace(/[@/]/g, "-").replace(/^-+/, "")}-${kind}`);
        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, "capture.json"), JSON.stringify(capture, null, 2) + "\n");
        writeFileSync(join(folder, "before.patch"), patch);
        writeFileSync(join(folder, "output.txt"), first.output.slice(-4000));
        log(`${name} ${from} to ${to}: ${kind} went red, capture written`);
      }
    }
  } catch (error) {
    log(`stopped: ${error instanceof Error ? error.message.slice(0, 300) : error}`);
  } finally {
    rmSync(job, { recursive: true, force: true });
  }
}

mkdirSync(out, { recursive: true });
const targets: Watched[] = JSON.parse(readFileSync(watchFile, "utf8"));
for (const target of targets) if (!only || target.repo === only) await watch(target);
