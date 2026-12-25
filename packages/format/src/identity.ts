import { createHash } from "node:crypto";
import { WINDOW_DAYS } from "./schema.js";

/** A readable, stable id: the same problem, check and change always give the same one. */
export function recordId(input: { title: string; repo: string; commit: string; command: string; change: string }): string {
  const slug =
    input.title
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/, "") || "record";
  const hash = createHash("sha256")
    .update(JSON.stringify([input.repo, input.commit, input.command, input.change]))
    .digest("hex")
    .slice(0, 8);
  return `${slug}-${hash}`;
}

/** The end of the paid window for a record created at the given time. */
export function windowEnd(createdAt: string): string {
  return new Date(Date.parse(createdAt) + WINDOW_DAYS * 86_400_000).toISOString();
}

/** True once the runnable task is open to everyone. */
export function isWindowOpen(record: { window_until: string | null }, now: Date = new Date()): boolean {
  return record.window_until === null || Date.parse(record.window_until) <= now.getTime();
}
