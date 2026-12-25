import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Command } from "@/components/copy";
import { Frame, PageHead } from "@/components/page-head";
import { Button, Cap, Churn, Empty, Pill, Sep, TextLink } from "@/components/ui";
import { getFeed, getRecord } from "@/lib/data";
import { date, daysLeft, language, plural } from "@/lib/format";
import { REPO, SOURCES } from "@/lib/site";
import type { RecordDetail, RecordSummary } from "@/lib/types";
import "../pages.css";

export const metadata: Metadata = { title: "For labs", description: "Real problems that real agents got stuck on, with the test attached." };
export const dynamic = "force-dynamic";

const SHOWN = 12;
const BATCH = `${REPO}/issues/new?title=${encodeURIComponent("Buyer feed: ")}`;

const PARTS = [
  ["instruction.md", "The problem, as an agent gets it."],
  ["environment/", "The commit, the runtime and the lockfile, so it builds the same way every time."],
  ["tests/", "The check, with the final test files held still."],
  ["solution/", "The change that passed."],
  ["record.json", "The runs on each side, and what the session took. Where nobody measured it, it says so."],
] as const;

function Table({ records, fresh }: { records: RecordSummary[]; fresh: boolean }) {
  // Tool calls only show once a session has been measured.
  const measured = records.some((r) => r.difficulty?.toolCalls != null);
  return (
    <div className="table-box dots">
      <table className="table feed">
        <thead>
          <tr>
            <th scope="col">Task</th>
            <th scope="col">Repo</th>
            <th scope="col">Language</th>
            <th scope="col" className="r">
              Change
            </th>
            {measured && (
              <th scope="col" className="r">
                Tool calls
              </th>
            )}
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
              {measured && <td className="r">{r.difficulty?.toolCalls ?? <span className="small">not measured</span>}</td>}
              <td className="r">{fresh && r.opensAt ? plural(daysLeft(r.opensAt), "day") : date(r.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One real task folder, opened at its instruction. */
function Folder({ r }: { r: RecordDetail }) {
  return (
    <div className="folder-art">
      <Image src="/art/mountain.webp" alt="" fill sizes="(max-width: 810px) 100vw, 750px" />
      <div className="folder" data-r="big">
        <div className="folder-bar">
          <Image src="/art/dots.webp" alt="" width={300} height={115} />
          <Link className="mono" href={`/records/${r.id}`}>
            {r.id}
          </Link>
        </div>
        <div className="folder-in">
          <ul className="files" aria-label="Files in this task">
            {r.files
              .filter((f) => !f.startsWith("proof/"))
              .map((f) => (
                <li key={f} className={f === "instruction.md" ? "on" : undefined}>
                  {f}
                </li>
              ))}
          </ul>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs the keyboard */}
          <pre className="out" tabIndex={0}>
            {r.instruction}
          </pre>
        </div>
      </div>
    </div>
  );
}

export default async function Labs() {
  const { fresh, free } = await getFeed();
  const all = [...fresh, ...free];
  const live = all.filter((r) => r.source?.kind === "session").length;
  const sample = free.length ? await getRecord((free.find((r) => r.repoName === "Kludex/starlette") ?? free[0]!).id) : null;
  return (
    <>
      <PageHead
        tall
        pill="FOR LABS"
        title="Real problems that real agents got stuck on, with the test attached."
        lead={
          all.length > 0 && !live
            ? "Every verified record is a runnable task. Today’s were rebuilt from public Git history. Sessions add the ones agents hit live."
            : "Every verified record is a runnable task: a pinned environment, a check that fails, and a change known to pass it."
        }
      >
        <div className="acts">
          <Button href={BATCH}>Ask for a batch</Button>
          <Button look="dim" href="#feed">
            See the feed
          </Button>
        </div>
      </PageHead>

      <section className="sec">
        <div className="in">
          <Cap pill="THE WINDOW" title="First to you, then to everyone">
            The write-up is public on day one. The runnable task goes to buyers for 90 days, and then it opens.
          </Cap>
          <div className="window dots">
            <div className="window-paid">
              <p>Days 1 to 90</p>
              <h3>Buyers</h3>
              <p>The environment, the tests, the run logs and any hidden test. You can pay more to be the only buyer in that window.</p>
            </div>
            <div className="window-free">
              <p>After day 90</p>
              <h3>Everyone</h3>
              <p>The whole task is free. Contributors can also skip the window and open it at once.</p>
            </div>
          </div>
          <p className="aside small prose">
            For scale: most tasks like these sell for $200 to $2,000, and exclusive ones for 4 to 5 times more. Source: <a href={SOURCES.epoch.url}>{SOURCES.epoch.name}</a>. Cairn has not set prices yet.
          </p>
          <Sep />
        </div>
      </section>

      <section className="sec">
        <div className="in">
          <Cap pill="THE TASK" title="A folder you can run">
            In the Harbor task format, with nothing to convert.
          </Cap>
          <div className="contact dots">
            <div className="contact-say prose">
              <dl className="parts">
                {PARTS.map(([name, what]) => (
                  <div key={name}>
                    <dt className="mono">{name}</dt>
                    <dd>{what}</dd>
                  </div>
                ))}
              </dl>
              <p className="parts-note small">
                You buy the state of a public repo and its test. Session logs are never part of a record. The format is documented by <a href={SOURCES.harbor.url}>Harbor</a>.
              </p>
            </div>
            {sample && <Folder r={sample} />}
          </div>
          <Sep />
        </div>
      </section>

      <Frame id="feed">
        <div className="bar">
          <h2>
            Fresh feed <small>{fresh.length}</small>
          </h2>
          {fresh.length > 0 && <p>{plural(fresh.length, "task")} inside the 90-day window.</p>}
        </div>
        {fresh.length ? (
          <Table records={fresh} fresh />
        ) : (
          <Empty title="No task is inside its window" art="depth">
            <p>Fixes shared from sessions land here the moment they pass their rerun. Every record so far is free.</p>
          </Empty>
        )}
        <Sep slim />
        <div className="bar">
          <h2>
            Free for everyone <small>{free.length}</small>
          </h2>
          {free.length > SHOWN && <TextLink href="/search?status=verified">See every verified record</TextLink>}
        </div>
        {free.length ? (
          <>
            <Table records={free} fresh={false} />
            <div className="pane export">
              <p>Take the folders from the repo, or export them as a Harbor dataset:</p>
              <Command label="Export the free records">{"node packages/registry/bin/cairn-registry.mjs export --out tasks --window free"}</Command>
            </div>
          </>
        ) : (
          <div className="pane">
            <p>Nothing yet. The first tasks open when their window ends.</p>
          </div>
        )}
        <Sep />
      </Frame>

      <section className="sec">
        <div className="in">
          <Cap pill="THE SPLIT" title="Where the money would go">
            Half of every sale to the person who solved it, and a tenth to the project the code came from. This is a proposal. Nothing has sold yet.
          </Cap>
          <dl className="split-bar">
            {(
              [
                ["The contributor", 50],
                ["The project", 10],
                ["Cairn", 40],
              ] as const
            ).map(([who, share]) => (
              <div key={who} style={{ flexGrow: share }}>
                <dt>{who}</dt>
                <dd>{share}%</dd>
              </div>
            ))}
          </dl>
          <div className="closing">
            <Pill>TALK TO US</Pill>
            <h2>Tell us what your agents fail at</h2>
            <p>Name the language, the kind of bug and how many tasks you want.</p>
            <Button href={BATCH}>Ask for a batch</Button>
          </div>
          <Sep />
        </div>
      </section>
    </>
  );
}
