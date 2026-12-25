import type { Difficulty, RecordSummary } from "./types";

const DAY = 86_400_000;

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

export const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${plural(Math.floor(s / 60), "minute")} ago`;
  if (s < 86_400) return `${plural(Math.floor(s / 3600), "hour")} ago`;
  if (s < 30 * 86_400) return `${plural(Math.floor(s / 86_400), "day")} ago`;
  return date(iso);
}

export const daysLeft = (iso: string, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(iso) - now) / DAY));

export function duration(ms: number | null): string {
  if (ms === null) return "not timed";
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}

export const language = (l: string | null) => (l === "typescript" ? "TypeScript" : l === "python" ? "Python" : (l ?? "Unknown language"));

export function effort(d: Difficulty | null): { label: string; value: string }[] {
  const show = (v: string | null) => v ?? "not measured";
  return [
    { label: "Tool calls", value: show(d?.toolCalls?.toLocaleString("en-GB") ?? null) },
    { label: "Agent spend", value: show(d?.costUsd != null ? `$${d.costUsd.toFixed(2)}` : null) },
    { label: "Time", value: show(d?.minutes != null ? (d.minutes < 1 ? "under a minute" : plural(Math.round(d.minutes), "minute")) : null) },
    { label: "Help from the person", value: show(d?.humanNudges != null ? (d.humanNudges === 0 ? "none" : plural(d.humanNudges, "message")) : null) },
  ];
}

export function origin(r: RecordSummary): string {
  switch (r.source?.kind) {
    case "session":
      return r.source.harness ? `Caught live in a ${r.source.harness} session` : "Caught live in an agent session";
    case "ask":
      return "Asked as an open record";
    case "mined":
      return "Rebuilt from public Git history";
    case "release_check":
      return "Filed by the release checker";
    default:
      return "Origin not recorded";
  }
}
