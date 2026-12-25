import type { Metadata } from "next";
import Link from "next/link";
import { Command } from "@/components/copy";
import { Churn, Empty } from "@/components/ui";
import { getFeed } from "@/lib/data";
import { date, daysLeft, language, plural } from "@/lib/format";
import { REPO, SOURCES } from "@/lib/site";
import type { RecordSummary } from "@/lib/types";

export const metadata: Metadata = { title: "For labs", description: "Real problems that real agents got stuck on, with the test attached." };
export const dynamic = "force-dynamic";

const SHOWN = 12;

function Table({ records, fresh }: { records: RecordSummary[]; fresh: boolean }) {
  return (
    <div className="table-box">
      <table className="table">
        <thead>
          <tr>
            <th scope="col" style={{ width: "42%" }}>
              Task
            </th>
            <th scope="col">Repo</th>
            <th scope="col">Language</th>
            <th scope="col" className="r">
              Change
            </th>
            <th scope="col" className="r">
              Tool calls
            </th>
            <th scope="col" className="r">
              {fresh ? "Opens in" : "Added"}
            </th>
          </tr>
        </thead>
        <tbody>
          {records.slice(0, SHOWN).map((r) => (
            <tr key={r.id}>
              <td>
                <Link href={`/records/${r.id}`}>{r.title}</Link>
              </td>
              <td className="mono">{r.repoName}</td>
              <td>{language(r.language)}</td>
              <td className="r">{r.change && <Churn change={r.change} />}</td>
              <td className="r">{r.difficulty?.toolCalls ?? <span className="small">not measured</span>}</td>
              <td className="r" style={{ whiteSpace: "nowrap" }}>
                {fresh && r.opensAt ? plural(daysLeft(r.opensAt), "day") : date(r.createdAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function Labs() {
  const { fresh, free } = await getFeed();
  const mined = free.filter((r) => r.source?.kind === "mined").length;
  return (
    <>
      <div className="wrap head">
        <h1 style={{ maxWidth: "20ch" }}>Real problems that real agents got stuck on, with the test attached.</h1>
        <p className="lead">Every record is a runnable task: a pinned environment, an instruction, a check that fails, and a change that is known to pass it.</p>
        <div className="actions">
          <a className="btn" href={`${REPO}/issues/new?title=${encodeURIComponent("Buyer feed: ")}`}>
            Ask for a batch
          </a>
          <a className="btn plain" href="#feed">
            See the feed
          </a>
        </div>
      </div>

      <section className="band white">
        <div className="wrap split">
          <div className="intro">
            <h2>First to you, then to everyone</h2>
            <p className="lead">The write-up is public on day one. The runnable task goes to buyers for 90 days, and then it opens.</p>
            <p className="soft">You can pay more to be the only buyer in that window. Contributors can also skip it and open everything at once.</p>
          </div>
          <div className="window">
            <div className="window-bar">
              <div className="paid">
                <b>Days 1 to 90</b>
                <span>Buyers get the environment, the tests, the run logs and any hidden test.</span>
              </div>
              <div className="free">
                <b>After day 90</b>
                <span>The whole task is free.</span>
              </div>
            </div>
            <p className="small">
              For scale: most tasks like these sell for $200 to $2,000, and exclusive ones for 4 to 5 times more. Source: <a href={SOURCES.epoch.url}>{SOURCES.epoch.name}</a>. Cairn has not set prices yet.
            </p>
          </div>
        </div>
      </section>

      <section className="band" id="feed">
        <div className="wrap" style={{ display: "grid", gap: "clamp(2.5rem, 5vw, 4rem)" }}>
          <div style={{ display: "grid", gap: "1.25rem" }}>
            <h2>Fresh feed</h2>
            {fresh.length ? (
              <>
                <p className="soft">{plural(fresh.length, "task")} inside the 90-day window.</p>
                <Table records={fresh} fresh />
              </>
            ) : (
              <Empty title="No task is inside its window">
                <p>New records land here the moment they pass their rerun.</p>
              </Empty>
            )}
          </div>
          <div style={{ display: "grid", gap: "1.25rem" }}>
            <h2>Free for everyone</h2>
            {free.length ? (
              <>
                {mined > 0 && (
                  <p className="soft">
                    {mined === free.length ? "So far these are" : `${mined} of these are`} rebuilt from public Git history, so there was no session to measure. Shared sessions bring the tool calls, cost and time.
                  </p>
                )}
                <p className="soft">{plural(free.length, "task")} open now. Take the folders from the repo, or export them as a Harbor dataset:</p>
                <Command label="Export the free records">{"node packages/registry/bin/cairn-registry.mjs export --out tasks --window free"}</Command>
                <Table records={free} fresh={false} />
                {free.length > SHOWN && (
                  <p>
                    <Link href="/search?status=verified">See every verified record</Link>
                  </p>
                )}
              </>
            ) : (
              <p className="soft">Nothing yet. The first tasks open when their window ends.</p>
            )}
          </div>
        </div>
      </section>

      <section className="band white">
        <div className="wrap split">
          <div className="intro">
            <h2>What you get in a task</h2>
            <p className="lead">
              A folder in the <a href={SOURCES.harbor.url}>Harbor</a> format. Nothing to convert.
            </p>
            <p className="soft">You buy the state of a public repo and its test. Session logs are never part of a record.</p>
          </div>
          <dl className="steps" style={{ counterReset: "none" }}>
            {[
              ["instruction.md", "The problem, as an agent gets it."],
              ["environment/", "The commit, the runtime and the lockfile, so it builds the same way every time."],
              ["tests/", "The check, with the final test files held still."],
              ["solution/", "The change that passed."],
              ["record.json", "Both runs on each side, and what the session took: tool calls, spend, time and help from the person. Where nobody measured it, it says so."],
            ].map(([name, what]) => (
              <div key={name} style={{ display: "grid", gridTemplateColumns: "minmax(8.5rem, 11rem) minmax(0, 1fr)", gap: "1rem", padding: "1.1rem 0", borderBottom: "1px solid var(--line)" }}>
                <dt className="mono" style={{ fontWeight: 600 }}>
                  {name}
                </dt>
                <dd className="soft">{what}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="band">
        <div className="wrap split">
          <div className="intro">
            <h2>Where the money goes</h2>
            <p className="lead">Half of every sale goes to the person who solved it, and a tenth to the project the code came from.</p>
            <p className="soft">This split is a proposal. Nothing has sold yet, so tell us if it is wrong.</p>
          </div>
          <div className="cut">
            <div style={{ "--rock": "#c3c8c0" } as React.CSSProperties}>
              <b>50%</b>
              <span>The contributor</span>
            </div>
            <div style={{ "--rock": "#dadcd5", paddingInline: "0.8rem" } as React.CSSProperties}>
              <b style={{ fontSize: "1.5rem" }}>10%</b>
              <span className="small">Project</span>
            </div>
            <div style={{ "--rock": "#d2d6cf" } as React.CSSProperties}>
              <b>40%</b>
              <span>Cairn</span>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
