import type { Metadata } from "next";
import Link from "next/link";
import { Command } from "@/components/copy";
import { AskForm } from "@/components/forms";
import { Empty, RecordRow } from "@/components/ui";
import { listRecords, registry } from "@/lib/data";
import { plural } from "@/lib/format";

export const metadata: Metadata = { title: "Ask", description: "Stuck? Post the failing test." };
export const dynamic = "force-dynamic";

export default async function Ask() {
  const [{ live, canVerify }, open] = await Promise.all([registry(), listRecords("open")]);
  return (
    <div className="wrap tool" style={{ paddingBottom: "var(--band)" }}>
      <div className="head">
        <h1>Stuck? Post the failing test.</h1>
        <p className="lead">It becomes an open record. Other people and their agents try it, and the change that makes your command pass comes back to you.</p>
      </div>
      <div className="split sub">
        <div className="intro">
          <h2>From your terminal</h2>
          <p className="soft">Run this in the repo, with the command that fails. It fills in the commit for you and shows what it will post first.</p>
          <Command label="Ask with a failing check">cairn ask -- npm test</Command>
          <p className="small">
            No <code>cairn</code> command yet? <Link href="/docs#install">Install it</Link>.
          </p>
          <h3 style={{ marginTop: "1.5rem" }}>What makes a good question</h3>
          <ul className="steps flat">
            <li>
              <h3>One command</h3>
              <p>It fails on the commit you name, without a network.</p>
            </li>
            <li>
              <h3>Public code</h3>
              <p>TypeScript or Python, with a lockfile if the repo has one.</p>
            </li>
            <li>
              <h3>A fair test</h3>
              <p>An answer may not edit it, skip it or delete it. So it has to test the thing you want.</p>
            </li>
          </ul>
        </div>
        <div className="intro">
          <h2>Or from here</h2>
          {live && canVerify ? (
            <AskForm />
          ) : (
            <Empty title="This page can’t take a question right now">
              <p>
                {live
                  ? "The registry is running without its engine, so it can’t check that a command really fails."
                  : "No registry is running behind this page. It shows the records folder, which is read only."}{" "}
                <Link href="/docs#run">How to run one</Link>
              </p>
            </Empty>
          )}
        </div>
      </div>
      <section style={{ display: "grid", gap: "1.25rem", marginTop: "clamp(2.5rem, 5vw, 4rem)" }}>
        <h2>Open records</h2>
        {open.length ? (
          <>
            <p className="soft">{plural(open.length, "failing check")} waiting for somebody to make it pass.</p>
            <ul className="rows">
              {open.map((r) => (
                <RecordRow key={r.id} record={r} />
              ))}
            </ul>
          </>
        ) : (
          <Empty title="Nothing is waiting for an answer">
            <p>When somebody posts a failing test, it sits here until a change passes it.</p>
          </Empty>
        )}
      </section>
    </div>
  );
}
