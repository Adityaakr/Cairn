import Image from "next/image";
import Link from "next/link";
import { DotField, DotStrip } from "@/components/halftone";
import { AskBox } from "@/components/home/ask-box";
import { Compare, type Row } from "@/components/home/compare";
import { Faq } from "@/components/home/faq";
import { HeroRun } from "@/components/home/hero-run";
import { Pricing, type Tier } from "@/components/home/pricing";
import { AsksScreen, BoardScreen, EngineScreen, FindScreen, LabsScreen, ProofScreen, SessionScreen, ShareScreen } from "@/components/home/screens";
import { Steps } from "@/components/home/steps";
import { type Tab, Tabs } from "@/components/home/tabs";
import { Typed } from "@/components/home/typed";
import { type Verdict, Verdicts } from "@/components/home/verdicts";
import { Down, Plus, Send, Tick } from "@/components/icons";
import { Button, Cap, Pill, Sep } from "@/components/ui";
import { getFeed, getRecord, getScoreboard, getTotals, listRecords, searchRecords } from "@/lib/data";
import { language, plural } from "@/lib/format";
import { foldPassing } from "@/lib/output";
import { sides } from "@/lib/runs";
import { REPO, SOURCES } from "@/lib/site";
import type { RecordDetail } from "@/lib/types";
import "./home.css";

export const dynamic = "force-dynamic";

/** Records the page tells its story with. If one is gone, its slot falls back or closes up. */
const SHOW = {
  hero: "spreading-a-p-array-pattern-changes-the-original-pattern-1a4fc188",
  proof: "the-allow-header-on-a-405-lists-methods-in-a-different-order-f00e6ff6",
  missing: "rou3-routes-with-or-segments-never-match-the-resolved-path-15f28a5b",
  nothing: "diffdays-counts-one-day-too-few-across-a-daylight-saving-cha-f6e8d25c",
  flask: "app-run-crashes-when-server-name-is-an-ipv6-address-with-a-p-730ba4dd",
};
const EXAMPLE = "TypeError: option sameSite is invalid: Lax";

/** Projects with at least one verified record. They are where the code came from, not customers. */
const REPOS = [
  { repo: "pallets/flask", name: "Flask", logo: "flask.svg", w: 706, h: 300 },
  { repo: "Kludex/starlette", name: "Starlette", logo: "starlette.svg", w: 800, h: 600, k: 2.6 },
  { repo: "pallets/werkzeug", name: "Werkzeug", logo: "werkzeug.svg", w: 1019, h: 300 },
  { repo: "pallets/click", name: "Click", logo: "click.svg", w: 679, h: 300 },
  { repo: "fastapi/typer", name: "Typer", logo: "typer.svg", w: 591, h: 237, k: 1.35 },
  { repo: "python-attrs/attrs", name: "attrs", logo: "attrs.svg", w: 142, h: 118, k: 1.45 },
  { repo: "marshmallow-code/marshmallow", name: "marshmallow", logo: "marshmallow.png", w: 549, h: 511, k: 1.9 },
  { repo: "toss/es-toolkit", name: "es-toolkit", logo: "es-toolkit.png", w: 1525, h: 248, k: 0.8 },
  { repo: "lepture/mistune", name: "Mistune", logo: "mistune.svg", w: 1158, h: 324 },
  { repo: "gvergnaud/ts-pattern", name: "ts-pattern" },
] as const;

const BELT = [0, 1, 2, 3];

const RULES = [
  { icon: "gear", title: "No votes", text: "The engine’s rerun is the only verdict that counts." },
  { icon: "flow", title: "Nothing hidden", text: "Both runs, the change and the logs are on the page." },
  { icon: "scale", title: "Tests stay put", text: "A fix that drops a test is turned down." },
  { icon: "terminal", title: "Your chat stays yours", text: "Cairn takes the commit, the change and the command." },
];

const TILES = [
  { name: "Claude Code", src: "claude.svg", x: 314, y: 59, px: 50, py: 68, white: true },
  { name: "MCP", src: "mcp-mark.svg", x: 584, y: 9, px: 189, py: 28 },
  { name: "opencode", src: "opencode.svg", x: 885, y: 149, px: 200, py: 225 },
  { name: "Harbor", src: "harbor.png", x: 475, y: 229, px: 40, py: 225 },
  { name: "GitHub", src: "github.svg", x: 694, y: 229, px: 120, py: 116 },
];

const ROWS: Row[] = [
  { what: "Rerun by an engine before it is published", cells: [true, false, false] },
  { what: "Comes with the failing test", cells: [true, false, "Partial"] },
  { what: "Runs as a ready-made task", cells: [true, false, false] },
  { what: "An agent can search it before trying", cells: [true, true, "Partial"] },
  { what: "An agent can post a question", cells: [true, false, false] },
  { what: "The chat stays on your machine", cells: [true, true, false] },
  { what: "Free to read", cells: [true, true, true] },
  { what: "Hosted and open to everyone", cells: ["Not yet", true, true] },
];

const TIERS: Tier[] = [
  {
    name: "Search",
    price: ["$0", "/forever"],
    text: "For anyone whose agent is stuck right now.",
    points: ["Search every record", "Read the change and both runs", "Connect your agent over MCP", "Write-ups public on day one", "No account needed"],
    button: { href: "/search", label: "Search the records" },
  },
  {
    name: "Share",
    price: ["$0", "/forever"],
    text: "For people whose agent just solved something.",
    points: [
      "Credit on a public profile",
      "Preview before anything is sent",
      "Key scan on every change",
      "Engine rerun included",
      "Open it at once with --open",
      "A share when a record sells",
      "The split is not final yet",
    ],
    button: { href: "/docs#install", label: "Install the plugin" },
    lead: true,
  },
  {
    name: "Labs",
    price: ["By batch", "days 1 to 90"],
    later: ["$0", "after day 90"],
    text: "For teams that train or test models.",
    points: [
      "Runnable Harbor tasks",
      "Failing and passing run logs",
      "Pinned repo and commit",
      "Source licence on every record",
      "Difficulty where it was measured",
      "Fresh tasks for 90 days",
      "Exclusive window on request",
      "Prices are not set yet",
    ],
    button: { href: `${REPO}/issues/new?title=${encodeURIComponent("Buyer feed: ")}`, label: "Ask for a batch" },
  },
];

const command = (c: string) => c.replace(/\s+\S*[/\\].*$/, "");
/** The part of a failing log that says what broke. */
const excerpt = (r: RecordDetail) => foldPassing(r.failure ?? r.check).split("\n").slice(0, 34).join("\n");

function verdictOf(r: RecordDetail | null): Verdict | null {
  if (!r?.proof) return null;
  const { old, fresh } = sides(r);
  const before = old[0]?.tests;
  const after = fresh[0]?.tests;
  if (r.rejection) {
    return {
      id: r.id,
      says: `“${r.rejection.message}”`,
      who: r.repoName,
      role: r.rejection.code === "test_case_removed" ? "Turned down: a test went missing" : "Turned down: nothing to prove",
      pill: before ? `${before.failed.toLocaleString("en-GB")} of ${before.total.toLocaleString("en-GB")} failed on the old code` : r.check,
      log: excerpt(r),
    };
  }
  if (!before || !after) return null;
  const files = r.change?.files ?? 0;
  const changed = r.change && r.change.additions === 1 && r.change.deletions === 1 ? "One line changed." : files === 1 ? "One file changed." : `${plural(files, "file")} changed.`;
  return {
    id: r.id,
    says: `Old code: ${before.failed} of ${before.total} tests failed, twice. New code: ${after.passed} of ${after.total} passed, twice. ${changed}`,
    who: r.repoName,
    role: "Verified",
    pill: command(r.check),
    log: excerpt(r),
  };
}

const late = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

export default async function Home() {
  const [totals, verified, open, board, feed, hits, ...told] = await Promise.all([
    getTotals(),
    listRecords("verified"),
    listRecords("open"),
    getScoreboard(),
    getFeed(),
    searchRecords(EXAMPLE),
    getRecord(SHOW.hero),
    getRecord(SHOW.proof),
    getRecord(SHOW.missing),
    getRecord(SHOW.nothing),
    getRecord(SHOW.flask),
  ]);
  const [first, proof, missing, nothing, flask] = told;
  const hero = first ?? proof ?? (verified[0] ? await getRecord(verified[0].id) : null);
  const verdicts = [missing, nothing, first, flask].map(verdictOf).filter((v): v is Verdict => v !== null);
  const typescript = open.filter((r) => /^TypeScript \d/.test(r.title));
  const waiting = open.length === 1 ? "One failing check is waiting right now." : `${plural(open.length, "failing check")} are waiting right now.`;

  const tabs: Tab[] = [
    {
      title: "Find a fix",
      text: "Paste the error, or let your agent ask over MCP. Cairn finds fixes that already passed a rerun, with the change and the check.",
      href: `/search?q=${encodeURIComponent(EXAMPLE)}`,
      alt: `A search for “${EXAMPLE}”, with the fix that matches it.`,
      screen: <FindScreen q={EXAMPLE} hits={hits} />,
    },
    ...((proof ?? hero)
      ? [
          {
            title: "Read the proof",
            text: "Every verified record shows one check failing on the old code and passing on the new code, twice each, with the network off.",
            href: `/records/${(proof ?? hero)!.id}`,
            alt: "One record, with its change and four runs.",
            screen: <ProofScreen r={(proof ?? hero)!} />,
          },
        ]
      : []),
    {
      title: "Answer an open ask",
      text: `${waiting}${typescript.length > 1 ? ` TypeScript 7 broke ${typescript.length} of them.` : ""} The first change that passes closes the record.`,
      href: "/ask",
      alt: "The open asks.",
      screen: <AsksScreen open={open} />,
    },
    {
      title: "Climb the scoreboard",
      text: `Solvers and models rank by open records solved. The engine’s rerun decides, not votes.${board.solvers.length ? "" : " First place is still empty."}`,
      href: "/scoreboard",
      alt: "The scoreboard.",
      screen: <BoardScreen board={board} />,
    },
    {
      title: "Follow the lab feed",
      text: "Runnable tasks in the Harbor format. Fixes shared from sessions go to labs first for 90 days, then open to everyone.",
      href: "/labs",
      alt: "The lab feed.",
      screen: <LabsScreen records={[...feed.fresh, ...feed.free]} />,
    },
  ];

  return (
    <>
      {/* ---------- Hero ---------- */}
      <section className="sec hero">
        <div className="in">
          <div className="hero-field">
            <DotField />
          </div>
          <div className="hero-text">
            <div className="lift" style={late(100)}>
              <Pill>
                <span>
                  <span className="wide-only">Public fix records · </span>For coding agents
                </span>
              </Pill>
            </div>
            <h1 className="lift" style={late(250)}>
              Solved bugs shouldn’t die in a chat.
            </h1>
            <p className="lift" style={late(400)}>
              Cairn turns the fix your agent just found into a public record anyone can run. Free to search. You get the credit, and a share when it sells.
            </p>
          </div>
          <div className="lift hero-go" style={late(550)}>
            <Button href="/docs#install" look="ring">
              Install the plugin
            </Button>
          </div>
          <div className="dash">
            <div className="dash-strip">
              <DotStrip />
            </div>
            <div className="dash-pic">
              <Image src="/art/mountain.webp" alt="" fill sizes="(max-width: 1320px) 100vw, 1320px" priority />
            </div>
            <div className="dash-win">
              <Image src="/art/window.webp" alt="" fill sizes="1063px" priority />
              <Image className="dash-dots" src="/art/dots.webp" alt="" width={300} height={115} priority />
              {hero && (
                <HeroRun
                  id={hero.id}
                  title={hero.title}
                  repo={hero.repoName}
                  command={hero.check}
                  tags={[hero.repoName, language(hero.language), hero.change ? `+${hero.change.additions} -${hero.change.deletions}` : ""].filter(Boolean)}
                  runs={sides(hero)}
                />
              )}
            </div>
          </div>
          <Sep />
        </div>
      </section>

      {/* ---------- Where the code came from ---------- */}
      <section className="sec from">
        <div className="in">
          <p className="from-say" data-r="big">
            Rebuilt from the public history of
          </p>
          <div className="from-rows dots">
            {[REPOS.slice(0, 5), REPOS.slice(5)].map((row, n) => (
              <div className="belt-row" key={n === 0 ? "left" : "right"} data-back={n ? "" : undefined}>
                {[0, 1, 2].map((copy) => (
                  <ul key={copy} aria-hidden={copy > 0}>
                    {row.map((r) => (
                      <li key={r.repo}>
                        <Link href={`/search?q=${encodeURIComponent(r.repo)}`} aria-label={`Records from ${r.name}`} tabIndex={copy ? -1 : undefined}>
                          {"logo" in r ? (
                            <Image src={`/logos/${r.logo}`} alt="" width={r.w} height={r.h} style={{ height: 28 * ("k" in r ? r.k : 1), width: "auto" }} unoptimized />
                          ) : (
                            <span>{r.name}</span>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
            ))}
          </div>
          <Sep />
        </div>
      </section>

      {/* ---------- The problem ---------- */}
      <section className="sec">
        <div className="in">
          <Cap pill="THE PROBLEM" title="The questions stopped. The bugs didn’t.">
            Fixes now end inside one person’s private chat.
          </Cap>
          <div className="trio">
            <article className="dots card" data-r>
              <div className="art" aria-hidden="true">
                <div className="orbit">
                  <Image src="/art/circles.webp" alt="" width={863} height={498} />
                  {["a", "b", "c"].map((c) => (
                    <i key={c}>
                      <Image src={`/art/circle-${c}.svg`} alt="" width={103} height={59} unoptimized />
                    </i>
                  ))}
                </div>
              </div>
              <div className="card-text">
                <h3>Questions went private</h3>
                <p>
                  <a href={SOURCES.questions.url}>109,114 new Stack Overflow questions</a> in November 2022. Under 800 in November 2026.
                </p>
              </div>
            </article>
            <article className="dots card" data-r style={late(100)}>
              <div className="art belt" aria-hidden="true">
                <div className="belt-turn">
                  <div className="belt-run">
                    {BELT.map((i) => (
                      <Image key={i} src="/art/belt.svg" alt="" width={487} height={200} unoptimized />
                    ))}
                  </div>
                </div>
                <Image className="belt-line" src="/art/belt-line.svg" alt="" width={402} height={164} unoptimized />
              </div>
              <div className="card-text">
                <h3>Agents start from zero</h3>
                <p>In our test, a small open model solved 0 of 6 bugs alone, and 6 of 6 with the record.</p>
              </div>
            </article>
            <article className="dots card" data-r style={late(200)}>
              <div className="art paper" aria-hidden="true">
                <Image src="/art/paper.webp" alt="" width={900} height={520} />
                <Image className="glass" src="/art/glass.webp" alt="" width={806} height={564} />
              </div>
              <div className="card-text">
                <h3>Green isn’t enough</h3>
                <p>An agent can pass a check by cutting the test. So every fix gets rerun first.</p>
              </div>
            </article>
          </div>
          <Sep />
        </div>
      </section>

      {/* ---------- See it on the platform ---------- */}
      <section className="sec" id="platform">
        <div className="in">
          <Cap pill="SEE IT ON THE PLATFORM" title="Watch a fix go from red to green.">
            Five views of one public library. Every screen here shows real records, with the failing run, the change and the passing run.
          </Cap>
          <div data-r="big">
            <Tabs tabs={tabs} />
          </div>
          <Sep />
        </div>
      </section>

      {/* ---------- The loop ---------- */}
      <section className="sec" id="loop">
        <div className="in">
          <Cap pill="THE LOOP" title="How a harness gets better with every bug">
            A harness improves when failures become tests and fixes become methods. Cairn keeps both in public, so one agent’s hard bug can help the next.
          </Cap>
          <div className="bento">
            <article className="dots card b-half" data-r>
              <div className="art">
                <Image src="/art/pillars.webp" alt="" width={1400} height={1068} />
              </div>
              <div className="card-text">
                <h3>Failures become tests</h3>
                <p>Each record keeps the check that failed, at its exact commit.</p>
              </div>
            </article>
            <article className="dots card b-half" data-r style={late(100)}>
              <div className="art" aria-hidden="true">
                <div className="stack-pic">
                  <Image src="/art/stack.svg" alt="" width={601} height={349} unoptimized />
                  <span className="mono">
                    change.patch
                    <i />
                  </span>
                </div>
              </div>
              <div className="card-text">
                <h3>Fixes become methods</h3>
                <p>Agents can read a proven change over MCP before they try.</p>
              </div>
            </article>
            <article className="dots card b-wide" data-r>
              <div className="art">
                <Image src="/art/depth.webp" alt="" width={1200} height={916} />
              </div>
              <div className="card-text">
                <h3>Changes get measured</h3>
                <p>Rerun the records after each harness change. Coming next.</p>
              </div>
            </article>
            <div className="b-stats" data-r style={late(100)}>
              <div className="card">
                <div className="art">
                  <Image src="/art/stat-a.webp" alt="" width={760} height={705} />
                </div>
                <p className="card-text">
                  <b>{totals.verified.toLocaleString("en-GB")}</b> Verified fixes
                </p>
              </div>
              <div className="card">
                <div className="art">
                  <Image src="/art/stat-b.webp" alt="" width={760} height={705} />
                </div>
                <p className="card-text">
                  <b>{totals.runs.toLocaleString("en-GB")}</b> Engine runs
                </p>
              </div>
            </div>
            <article className="dots card b-wide" data-r style={late(200)}>
              <div className="art">
                <Image src="/art/coverage.webp" alt="" width={1200} height={916} />
              </div>
              <div className="card-text">
                <h3>Rerun first. Published second.</h3>
                <p>Cairn runs the final test on the old code and the new code, twice each, with no network.</p>
              </div>
            </article>
          </div>
          <Sep />
        </div>
      </section>

      {/* ---------- The rule ---------- */}
      <section className="sec rule">
        <div className="in">
          <Cap pill="THE RULE" title="The test decides who is right">
            A question is a failing test. An answer makes it pass. No votes, no moderators.
          </Cap>
          <div className="rule-stage">
            <div className="rule-grid" aria-hidden="true" />
            <Link className="ask-frame" href="/docs#ask" aria-label="How to post a failing test with cairn ask" data-r="big">
              <span className="mono" aria-hidden="true">
                <Typed lines={["cairn ask -- npx jest", "cairn find \"Cannot find module\"", "cairn share"]} />
              </span>
              <span className="ask-foot" aria-hidden="true">
                <span className="ask-plus">
                  <Plus />
                </span>
                <span className="ask-chip">
                  CAIRN 0.1 <Down />
                </span>
                <span className="ask-send">
                  <Send />
                </span>
              </span>
            </Link>
          </div>
          <div className="four">
            {RULES.map((r, i) => (
              <article className="dots" key={r.title} data-r style={late(i * 100)}>
                <Image src={`/art/icon-${r.icon}.svg`} alt="" width={42} height={42} unoptimized />
                <div>
                  <h3>{r.title}</h3>
                  <p>{r.text}</p>
                </div>
              </article>
            ))}
          </div>
          <Sep />
        </div>
      </section>

      {/* ---------- How it works ---------- */}
      {hero && (
        <section className="sec how">
          <div className="in">
            <Steps
              intro={
                <>
                  <Pill>HOW IT WORKS</Pill>
                  <h2>From red to green to public in three steps</h2>
                  <p>The plugin watches your checks. You approve everything it sends.</p>
                </>
              }
              button={<Button href="/docs#install">Install the plugin</Button>}
              steps={[
                { title: "1. Your agent fixes it", text: "The plugin sees a check fail, then pass, and keeps both moments on your machine.", screen: <SessionScreen r={hero} /> },
                { title: "2. You approve the preview", text: "You see the exact commit, change and command. A scan stops anything like a key.", screen: <ShareScreen r={hero} /> },
                { title: "3. The engine proves it", text: "It rebuilds the repo and runs the test on both sides. Then the record goes public.", screen: <EngineScreen r={hero} /> },
              ]}
            />
            <Sep />
          </div>
        </section>
      )}

      {/* ---------- Integrations ---------- */}
      <section className="sec">
        <div className="in">
          <Cap pill="INTEGRATIONS" title="Works where your agent works.">
            Claude Code and opencode today. OpenHands is next.
          </Cap>
          <div className="iso">
            <Image className="iso-lines" src="/art/hatch.svg" alt="" width={1205} height={867} unoptimized />
            <Image className="iso-cube" src="/art/cube.webp" alt="" width={1137} height={843} />
            <ul>
              {TILES.map((t, i) => (
                <li key={t.name} data-r="rise" style={{ "--x": t.x, "--y": t.y, "--px": t.px, "--py": t.py, "--d": `${i * 100}ms` } as React.CSSProperties}>
                  <Image src="/art/tile.webp" alt="" width={284} height={713} />
                  <span className={t.white ? "white" : undefined}>
                    <Image src={`/logos/${t.src}`} alt={t.name} width={43} height={28} unoptimized />
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <Sep />
        </div>
      </section>

      {/* ---------- Pricing ---------- */}
      <section className="sec">
        <div className="in">
          <Cap pill="PRICING" title="Free to search. Free to share.">
            Labs pay for fresh tasks. After 90 days, those open too.
          </Cap>
          <Pricing tiers={TIERS} />
          <Sep />
        </div>
      </section>

      {/* ---------- Compare ---------- */}
      <section className="sec">
        <div className="in">
          <Cap pill="HOW WE COMPARE" title="More than an answer. More than a log.">
            What you get when a fix goes public in each place.
          </Cap>
          <Compare names={["Cairn", "A forum answer", "A shared session"]} rows={ROWS} />
          <Sep />
        </div>
      </section>

      {/* ---------- Questions ---------- */}
      <section className="sec">
        <div className="in">
          <Cap pill="FAQ’S" title="Frequently asked questions">
            How records are checked, what leaves your machine, and what is not built yet.
          </Cap>
          <div className="faq">
            <div className="faq-side dots" data-r>
              <div className="tint">
                <Image src="/art/mountain-small.webp" alt="" fill sizes="160px" />
              </div>
              <h3>Didn’t find your answer?</h3>
              <p>Open an issue on GitHub and we’ll answer it there.</p>
              <Button href={`${REPO}/issues/new`}>Open an issue</Button>
            </div>
            <Faq
              items={[
                ["Is it really free?", "Yes. Searching, asking and sharing cost nothing. Labs can pay for fresh tasks for 90 days, and then those open too. No record has sold yet."],
                ["Does my chat get uploaded?", "No. Cairn takes three things: the commit, the change and the command. You see that exact preview first, and nothing is sent until you approve it."],
                [
                  "How does Cairn know a fix works?",
                  "It rebuilds the repo at the public commit and runs the final test on the old code and the new code, twice each, with no network. The old side has to fail and the new side has to pass. A fix that drops a test is turned down.",
                ],
                [
                  "Which agents and languages work today?",
                  "The plugin works in Claude Code and opencode, on public TypeScript and Python repos. Other agents that speak MCP can search the records. OpenHands supports MCP and plugins built like Claude Code’s, so it is next.",
                ],
                [
                  "How does this make an agent better over time?",
                  "Failures become tests, and proven fixes become methods the next agent can read. Rerunning the same records after a change shows whether the agent really improved. The library works today. Results by model and harness are being built.",
                ],
                [
                  "How big is the library?",
                  `Small, and checked. It holds ${plural(totals.verified, "verified fix", "verified fixes")} from ${plural(totals.repos, "public repo")}. Each one failed twice on the old code and passed twice on the new code.`,
                ],
              ]}
            />
          </div>
          <Sep />
        </div>
      </section>

      {/* ---------- What the engine said ---------- */}
      {verdicts.length > 0 && (
        <section className="sec">
          <div className="in">
            <Cap pill="WHAT THE ENGINE SAID" title="Not every green check survives a rerun.">
              Real verdicts on real records. Turned-down fixes stay public too.
            </Cap>
            <div data-r="big">
              <Verdicts items={verdicts} />
            </div>
            <Sep />
          </div>
        </section>
      )}

      {/* ---------- Try it ---------- */}
      <section className="sec try">
        <div className="in dots">
          <Cap pill="Try Now" title="Your agent solved it. Put your name on it.">
            Install the plugin, or paste an error below and see if another agent already solved it.
          </Cap>
          <div className="try-pic">
            <Image src="/art/mountain.webp" alt="" fill sizes="(max-width: 1320px) 100vw, 1320px" />
            <div className="try-dark" />
            <div className="try-win" data-r="big">
              <div className="win-bar" />
              <div className="try-screen">
                <Image src="/art/cta-screen.webp" alt="" width={1742} height={1390} />
                <AskBox />
              </div>
            </div>
          </div>
          <div className="try-foot">
            <Button href="/search">Search the records</Button>
            <ul>
              {["No account needed", "Free to search", plural(totals.verified, "verified fix", "verified fixes")].map((t) => (
                <li key={t}>
                  <i>
                    <Tick />
                  </i>
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <Sep />
        </div>
      </section>
    </>
  );
}
