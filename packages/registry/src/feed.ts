import { windowState } from "./record.ts";
import type { Store, StoredRecord } from "./store.ts";

/** What anyone may read on day one: the write-up. The rest is the runnable task. */
const WRITE_UP = (path: string) => path === "record.json" || path === "instruction.md" || /^solution\/.+\.(?:patch|diff)$/.test(path);

export function split(records: StoredRecord[], now = Date.now()) {
  const verified = records.filter((s) => s.record.status === "verified");
  return {
    fresh: verified.filter((s) => windowState(s.record, now).in_window),
    free: verified.filter((s) => !windowState(s.record, now).in_window),
  };
}

export function publicFiles(store: Store, s: StoredRecord): { files: Record<string, string>; withheld: string[] } {
  const all = store.files(s.record.id);
  if (!windowState(s.record).in_window) return { files: all, withheld: [] };
  const names = Object.keys(all);
  return {
    files: Object.fromEntries(names.filter(WRITE_UP).map((n) => [n, all[n]!])),
    withheld: names.filter((n) => !WRITE_UP(n)),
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
