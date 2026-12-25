import Image from "next/image";
import { ago, date, duration, language, plural } from "@/lib/format";
import { passed, sides, tally } from "@/lib/runs";
import type { Hit, RecordDetail, RecordSummary, Scoreboard } from "@/lib/types";
import { DiffPreview } from "../diff";
import { Churn, Mark, StatusMark } from "../ui";

/** Draws its children at a fixed width, then scales them to the window they sit in. */
function Stage({ w, wt = w, wp, className = "", children }: { w: number; wt?: number; wp: number; className?: string; children: React.ReactNode }) {
  return (
    <div className="stage" style={{ "--w": w, "--wt": wt, "--wp": wp } as React.CSSProperties}>
      <div className={`stage-in ${className}`}>{children}</div>
    </div>
  );
}

const Head = ({ title, children }: { title: string; children?: React.ReactNode }) => (
  <div className="s-head">
    <p>{title}</p>
    {children && <span>{children}</span>}
  </div>
);

function Row({ r, lit }: { r: RecordSummary; lit?: boolean }) {
  return (
    <li className={lit ? "lit" : undefined}>
      <StatusMark status={r.status} />
      <span>
        <b>{r.title}</b>
        <small className="mono">{r.repoName}</small>
      </span>
      {r.change ? <Churn change={r.change} /> : <small>{language(r.language)}</small>}
    </li>
  );
}

const Agent = ({ children }: { children: React.ReactNode }) => (
  <p className="s-agent">
    <Image src="/logos/claude.svg" alt="" width={18} height={18} unoptimized />
    {children}
  </p>
);

export function FindScreen({ q, hits }: { q: string; hits: Hit[] }) {
  const best = hits[0];
  return (
    <Stage w={860} wp={560} className="s-find">
      <div className="s-search mono">
        <span>{q}</span>
        <em>Search</em>
      </div>
      <ul className="s-rows">
        {hits.slice(0, 2).map((r, i) => (
          <Row key={r.id} r={r} lit={i === 0} />
        ))}
      </ul>
      {best && (
        <div className="s-term mono">
          <Agent>Claude Code, over MCP</Agent>
          <p>
            <i>⏺</i> cairn - <b>cairn_find</b> (MCP)(query: "{q}")
          </p>
          <p className="s-in">⎿ 1. {best.title}</p>
          <p className="s-in s-in2">status: {best.status}</p>
          <p className="s-in s-in2">check: {best.check}</p>
        </div>
      )}
    </Stage>
  );
}

function ProofColumns({ r }: { r: RecordDetail }) {
  const { old, fresh } = sides(r);
  return (
    <div className="s-proof">
      {([["Old code", old], ["New code", fresh]] as const).map(([name, runs]) => (
        <div key={name}>
          <p>{name}</p>
          {runs.map((x) => (
            <p key={x.attempt} className="s-run">
              <Mark tone={passed(x) ? "pass" : "fail"}>{tally(x)}</Mark>
              <span>{duration(x.durationMs)}</span>
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}

export function ProofScreen({ r }: { r: RecordDetail }) {
  return (
    <Stage w={860} wp={560} className="s-record">
      <div className="s-title">
        <p>{r.title}</p>
        <StatusMark status={r.status} chip />
      </div>
      <div className="s-diff">{r.patch && <DiffPreview patch={r.patch} near={2} />}</div>
      <ProofColumns r={r} />
    </Stage>
  );
}

export function AsksScreen({ open }: { open: RecordSummary[] }) {
  return (
    <Stage w={860} wp={560}>
      <Head title="Open asks">{plural(open.length, "failing check")} waiting</Head>
      <ul className="s-rows">
        {open.slice(0, 7).map((r, i) => (
          <Row key={r.id} r={r} lit={i === 0} />
        ))}
      </ul>
    </Stage>
  );
}

export function BoardScreen({ board }: { board: Scoreboard }) {
  const top = board.solvers.slice(0, 5);
  return (
    <Stage w={860} wp={560} className="s-board">
      <Head title="Who makes failing tests pass" />
      <div className="s-table">
        <p>
          <span>Rank</span>
          <span>Solver</span>
          <span>Solved</span>
          <span>Tried</span>
        </p>
        {top.map((s) => (
          <p key={s.name}>
            <span>{s.rank}</span>
            <span>{s.name}</span>
            <span>{s.solves}</span>
            <span>{s.attempts}</span>
          </p>
        ))}
        {!top.length && (
          <div className="s-first">
            <b>First place is free</b>
            <span>{board.openRecords ? `${plural(board.openRecords, "open record")} waiting. Make one pass and you top this table.` : "Ask the first question and somebody can answer it."}</span>
          </div>
        )}
      </div>
      <div className="s-table two">
        <p>
          <span>Contributor</span>
          <span>Verified records</span>
        </p>
        {board.contributors.slice(0, 2).map((c) => (
          <p key={c.name}>
            <span>
              {c.name} {c.machine && <small>machine</small>}
            </span>
            <span>{c.records}</span>
          </p>
        ))}
      </div>
    </Stage>
  );
}

export function LabsScreen({ records }: { records: RecordSummary[] }) {
  return (
    <Stage w={860} wp={560} className="s-labs">
      <Head title="Lab feed">Harbor format</Head>
      <div className="s-window">
        <p>
          <b>Days 1 to 90</b>
          Labs first
        </p>
        <p>
          <b>After day 90</b>
          Free for everyone
        </p>
      </div>
      <div className="s-table labs">
        <p>
          <span>Task</span>
          <span>Repo</span>
          <span>Change</span>
          <span>Added</span>
        </p>
        {records.slice(0, 6).map((r) => (
          <p key={r.id}>
            <span>{r.title}</span>
            <span className="mono">{r.repoName}</span>
            <span>{r.change && <Churn change={r.change} />}</span>
            <span>{date(r.createdAt)}</span>
          </p>
        ))}
      </div>
    </Stage>
  );
}

/** The last few lines a test runner prints, which is where the counts are. */
const summary = (r: RecordDetail) => (r.failure ?? "").split("\n").filter((l) => /^\s*(✕|Tests:)/.test(l)).slice(-2);

export function SessionScreen({ r }: { r: RecordDetail }) {
  const { fresh } = sides(r);
  const after = fresh[0]?.tests;
  return (
    <Stage w={790} wp={540} className="s-session mono">
      <Agent>Claude Code</Agent>
      <p>
        <i className="bad">⏺</i> <b>Bash</b>({r.check})
      </p>
      <p className="s-in bad">⎿ Exit code 1</p>
      {summary(r).map((l) => (
        <p className="s-in s-in2" key={l}>
          {l.trim()}
        </p>
      ))}
      <p>
        <i>⏺</i> <b>Update</b>({r.change?.paths[0]})
      </p>
      <div className="s-diff">{r.patch && <DiffPreview patch={r.patch} near={1} />}</div>
      <p>
        <i className="good">⏺</i> <b>Bash</b>({r.check})
      </p>
      {after && (
        <p className="s-in good">
          ⎿ Tests: {after.passed} passed, {after.total} total
        </p>
      )}
      <p className="s-offer">
        Cairn: `{r.check}` was failing and now passes ({plural(r.change?.files ?? 1, "file")} changed). Your agent solved it. Put your name on it: run `cairn share`. Nothing is sent until you approve the exact change.
      </p>
    </Stage>
  );
}

export function ShareScreen({ r }: { r: RecordDetail }) {
  return (
    <Stage w={790} wp={540} className="s-session mono">
      <Agent>/cairn:share</Agent>
      <p className="s-bold">{r.title}</p>
      <p className="s-dim">Cairn takes three things. The chat stays with you.</p>
      <dl className="s-three">
        <dt>Commit</dt>
        <dd>
          {r.repoUrl} at {r.commit.slice(0, 10)}
        </dd>
        <dt>Command</dt>
        <dd>{r.check}</dd>
        <dt>Change</dt>
        <dd>{plural(r.change?.files ?? 1, "file")}</dd>
      </dl>
      <div className="s-diff">{r.patch && <DiffPreview patch={r.patch} near={1} />}</div>
      <p className="s-dim">Credit goes to your handle.</p>
      <p className="s-dim">No keys, tokens, emails or home folders found in it.</p>
      <p className="s-bold s-yes">
        Share this change under your name? [y/N] <i>y</i>
      </p>
    </Stage>
  );
}

export function EngineScreen({ r }: { r: RecordDetail }) {
  const { old, fresh } = sides(r);
  return (
    <Stage w={790} wp={540} className="s-engine">
      <div className="s-title">
        <p>The proof</p>
        <span className="s-badge">
          <StatusMark status={r.status} />
        </span>
      </div>
      <ul>
        <li>
          <span>Fresh copy</span>
          <span className="mono">{r.commit.slice(0, 10)}</span>
          <small>{r.packageManager}</small>
        </li>
        {[...old, ...fresh].map((x) => (
          <li key={`${x.side}${x.attempt}`}>
            <span>
              {x.side === "old" ? "Old code" : "New code"}, run {x.attempt}
            </span>
            <Mark tone={passed(x) ? "pass" : "fail"}>{tally(x)}</Mark>
            <small>{duration(x.durationMs)}</small>
          </li>
        ))}
      </ul>
      <p>
        {r.proof?.runtime}, no network, {r.proof?.ranAt ? date(r.proof.ranAt) : ago(r.createdAt)}
      </p>
    </Stage>
  );
}
