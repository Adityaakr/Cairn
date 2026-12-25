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
  { icon: "terminal", title: "Make it pass", text: "Send your change, with the model that wrote it if an agent did." },
  { icon: "gear", title: "The engine reruns it", text: "Both sides, twice each, with no network. Pass that and you move up." },
];

function Board({ rows, who, linked, open }: { rows: BoardRow[]; who: string; linked?: boolean; open: number }) {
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
          {rows.map((r) => (
            <tr key={r.name} className={r.rank === 1 ? "first" : undefined}>
              <td className="big">{r.rank}</td>
              <td>{linked ? <Link href={`/u/${encodeURIComponent(r.name)}`}>{r.name}</Link> : r.name}</td>
              <td className="r">{r.solves}</td>
              <td className="r">{r.attempts}</td>
              <td className="r">{r.lastSolvedAt ? date(r.lastSolvedAt) : "none yet"}</td>
            </tr>
          ))}
          {!rows.length && (
            <tr className="first">
              <td className="big">1</td>
              <td colSpan={4}>
                <div className="free">
                  <div>
                    <h3>First place is free</h3>
                    <p>{open ? `${plural(open, "open record")} waiting. Make one pass and you top this table.` : "Nobody has answered an open record yet, and none is waiting. This table fills in once questions are asked."}</p>
                  </div>
                  <Button href={open ? "/search?status=open" : "/ask#post"}>{open ? "See the open records" : "Post a failing test"}</Button>
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default async function ScoreboardPage() {
  const [s, totals, open] = await Promise.all([getScoreboard(), getTotals(), listRecords("open")]);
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
          <h2>Models</h2>
          <p>{s.models.length ? "Solvers name the model when they send a change." : "No model has sent an answer yet. Solvers name the model when they send a change, so a new release shows up here with its first attempt."}</p>
        </div>
        {s.models.length > 0 && <Board rows={s.models} who="Model" open={s.openRecords} />}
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
