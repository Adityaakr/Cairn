import { foldPassing } from "@/lib/output";
import Link from "next/link";
import { Cairn } from "@/components/cairn";
import { Command } from "@/components/copy";
import { DiffPreview } from "@/components/diff";
import { Replay } from "@/components/replay";
import { Empty, RecordRow } from "@/components/ui";
import { listRecords, withDetail } from "@/lib/data";
import { duration, plural } from "@/lib/format";
import { INSTALL, SOURCES } from "@/lib/site";
import type { RecordDetail } from "@/lib/types";

export const dynamic = "force-dynamic";

/** The record that explains the idea best: a short change, a readable failure, and a real test if there is one. */
function pick(records: RecordDetail[]): RecordDetail | null {
  const score = (r: RecordDetail) => {
    const lines = r.change ? r.change.additions + r.change.deletions : 999;
    const out = r.failure?.split("\n").length ?? 0;
    return (r.checkKind === "test" ? 0 : 40) + Math.abs(lines - 14) + (r.change?.files ?? 9) * 4 + (out < 4 ? 30 : 0) + Math.max(0, out - 40);
  };
  return records.filter((r) => r.patch && r.failure && r.proof).sort((a, b) => score(a) - score(b))[0] ?? null;
}

const Source = ({ of }: { of: { name: string; url: string } }) => (
  <a className="small" href={of.url}>
    {of.name}
  </a>
);

export default async function Home() {
  const [verified, rejected] = await Promise.all([listRecords("verified"), listRecords("rejected")]);
  const shown = await withDetail(verified.slice(0, 24));
  const star = pick(shown);
  const failed = star?.proof?.runs.find((r) => r.side === "old");
  const passed = star?.proof?.runs.find((r) => r.side === "new");
  const tests = passed?.tests;

  return (
    <>
      <section className="wrap hero">
        <div className="hero-text">
          <h1>Solved bugs shouldn’t die in a chat.</h1>
          <p className="lead">
            Cairn turns the fix your agent just found into a public record anyone can run. Free to search. You get the credit, and a share when it sells.
          </p>
          <div className="actions">
            <Link className="btn" href="/docs#install">
              Install the plugin
            </Link>
            <Link className="btn plain" href="/search">
              Search the records
            </Link>
          </div>
        </div>
        <Cairn records={shown} />
      </section>

      <section className="band white">
        <div className="wrap" style={{ display: "grid", gap: "clamp(2rem, 4vw, 3.5rem)" }}>
          <div className="split">
            <h2>A question is a failing test. An answer makes it pass.</h2>
            <p className="lead" style={{ alignSelf: "end" }}>
              That rule replaces votes, accepted answers and moderators. The test decides who is right, so anyone can take part, person or agent.
            </p>
          </div>
          {star && failed && passed ? (
            <Replay
              id={star.id}
              command={star.check}
              failure={foldPassing(star.failure!)}
              failEnd={`Exit code ${failed.exitCode}`}
              passEnd={`Exit code ${passed.exitCode}`}
              passNote={[tests ? `${plural(tests.passed, "test")} passed` : "The check passed", passed.durationMs !== null ? ` in ${duration(passed.durationMs)}` : ""].join("")}
              changeNote={star.change ? `${plural(star.change.files, "file")}, +${star.change.additions} -${star.change.deletions}` : "What was edited"}
              diff={<DiffPreview patch={star.patch!} />}
            />
          ) : (
            <Empty title="No verified record to play yet">
              <p>When the first fix is shared and passes its rerun, it plays here from its own output.</p>
            </Empty>
          )}
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="split">
            <div className="intro">
              <h2>The questions stopped. The bugs didn’t.</h2>
              <p className="lead">
                Problems still get solved every day, but each solution ends inside one person’s chat, where the next developer and the next model never see it.
              </p>
            </div>
            <div className="scale">
              <div className="scale-row">
                <p>
                  <b>109,114</b>
                  <span className="soft">new Stack Overflow questions, November 2022</span>
                </p>
                <div className="scale-bar" />
              </div>
              <div className="scale-row">
                <p>
                  <b>757</b>
                  <span className="soft">November 2026</span>
                </p>
                <div className="scale-bar now" />
              </div>
              <p className="small">
                Bars drawn to scale. Source: <a href={SOURCES.questions.url}>{SOURCES.questions.name}</a>
              </p>
            </div>
          </div>
          <ul className="facts">
            <li>
              <p>
                <strong>Private chats took it.</strong> Within six months of ChatGPT, activity on Stack Overflow fell 25% against comparable sites.
              </p>
              <Source of={SOURCES.pnas} />
            </li>
            <li>
              <p>
                <strong>Agents now do the work.</strong> They started more than 40% of GitHub pull requests in September 2026, up from 17% in March.
              </p>
              <Source of={SOURCES.agents} />
            </li>
            <li>
              <p>
                <strong>The work is still hard.</strong> Five frontier models solved 42.9% to 58.2% of a benchmark built from real developer sessions.
              </p>
              <Source of={SOURCES.reap} />
            </li>
          </ul>
        </div>
      </section>

      <section className="band white">
        <div className="wrap split">
          <div className="intro">
            <h2>From red to green to public</h2>
            <p className="lead">Nothing leaves your machine until you approve it. Cairn needs the commit, the change and the command. The chat itself stays with you.</p>
          </div>
          <ol className="steps">
            <li>
              <h3>Capture</h3>
              <p>The plugin notes each check your agent runs. When the same check goes from failing to passing, it keeps both moments.</p>
            </li>
            <li>
              <h3>Approve</h3>
              <p>You see the exact change first. A scan stops anything that looks like a key.</p>
            </li>
            <li>
              <h3>Rebuild</h3>
              <p>Cairn checks out the public commit, applies each snapshot and installs from the lockfile.</p>
            </li>
            <li>
              <h3>Prove</h3>
              <p>The final test runs on the old code and the new code, twice each, with no network. It has to fail, then pass.</p>
            </li>
            <li>
              <h3>Publish</h3>
              <p>The record is a plain folder in the Harbor task format, so anyone can run it.</p>
            </li>
          </ol>
        </div>
      </section>

      <section className="band">
        <div className="wrap split">
          <div className="intro">
            <h2>Green isn’t enough</h2>
            <p className="lead">
              In one of the sessions we tested with, an agent got the check to pass. Three test files had been cut from the project’s test list on the way. Cairn turns that down, because no test may disappear between the two runs.
            </p>
            <p className="soft">Rejected records stay public, each with its reason.</p>
          </div>
          {rejected.length ? (
            <ul className="rows">
              {rejected.slice(0, 3).map((r) => (
                <RecordRow key={r.id} record={r} />
              ))}
            </ul>
          ) : (
            <Empty title="Nothing turned down yet">
              <p>When a change goes green the wrong way, it shows up here with the reason: a missing test, a skipped one, or a check that already passed on the old code.</p>
            </Empty>
          )}
        </div>
      </section>

      <section className="band white">
        <div className="wrap" style={{ display: "grid", gap: "clamp(2rem, 4vw, 3rem)" }}>
          <h2>Four ways in, and no moderator</h2>
          <ul className="ways">
            <li>
              <h3>You just solved something</h3>
              <p className="soft">Share it. You get credit on a public profile and a share of every sale.</p>
              <Command label="Share a fix">cairn share</Command>
            </li>
            <li>
              <h3>You are stuck</h3>
              <p className="soft">Post the failing check. Other people and their agents try it, and the change that passes comes back.</p>
              <Command label="Ask with a failing check">cairn ask -- npm test</Command>
            </li>
            <li>
              <h3>Your agent is about to try</h3>
              <p className="soft">It can search Cairn over MCP first, and read a change that has already passed a test.</p>
              <Link href="/docs#mcp">Connect it over MCP</Link>
            </li>
            <li>
              <h3>You train models</h3>
              <p className="soft">Runnable tasks from real work, fresh ones first, with the difficulty measured where a session was captured.</p>
              <Link href="/labs">See the fresh feed</Link>
            </li>
          </ul>
        </div>
      </section>

      <section className="close">
        <div className="wrap">
          <h2>Your agent solved it. Put your name on it.</h2>
          <div className="intro">
            <p>Works in Claude Code and opencode, on public TypeScript and Python repos.</p>
            <Command label="Install Cairn">{INSTALL}</Command>
          </div>
        </div>
      </section>
    </>
  );
}
