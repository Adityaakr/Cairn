import { inWindow } from "./record.ts";
import type { Store, StoredRecord } from "./store.ts";

/** What anyone may read on day one: the write-up and its proof. The rest is the runnable task. */
function isWriteUp(path: string, s: StoredRecord): boolean {
  if (path === "record.json" || path === "instruction.md" || path === "solution/change.patch") return true;
  // With a hidden test, the logs can name what it checks.
  return path.startsWith("proof/") && s.record.hardening === null;
}

export function split(records: StoredRecord[]) {
  const verified = records.filter((s) => s.record.status === "verified");
  return {
    fresh: verified.filter((s) => inWindow(s.record)),
    free: verified.filter((s) => !inWindow(s.record)),
  };
}

export function publicFiles(store: Store, s: StoredRecord): { files: Record<string, string>; withheld: string[] } {
  const all = store.files(s.record.id);
  if (!inWindow(s.record)) return { files: all, withheld: [] };
  const names = Object.keys(all);
  return {
    files: Object.fromEntries(names.filter((n) => isWriteUp(n, s)).map((n) => [n, all[n]!])),
    withheld: names.filter((n) => !isWriteUp(n, s)),
  };
}

/**
 * One entry of Harbor's registry format, a JSON array of dataset versions. Each
 * task also carries its files, so a buyer can write the folders out and point
 * Harbor at them with no conversion.
 */
export function harborDataset(store: Store, records: StoredRecord[], name: string, description: string, now = new Date()) {
  return [
    {
      name,
      version: now.toISOString().slice(0, 10),
      description,
      tasks: records.map((s) => ({
        name: s.record.id,
        path: `records/${s.record.id}`,
        files: store.files(s.record.id),
      })),
      metrics: [{ type: "mean", kwargs: {} }],
    },
  ];
}
