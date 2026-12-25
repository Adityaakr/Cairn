import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { contributorSchema, harnessSchema, validateRecordDir } from "@cairn/format";
import { rebuild, verify, verifyAnswer, type VerifyOptions, type VerifyResult } from "./engine.js";
import { EngineError, Rejected } from "./errors.js";
import { publish } from "./publish.js";
import { hardenFromEnv } from "./providers.js";

const HELP = `cairn-engine: rebuild a solved session, prove it, and write the record.

  engine verify <dir>                 Prove a capture or a record. Exits 0 if it holds, 1 if it is rejected.
      --publish <records>             Write records/<id>/ if it holds
      --allow-rejected                Also write a rejected record
      --harden                        Add a hidden test (needs CAIRN_HARDEN_API_KEY, spends money)
      --hidden <dir>                  Where to keep the hidden test, outside the public records
  engine answer <record> <patch>      Try a change on an open record
      --handle <name>                 Who solved it
      --harness <name>                What they solved it in, such as claude-code or openhands
      --publish <records>             Write the answered record if it holds
  engine rebuild <dir> --to <folder>  Build one side with its packages installed, to look into it
      --side old|new                  Which side (default: old)
  engine validate <record>...         Check the files of a record without running anything

  --json    Print the result as JSON
  --keep    Keep the working folder
  --quiet   Print no progress

A check runs with no network and cannot read your home folder.`;

export async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      publish: { type: "string" },
      "allow-rejected": { type: "boolean" },
      harden: { type: "boolean" },
      hidden: { type: "string" },
      handle: { type: "string" },
      harness: { type: "string" },
      to: { type: "string" },
      side: { type: "string", default: "old" },
      json: { type: "boolean" },
      keep: { type: "boolean" },
      quiet: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [command, ...args] = positionals;
  if (values.help || !command) {
    console.log(HELP);
    return values.help ? 0 : 2;
  }
  const need = (index: number, name: string): string => {
    const value = args[index];
    if (!value) throw new EngineError(`engine ${command} needs ${name}. Run engine --help.`);
    return resolve(value);
  };
  const options: VerifyOptions = { keep: values.keep, log: values.quiet ? undefined : (line) => console.error(`  ${line}`) };

  if (command === "validate") {
    need(0, "a record folder");
    let ok = true;
    for (const dir of args) {
      const result = await validateRecordDir(dir);
      ok &&= result.ok;
      console.log(result.ok ? `ok        ${dir}` : `not valid ${dir}\n${result.errors.map((error) => `  ${error}`).join("\n")}`);
    }
    return ok ? 0 : 1;
  }

  if (command === "rebuild") {
    if (!values.to) throw new EngineError("engine rebuild needs --to <folder>.");
    if (values.side !== "old" && values.side !== "new") throw new EngineError("--side is old or new.");
    const result = await rebuild(need(0, "a capture or record folder"), values.side, resolve(values.to), options);
    console.log(values.json ? JSON.stringify(result, null, 2) : `Built the ${values.side} side in ${result.folder} (${result.runtime})`);
    return 0;
  }

  if (command !== "verify" && command !== "answer") throw new EngineError(`Unknown command: ${command}. Run engine --help.`);
  if (values.harden) {
    options.harden = (await hardenFromEnv()) ?? undefined;
    if (!options.harden) throw new EngineError("--harden needs CAIRN_HARDEN_API_KEY.");
    if (values.publish && !values.hidden) throw new EngineError("--harden with --publish needs --hidden <dir>, so the hidden test stays out of the public records.");
  }

  let result: VerifyResult;
  if (command === "verify") {
    result = await verify(need(0, "a capture or record folder"), options);
  } else {
    if (!values.handle) throw new EngineError("engine answer needs --handle <name>.");
    const contributor = contributorSchema.safeParse({ handle: values.handle });
    if (!contributor.success) throw new EngineError(`--handle ${contributor.error.issues[0]!.message}`);
    const harness = harnessSchema.optional().safeParse(values.harness);
    if (!harness.success) throw new EngineError(`--harness ${harness.error.issues[0]!.message}`);
    const patch = await readFile(need(1, "a patch file"), "utf8");
    result = await verifyAnswer(need(0, "an open record"), { patch, contributor: contributor.data, harness: harness.data ?? null }, options);
  }

  const writable = result.record && result.files.size > 0 && (result.status !== "rejected" || values["allow-rejected"]);
  const path = values.publish && writable ? await publish(result, values.publish, { allowRejected: values["allow-rejected"], hiddenDir: values.hidden }) : null;
  if (values.json) console.log(JSON.stringify({ status: result.status, rejection: result.rejection, path, record: result.record }, null, 2));
  else print(result, path);
  return result.status === "rejected" ? 1 : 0;
}

function print(result: VerifyResult, path: string | null): void {
  const { record, rejection } = result;
  if (rejection) {
    console.log(`Rejected (${rejection.code}): ${rejection.message}`);
    for (const line of rejection.details) console.log(`  ${line}`);
  } else if (record?.status === "open") console.log(`Open: the check fails both times. Nobody has solved it yet.`);
  else console.log("Verified: the final check fails twice on the old code and passes twice on the new code.");
  if (record) console.log(`  ${record.id}`);
  for (const warning of record?.proof?.warnings ?? []) console.log(`  note: ${warning}`);
  if (path) console.log(`  wrote ${join(path, "record.json")}`);
}

export async function run(): Promise<void> {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    const known = error instanceof EngineError || error instanceof Rejected || (error as NodeJS.ErrnoException).code?.startsWith("ERR_PARSE_ARGS");
    console.error(known ? (error as Error).message : error);
    process.exitCode = error instanceof Rejected ? 1 : 2;
  }
}
