import { HARD_TOOL_CALLS, type Difficulty, type Session } from "@cairn/format";

/** What the session really took. Anything the capture did not measure stays null. */
export function measureDifficulty(session: Session | null): Difficulty | null {
  if (!session) return null;
  const { tool_calls, cost_usd, human_nudges, started_at, ended_at } = session;
  const span = started_at && ended_at ? (Date.parse(ended_at) - Date.parse(started_at)) / 60_000 : null;
  const minutes = span !== null && span >= 0 ? Math.round(span * 10) / 10 : null;
  if ([tool_calls, cost_usd, human_nudges, minutes].every((value) => value === null)) return null;
  return { tool_calls, cost_usd, minutes, human_nudges, hard: tool_calls === null ? null : tool_calls >= HARD_TOOL_CALLS };
}
