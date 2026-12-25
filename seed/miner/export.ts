// Turns proven commits into captures for the engine. Only commits with an entry in titles.json go
// out, because each title and problem is written by hand from the real diff and failure.
// Usage: node export.ts <out.jsonl> <clones dir> <captures dir>
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { captureSchema, type CaptureInput } from "@cairn/format";
import { installOverride } from "../lib/project.ts";

interface Title { title: string; problem: string; licence: string; tags: string[] }
interface Result {
  id: string; repo: string; commit: string; parent: string; author: string;
  outcome: string; kind?: "types"; command?: string[]; install?: string[]; runtime?: string;
}

const EMAIL = /[A-Za-z0-9][\w.%+-]*@(?!example\.)[\w-]+(\.[\w-]+)*\.[a-z]{2,}/;
const [results, clones, out] = process.argv.slice(2) as [string, string, string];
if (!results || !clones || !out) throw new Error("usage: export.ts <out.jsonl> <clones> <captures>");
function manifest(r: Result): string {
  if (r.runtime!.startsWith("python")) return "";
  return execFileSync("git", ["-C", join(clones, r.repo.replace("/", "_")), "show", `${r.parent}:package.json`], { encoding: "utf8" });
}

const titles: Record<string, Title> = JSON.parse(readFileSync(new URL("./titles.json", import.meta.url), "utf8"));

for (const line of readFileSync(results, "utf8").split("\n").filter(Boolean)) {
  const r: Result = JSON.parse(line);
  const entry = titles[r.id];
  if (!entry || !r.command || existsSync(join(out, r.id, "capture.json"))) continue;
  const python = r.runtime!.startsWith("python");
  const bin = r.command.findIndex((part) => /^(vitest|jest)$/.test(part.split("/").at(-1)!));
  const command = r.kind === "types" ? r.command : python ? ["python", ...r.command.slice(1)] : ["npx", r.command[bin]!.split("/").at(-1)!, ...r.command.slice(bin + 1)];
  const url = `https://github.com/${r.repo}/commit/${r.commit}`;
  const capture: CaptureInput = {
    format: "cairn.capture/1",
    title: entry.title,
    problem: entry.problem,
    repo: { url: `https://github.com/${r.repo}`, commit: r.parent },
    licence: entry.licence,
    environment: {
      language: python ? "python" : "typescript",
      // Test dependencies only. The dev group would bring in linters the check never runs.
      install: installOverride(manifest(r)),
      ...(python ? { runtime: { name: "python" as const, version: "3.12" }, install: r.install!.join(" ").replace(" --python 3.12", "") } : {}),
    },
    check: { command: command.join(" "), kind: r.kind ?? "test" },
    after: { patch: "after.patch" },
    contributor: { handle: "cairn-miner", kind: "machine" },
    source: { kind: "mined", url },
    tags: entry.tags,
    created_at: new Date().toISOString(),
    window: false,
  };
  captureSchema.parse(capture);
  const patch = execFileSync("git", ["-C", join(clones, r.repo.replace("/", "_")), "diff", "--binary", r.parent, r.commit], { maxBuffer: 1 << 28, encoding: "utf8" });
  if (EMAIL.test(patch.replace(/^[^+].*$/gm, ""))) {
    console.error(`${r.id}: the patch adds an email address, not exported`);
    continue;
  }
  mkdirSync(join(out, r.id), { recursive: true });
  writeFileSync(join(out, r.id, "capture.json"), JSON.stringify(capture, null, 2) + "\n");
  writeFileSync(join(out, r.id, "after.patch"), patch);
  console.log(r.id);
}
