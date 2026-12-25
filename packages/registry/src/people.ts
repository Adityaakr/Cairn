import type { Contributor } from "@cairn/format";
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
  kind: Contributor["kind"];
  url: string | null;
  /** Verified records shared straight from a session, or filed by a machine contributor. */
  contributions: RecordRef[];
  /** Open records this person's change closed. */
  solves: RecordRef[];
  /** Records this person asked. */
  asks: RecordRef[];
  attempts: { total: number; verified: number; rejected: number };
  credit: Credit;
}

/**
 * What a person is credited for. Effort is summed over the records where it was
 * measured, and `measured` says how many those are. `earnings_usd` stays null
 * until a sale is recorded somewhere: the registry never estimates money.
 */
export interface Credit {
  verified_records: number;
  measured: number;
  tool_calls: number;
  cost_usd: number;
  earnings_usd: null;
}

const ref = ({ record }: StoredRecord, at = record.created_at): RecordRef => ({
  id: record.id,
  title: record.title,
  repo: record.repo.url,
  status: record.status,
  at,
});

const same = (a: string | null | undefined, b: string) => a?.toLowerCase() === b.toLowerCase();
const isAnswered = (s: StoredRecord) => s.record.source.kind === "ask";

/** Every known person, by lowercase handle. */
export function people(records: StoredRecord[]): Map<string, Contributor> {
  const seen = new Map<string, Contributor>();
  const add = (c: Contributor) => {
    if (!seen.has(c.handle.toLowerCase())) seen.set(c.handle.toLowerCase(), c);
  };
  for (const { record } of records) {
    add(record.contributor);
    if (record.asked_by) add(record.asked_by);
  }
  for (const { answers } of records) for (const a of answers) add({ handle: a.handle, kind: "person", url: null });
  return seen;
}

export function profile(records: StoredRecord[], handle: string): Profile | null {
  const who = people(records).get(handle.toLowerCase());
  if (!who) return null;
  const verified = records.filter((s) => s.record.status === "verified" && same(s.record.contributor.handle, handle));
  const shared = verified.filter((s) => !isAnswered(s));
  const solved = verified.filter(isAnswered);
  const answers = records.flatMap((s) => s.answers).filter((a) => same(a.handle, handle));
  const measured = verified.map((s) => s.record.difficulty).filter((d) => d !== null && (d.tool_calls !== null || d.cost_usd !== null));
  return {
    ...who,
    contributions: shared.map((s) => ref(s)),
    solves: solved.map((s) => ref(s, s.record.proof?.ran_at)),
    asks: records.filter((s) => same(asker(s), handle)).map((s) => ref(s)),
    attempts: {
      total: answers.length,
      verified: answers.filter((a) => a.status === "verified").length,
      rejected: answers.filter((a) => a.status === "rejected").length,
    },
    credit: {
      verified_records: verified.length,
      measured: measured.length,
      tool_calls: measured.reduce((n, d) => n + (d!.tool_calls ?? 0), 0),
      cost_usd: round(measured.reduce((n, d) => n + (d!.cost_usd ?? 0), 0)),
      earnings_usd: null,
    },
  };
}

/** On an open record the asker is its contributor. Once answered, they move to `asked_by`. */
function asker({ record }: StoredRecord): string | null {
  return record.status === "open" ? record.contributor.handle : (record.asked_by?.handle ?? null);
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

/** One harness running one model, the pair that did the work. */
export interface AgentRow extends Row {
  harness: string;
  model: string;
}

/** "Claude Code" and "claude-code" are one harness. */
const harnessKey = (name: string) => name.toLowerCase().replace(/[\s_-]+/g, "-");

/**
 * Ranked by verified solves of open records. The verdicts are the engine's. The
 * harness and model are the solver's word, and an answer that leaves one out is
 * missing from the lists that need it.
 */
export function scoreboard(records: StoredRecord[]) {
  const answers = records.flatMap((s) => s.answers).filter((a) => a.status === "verified" || a.status === "rejected");
  const board = <T extends { name: string }>(groupOf: (a: (typeof answers)[number]) => T | null, keyOf = (group: T) => group.name.toLowerCase()) => {
    const rows = new Map<string, T & Omit<Row, "rank" | "solve_rate">>();
    for (const a of answers) {
      const group = groupOf(a);
      if (!group) continue;
      const key = keyOf(group);
      const row = rows.get(key) ?? { ...group, solves: 0, attempts: 0, last_solved_at: null };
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

  const shared = new Map<string, { name: string; kind: Contributor["kind"]; records: number }>();
  for (const s of records) {
    if (s.record.status !== "verified" || isAnswered(s)) continue;
    const { handle, kind } = s.record.contributor;
    const row = shared.get(handle.toLowerCase()) ?? { name: handle, kind, records: 0 };
    row.records++;
    shared.set(handle.toLowerCase(), row);
  }
  return {
    solvers: board((a) => ({ name: a.handle })) satisfies Row[],
    harnesses: board((a) => (a.harness ? { name: a.harness } : null), (g) => harnessKey(g.name)) satisfies Row[],
    models: board((a) => (a.model ? { name: a.model } : null)) satisfies Row[],
    agents: board(
      ({ harness, model }) => (harness && model ? { name: `${harness}, ${model}`, harness, model } : null),
      (g) => `${harnessKey(g.harness)}\n${g.model.toLowerCase()}`,
    ) satisfies AgentRow[],
    contributors: [...shared.values()].sort((a, b) => b.records - a.records || a.name.localeCompare(b.name)),
    open_records: records.filter((s) => s.record.status === "open").length,
  };
}

const round = (n: number) => Math.round(n * 1000) / 1000;
