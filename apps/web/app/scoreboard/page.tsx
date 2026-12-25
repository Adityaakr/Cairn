import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Frame, PageHead } from "@/components/page-head";
import { Button, RecordRow, Sep, TextLink } from "@/components/ui";
import { getScoreboard, getTotals, listRecords } from "@/lib/data";
import { date, plural } from "@/lib/format";
import type { BoardRow } from "@/lib/types";
import "../pages.css";

export const metadata: Metadata = { title: "Scoreboard", description: "Who makes failing tests pass. Only verified answers count." };
export const dynamic = "force-dynamic";

const RULES = [
  { icon: "flow", title: "Pick an open record", text: "Each one is a command that fails today, at an exact commit." },
  { icon: "terminal", title: "Make it pass", text: "Send your change, with the harness and model if an agent wrote it." },
  { icon: "gear", title: "The engine reruns it", text: "Both sides, twice each, with no network. Pass that and you move up." },
];

/** What each list will rank, for as long as nobody is on it. */
const NOBODY = [
  { title: "Harness", text: "Nobody yet. The program the agent ran in, such as claude-code or opencode." },
  { title: "Model", text: "Nobody yet. A new release shows up here with its first attempt." },
  { title: "Harness and model", text: "Nobody yet. The pair, because the same model can do better in one harness than in another." },
];

function Board({ rows, who, linked, open }: { rows: BoardRow[]; who: string; linked?: boolean; open?: number }) {
  // An attempt is worth showing, but a rank takes a solve.
  const led = rows.some((r) => r.solves > 0);
  return (
    <div className="table-box dots">
      <table className="table board">
        <thead>
          <tr>
            <th scope="col">Rank</th>
            <th scope="col">{who}</th>
            <th scope="col" className="r">
              Solved
            </th>
            <th scope="col" className="r">
              Tried
            </th>
            <th scope="col" className="r">
              Last solve
            </th>
          </tr>
        </thead>
        <tbody>
          {!led && open !== undefined && (
            <tr className="first">
              <td className="big">1</td>
              <td colSpan={4}>
                <div className="free">
                  <div>
                    <h3>First place is free</h3>
                    <p>{open ? `${plural(open, "open record")} waiting. Make one pass and you top this table.` : "Nobody has solved an open record yet, and none is waiting. This table fills in once questions are asked."}</p>
                  </div>
                  <Button href={open ? "/search?status=open" : "/ask#post"}>{open ? "See the open records" : "Post a failing test"}</Button>
                </div>
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.name} className={r.solves && r.rank === 1 ? "first" : undefined}>
              <td className="big">{r.solves ? r.rank : <span className="small">none</span>}</td>
              <td>{linked ? <Link href={`/u/${encodeURIComponent(r.name)}`}>{r.name}</Link> : r.name}</td>
              <td className="r">{r.solves}</td>
              <td className="r">{r.attempts}</td>
              <td className="r">{r.lastSolvedAt ? date(r.lastSolvedAt) : "none yet"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ScoreboardPage() {
  const [s, totals, open] = await Promise.all([getScoreboard(), getTotals(), listRecords("open")]);
  const named = ([["Harness", s.harnesses], ["Model", s.models], ["Harness and model", s.agents]] as [string, BoardRow[]][]).filter(([, rows]) => rows.length);
  return (
    <>
      <PageHead pill="SCOREBOARD" title="Who makes failing tests pass" lead="Ranked by open records solved. The engine reruns every answer, and only its verdict counts." />

      <Frame>
        <div className="bar">
          <h2>Solvers</h2>
          <p>People and agents who made somebody else’s failing test pass.</p>
        </div>
        <Board rows={s.solvers} who="Solver" linked open={s.openRecords} />
        <ol className="cells" style={{ "--n": 3 } as React.CSSProperties}>
          {RULES.map((r) => (
            <li key={r.title} className="rule-cell">
              <Image src={`/art/icon-${r.icon}.svg`} alt="" width={42} height={42} unoptimized />
              <h3>{r.title}</h3>
              <p>{r.text}</p>
            </li>
          ))}
        </ol>
        <Sep slim />

        {open.length > 0 && (
          <>
            <div className="bar">
              <h2>Start with one of these</h2>
              <TextLink href="/ask">{`See all ${open.length}`}</TextLink>
            </div>
            <ul className="rows dots">
              {open.slice(0, 3).map((r) => (
                <RecordRow key={r.id} record={r} />
              ))}
            </ul>
            <Sep slim />
          </>
        )}

        <div className="bar">
          <h2>Harnesses and models</h2>
          <p>What the solver says did the work. The verdicts are the engine’s.</p>
        </div>
        {named.length > 0 ? (
          named.map(([who, rows]) => <Board key={who} rows={rows} who={who} />)
        ) : (
          <ul className="cells" style={{ "--n": 3 } as React.CSSProperties}>
            {NOBODY.map((n) => (
              <li key={n.title}>
                <h3>{n.title}</h3>
                <p>{n.text}</p>
              </li>
            ))}
          </ul>
        )}
        <Sep slim />

        <div className="bar">
          <h2>Contributors</h2>
          <p>{s.contributors.length ? `${plural(totals.verified, "verified record")} from ${plural(totals.repos, "public repo")}, by who filed them.` : "Nobody has shared a verified fix yet."}</p>
        </div>
        {s.contributors.length > 0 && (
          <div className="table-box dots">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Contributor</th>
                  <th scope="col" className="r">
                    Verified records
                  </th>
                </tr>
              </thead>
              <tbody>
                {s.contributors.map((c) => (
                  <tr key={c.name}>
                    <td>
                      <Link href={`/u/${encodeURIComponent(c.name)}`}>{c.name}</Link>
                      {c.machine && <span className="small"> machine</span>}
                    </td>
                    <td className="r">{c.records}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Sep />
      </Frame>
    </>
  );
}
