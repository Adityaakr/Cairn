import type { StoredRecord } from "./store.ts";

export interface RecordRef {
  id: string;
  title: string;
  repo: string;
  status: string;
  at: string;
}

export interface Profile {
  handle: string;
  machine: boolean;
  /** Verified records shared straight from a session. */
  contributions: RecordRef[];
  /** Open records this person's change closed. */
  solves: RecordRef[];
  /** Open records this person asked. */
  asks: RecordRef[];
  attempts: { total: number; verified: number; rejected: number };
  /**
   * What the person is credited for. `earnings_usd` stays null until a sale is
   * recorded somewhere: the registry never estimates money.
   */
  credit: { verified_records: number; tool_calls: number; dollars: number; earnings_usd: null };
}

const ref = (s: StoredRecord, at = s.record.created_at): RecordRef => ({
  id: s.record.id,
  title: s.record.title,
  repo: s.record.repo,
  status: s.record.status,
  at,
});

const same = (a: string | null, b: string) => a?.toLowerCase() === b.toLowerCase();

export function handles(records: StoredRecord[]): string[] {
  const seen = new Map<string, string>();
  for (const s of records) {
    for (const h of [s.record.contributor, s.record.asked_by, ...s.answers.map((a) => a.handle)]) {
      if (h && !seen.has(h.toLowerCase())) seen.set(h.toLowerCase(), h);
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export function profile(records: StoredRecord[], handle: string): Profile | null {
  const known = handles(records).find((h) => same(h, handle));
  if (!known) return null;
  const shared = records.filter((s) => s.record.status === "verified" && same(s.record.contributor, handle) && !s.record.asked_by);
  const solved = records.filter((s) => s.answers.some((a) => a.status === "verified" && same(a.handle, handle)));
  const answers = records.flatMap((s) => s.answers).filter((a) => same(a.handle, handle));
  const credited = [...shared, ...solved];
  const sum = (key: "tool_calls" | "dollars") => round(credited.reduce((n, s) => n + (s.record.difficulty?.[key] ?? 0), 0));
  return {
    handle: known,
    machine: records.some((s) => s.record.machine && same(s.record.contributor, handle)),
    contributions: shared.map((s) => ref(s)),
    solves: solved.map((s) => ref(s, s.answers.find((a) => a.status === "verified")?.finished_at ?? s.record.created_at)),
    asks: records.filter((s) => same(s.record.asked_by, handle)).map((s) => ref(s)),
    attempts: {
      total: answers.length,
      verified: answers.filter((a) => a.status === "verified").length,
      rejected: answers.filter((a) => a.status === "rejected").length,
    },
    credit: { verified_records: credited.length, tool_calls: sum("tool_calls"), dollars: sum("dollars"), earnings_usd: null },
  };
}

export interface Row {
  rank: number;
  name: string;
  solves: number;
  attempts: number;
  /** solves / attempts, over answers the engine reached a verdict on. */
  solve_rate: number;
  last_solved_at: string | null;
}

/** Ranked by verified solves of open records. Nothing self-reported counts. */
export function scoreboard(records: StoredRecord[]) {
  const answers = records.flatMap((s) => s.answers).filter((a) => a.status === "verified" || a.status === "rejected");
  const board = (nameOf: (a: (typeof answers)[number]) => string | null): Row[] => {
    const rows = new Map<string, Omit<Row, "rank" | "solve_rate">>();
    for (const a of answers) {
      const name = nameOf(a);
      if (!name) continue;
      const key = name.toLowerCase();
      const row = rows.get(key) ?? { name, solves: 0, attempts: 0, last_solved_at: null };
      row.attempts++;
      if (a.status === "verified") {
        row.solves++;
        if (!row.last_solved_at || (a.finished_at ?? "") > row.last_solved_at) row.last_solved_at = a.finished_at;
      }
      rows.set(key, row);
    }
    const sorted = [...rows.values()]
      .map((r) => ({ ...r, solve_rate: round(r.solves / r.attempts) }))
      .sort((a, b) => b.solves - a.solves || b.solve_rate - a.solve_rate || a.name.localeCompare(b.name));
    // Equal results share a rank.
    let rank = 0;
    return sorted.map((r, i) => {
      const prev = sorted[i - 1];
      if (!prev || prev.solves !== r.solves || prev.solve_rate !== r.solve_rate) rank = i + 1;
      return { rank, ...r };
    });
  };

  const shared = new Map<string, { name: string; records: number; machine: boolean }>();
  for (const { record } of records) {
    if (record.status !== "verified" || !record.contributor || record.asked_by) continue;
    const key = record.contributor.toLowerCase();
    const row = shared.get(key) ?? { name: record.contributor, records: 0, machine: false };
    row.records++;
    row.machine ||= record.machine;
    shared.set(key, row);
  }
  return {
    solvers: board((a) => a.handle),
    models: board((a) => a.model),
    contributors: [...shared.values()].sort((a, b) => b.records - a.records || a.name.localeCompare(b.name)),
    open_records: records.filter((s) => s.record.status === "open").length,
  };
}

const round = (n: number) => Math.round(n * 1000) / 1000;
