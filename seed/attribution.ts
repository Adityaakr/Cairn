// Writes ATTRIBUTION.md and copies each upstream licence file, for every capture.
// Usage: node attribution.ts <clones dir>
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { captureSchema } from "@cairn/format";

const clones = process.argv[2];
if (!clones) throw new Error("usage: attribution.ts <clones>");
const root = import.meta.dirname;
const captures = join(root, "captures");
const EMAIL = /\s*<?[\w.%+-]+@[\w-]+(\.[\w-]+)+>?/g;
mkdirSync(join(root, "licences"), { recursive: true });

const rows: string[] = [];
for (const id of readdirSync(captures).sort()) {
  const file = join(captures, id, "capture.json");
  if (!existsSync(file)) continue;
  const capture = captureSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  const repo = capture.repo.url.replace("https://github.com/", "");
  const git = (...args: string[]) => execFileSync("git", ["-C", join(clones, repo.replace("/", "_")), ...args], { encoding: "utf8" });
  const mined = capture.source.kind === "mined";
  const author = mined ? git("log", "-1", "--format=%an", capture.source.url!.split("/").at(-1)!).trim() : "none yet";
  rows.push(`| ${capture.title.replaceAll("|", "\\|")} | [${repo}](${capture.repo.url}) | ${author} | [source](${capture.source.url}) | ${capture.licence} |`);
  const licence = git("ls-tree", "--name-only", capture.repo.commit).split("\n").find((f) => /^(licen[cs]e|copying)/i.test(f));
  // Contact addresses are left out. The copyright line and the terms stay as they are.
  if (licence) writeFileSync(join(root, "licences", `${repo.replace("/", "-")}.txt`), git("show", `${capture.repo.commit}:${licence}`).replace(EMAIL, ""));
  else console.error(`${repo}: no licence file at ${capture.repo.commit}`);
}

writeFileSync(join(root, "ATTRIBUTION.md"), `# Attribution

Every mined fix below was written by its upstream author, not by Cairn. The code stays under the licence of its repo. Copies of the licences are in \`licences/\`, with contact addresses removed.

| Problem | Repo | Fixed by | Where it came from | Licence |
|---|---|---|---|---|
${rows.join("\n")}
`);
console.log(`${rows.length} captures attributed`);
