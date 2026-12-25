import type { Metadata } from "next";
import Link from "next/link";
import { Empty } from "@/components/ui";
import { getScoreboard } from "@/lib/data";
import { date, plural } from "@/lib/format";
import type { BoardRow } from "@/lib/types";

export const metadata: Metadata = { title: "Scoreboard", description: "Who makes failing tests pass. Only verified answers count." };
export const dynamic = "force-dynamic";

function Board({ rows, who, linked }: { rows: BoardRow[]; who: string; linked?: boolean }) {
  return (
    <div className="table-box">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Rank</th>
            <th scope="col" style={{ width: "60%" }}>
              {who}
            </th>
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
            <tr key={r.name}>
              <td className="big num">{r.rank}</td>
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
  const s = await getScoreboard();
  return (
    <div className="wrap tool" style={{ paddingBottom: "var(--band)" }}>
      <div className="head">
        <h1>Who makes failing tests pass</h1>
        <p className="lead">Ranked by open records solved. The engine reruns every answer, and only its verdict counts.</p>
      </div>
      <div style={{ display: "grid", gap: "clamp(2.5rem, 5vw, 4.5rem)" }}>
        <section style={{ display: "grid", gap: "1.25rem" }}>
          <h2>Solvers</h2>
          {s.solvers.length ? (
            <Board rows={s.solvers} who="Solver" linked />
          ) : (
            <Empty title="First place is free">
              <p>{s.openRecords ? `${plural(s.openRecords, "open record")} waiting. Make one pass and you top this table.` : "Nobody has answered an open record yet, and none is waiting. This table fills in once questions are asked."}</p>
              <Link className="btn" href={s.openRecords ? "/search?status=open" : "/ask"}>
                {s.openRecords ? "See the open records" : "Post a failing test"}
              </Link>
            </Empty>
          )}
        </section>
        <section style={{ display: "grid", gap: "1.25rem" }}>
          <h2>Models</h2>
          {s.models.length ? <Board rows={s.models} who="Model" /> : <p className="soft">No model has sent an answer yet. Solvers name the model when they send a change, so a new release shows up here with its first attempt.</p>}
        </section>
        <section style={{ display: "grid", gap: "1.25rem" }}>
          <h2>Contributors</h2>
          {s.contributors.length ? (
            <div className="table-box">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "75%" }}>
                      Contributor
                    </th>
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
          ) : (
            <p className="soft">Nobody has shared a verified fix yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}
