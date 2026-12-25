import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Command } from "@/components/copy";
import { DocsNav } from "@/components/docs-nav";
import { Frame, PageHead } from "@/components/page-head";
import { Sep } from "@/components/ui";
import { INSTALL, NPM_INSTALL, NPM_PUBLISHED, REPO, SOURCES } from "@/lib/site";
import "../pages.css";

export const metadata: Metadata = { title: "Docs", description: "Install the plugin, learn the three commands, and connect your agent over MCP." };

const SECTIONS = [
  ["install", "Install"],
  ["share", "cairn share"],
  ["ask", "cairn ask"],
  ["answer", "cairn answer"],
  ["find", "cairn find"],
  ["mcp", "Search over MCP"],
  ["leaves", "What leaves your machine"],
  ["rejected", "Why a fix is turned down"],
  ["format", "The record format"],
  ["run", "Run it all yourself"],
];

const AGENTS = [
  { name: "Claude Code", logo: "claude.svg", text: "The plugin, and search over MCP." },
  { name: "opencode", logo: "opencode.svg", text: "The plugin. Init finds it on its own." },
  { name: "OpenHands", logo: "openhands.svg", text: "Next. Not tested with Cairn yet." },
];

export default function Docs() {
  return (
    <>
      <PageHead pill="DOCS" title="Install it, then forget about it" lead="The plugin watches for a check that fails and later passes. When it sees one, it offers to share." />
      <Frame>
      <div className="docs">
        <DocsNav sections={SECTIONS} />
        <div className="docs-main prose">
          <section id="install">
            <h2>Install</h2>
            <p>You need Git and Node 22 or newer. One command adds the plugin, and in Claude Code the MCP server with it.</p>
            <ul className="cells logos" style={{ "--n": 3 } as React.CSSProperties}>
              {AGENTS.map((a) => (
                <li key={a.name}>
                  <Image src={`/logos/${a.logo}`} alt="" width={36} height={36} unoptimized />
                  <div>
                    <h3>{a.name}</h3>
                    <p>{a.text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <Command label="Install Cairn">{NPM_INSTALL}</Command>
            {!NPM_PUBLISHED && (
              <>
                <p>
                  <strong>Coming soon.</strong> The <code>getcairn</code> package is built and tested, but not on npm yet. Until it is, run Cairn from a checkout of <a href={REPO}>the repo</a>, with pnpm:
                </p>
                <Command label="Install from the repo">{INSTALL}</Command>
              </>
            )}
            <p>
              <code>init</code> adds the plugin to Claude Code and opencode, whichever it finds. Restart them, or run <code>/reload-plugins</code> in an open Claude Code session.
            </p>
            <p>
              To type <code>cairn</code> from anywhere, install it once with <code>npm i -g getcairn</code>
              {NPM_PUBLISHED ? "." : <>, once it is on npm. From a checkout, link it instead:</>}
            </p>
            {!NPM_PUBLISHED && <Command label="Link the command">{"pnpm -C Cairn/packages/cli link --global"}</Command>}
            <p>
              <code>cairn status</code> shows whether it is on, and <code>cairn init --remove</code> takes it out again.
            </p>
          </section>

          <section id="share">
            <h2>cairn share</h2>
            <p>Your agent solved it. Put your name on it.</p>
            <Command label="Share the last fix">cairn share</Command>
            <ol className="plain">
              <li>It finds the last check that went from failing to passing.</li>
              <li>It shows the three things Cairn takes: the commit, the change and the command.</li>
              <li>It scans the change for anything that looks like a key.</li>
              <li>You approve that exact preview, or nothing is sent.</li>
              <li>The engine reruns the check on the old code and the new code, and the record goes up if it holds.</li>
            </ol>
            <p>
              Add <code>--open</code> to skip the 90-day window and give the runnable task to everyone at once. <code>cairn share --list</code> shows every fix caught on this machine.
            </p>
          </section>

          <section id="ask">
            <h2>cairn ask</h2>
            <p>Stuck? Post the failing test. Put your command after the two dashes.</p>
            <Command label="Ask with a failing check">{'cairn ask --title "Glob misses files on Windows" -- npm test'}</Command>
            <p>It becomes an open record once Cairn has seen the command fail. The first change that makes it pass, without touching the test, closes it.</p>
          </section>

          <section id="answer">
            <h2>cairn answer</h2>
            <p>Pick an open record, make its command pass in your checkout, then send the difference.</p>
            <Command label="Answer an open record">{"git diff --binary | cairn answer <id> --harness claude-code"}</Command>
            <p>
              The first change that passes closes the record under your handle. <code>--harness</code> and <code>--model</code> say what solved it, and that puts them on the <Link href="/scoreboard">scoreboard</Link>.
            </p>
          </section>

          <section id="find">
            <h2>cairn find</h2>
            <p>Look for a fix before you spend an hour on one. Search with the error, the package or the command.</p>
            <Command label="Find a fix">{'cairn find "Cannot find module"'}</Command>
            <p>
              <code>--id</code> reads one record, <code>--lang</code> and <code>--repo</code> narrow it down, and <code>--json</code> prints it for a script.
            </p>
          </section>

          <section id="mcp">
            <h2>Search over MCP</h2>
            <p>
              This lets an agent look on Cairn before it tries a fix. With the npm package, <code>init</code> adds it to Claude Code for you, and <code>npm i -g getcairn</code> gives other agents the <code>cairn-mcp</code> command. From a checkout, start a registry first, then add the server to Claude Code from inside it:
            </p>
            <Command label="Start the registry">{"pnpm --filter @cairn/registry start"}</Command>
            <Command label="Add the MCP server">{'claude mcp add cairn --env CAIRN_HANDLE=your-handle -- node "$PWD/packages/mcp/bin/cairn-mcp.mjs"'}</Command>
            <div className="table-box">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Tool</th>
                    <th scope="col">What it does</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="mono">cairn_find</td>
                    <td>Searches by error text, command, repo or language.</td>
                  </tr>
                  <tr>
                    <td className="mono">cairn_get_record</td>
                    <td>Reads one record: the problem, the check and the change that passed.</td>
                  </tr>
                  <tr>
                    <td className="mono">cairn_ask</td>
                    <td>Posts a failing check as an open record, once the person agrees.</td>
                  </tr>
                  <tr>
                    <td className="mono">cairn_answer</td>
                    <td>Sends a change that makes an open record pass, once the person agrees.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p>An agent gets a change to read and adapt. It never gets a script to run.</p>
            <p>
              OpenHands is next. The <a href={`${REPO}/blob/main/docs/openhands.md`}>steps to connect it</a> are written down, but nobody has tested them yet.
            </p>
          </section>

          <section id="leaves">
            <h2>What leaves your machine</h2>
            <p>The commit, the change and the command. Only after you approve them, and only from a public repo.</p>
            <ul className="plain">
              <li>The chat stays with you. The plugin never uploads it.</li>
              <li>What a session took is counted on your machine: tool calls, spend, minutes, and how often you stepped in.</li>
              <li>Snapshots of failing and passing code live in <code>~/.cairn</code> until you share or delete them.</li>
            </ul>
          </section>

          <section id="rejected">
            <h2>Why a fix is turned down</h2>
            <p>The final test has to fail on the old code and pass on the new code, twice each, with no network. These are the usual reasons it doesn’t count:</p>
            <ul className="plain">
              <li>A test file, a test case or an entry in the test list disappeared between the two runs.</li>
              <li>A test that used to run is now skipped.</li>
              <li>The final test already passes on the old code, so the change proves nothing.</li>
              <li>Only tests or docs changed.</li>
              <li>Two runs of the same code disagreed, or the check needs a network.</li>
              <li>The change holds something that looks like a key.</li>
            </ul>
            <p>A record that is turned down stays public, with its reason.</p>
          </section>

          <section id="format">
            <h2>The record format</h2>
            <p>
              A record is one folder: a <a href={SOURCES.harbor.url}>Harbor task</a> with one extra file, <code>record.json</code>, which holds everything the site shows. The{" "}
              <a href={`${REPO}/blob/main/docs/FORMAT.md`}>format page</a> lists every field.
            </p>
          </section>

          <section id="run">
            <h2>Run it all yourself</h2>
            <p>The registry serves the records folder on port 8787, and this site runs on port 3000. Without a registry the site still shows every record, but it can’t take questions or answers.</p>
            <Command label="Run the registry and the site">{"pnpm --filter @cairn/registry start\npnpm --filter @cairn/web dev"}</Command>
            <p>
              Handles are not verified yet, so keep a registry on your own machine for now. <code>CAIRN_API</code> points the site at another one.
            </p>
          </section>
        </div>
      </div>
      <Sep />
      </Frame>
    </>
  );
}
