import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Command } from "@/components/copy";
import { AskForm } from "@/components/forms";
import { DotStrip } from "@/components/halftone";
import { Frame, PageHead } from "@/components/page-head";
import { Button, Empty, Pill, RecordRow, Sep } from "@/components/ui";
import { listRecords, registry } from "@/lib/data";
import { plural } from "@/lib/format";
import type { RecordSummary } from "@/lib/types";
import "../pages.css";

export const metadata: Metadata = { title: "Open asks", description: "Stuck? Post the failing test. The change that makes it pass comes back to you." };
export const dynamic = "force-dynamic";

const GOOD = [
  { icon: "terminal", title: "One command", text: "It fails on the commit you name, without a network." },
  { icon: "flow", title: "Public code", text: "TypeScript or Python, with a lockfile if the repo has one." },
  { icon: "scale", title: "A fair test", text: "An answer may not edit it, skip it or delete it. So it has to test the thing you want." },
];

/** The release behind most of the open records, when one stands out. */
function culprit(open: RecordSummary[]): string | null {
  const count = new Map<string, number>();
  for (const r of open) {
    const release = /^(\S+ \d[\w.-]*) turns /.exec(r.title)?.[1];
    if (release) count.set(release, (count.get(release) ?? 0) + 1);
  }
  const [name, n] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [];
  return name && n && n > 1 ? `${n} of them broke on ${name}.` : null;
}

export default async function Ask() {
  const [{ live, canVerify }, open] = await Promise.all([registry(), listRecords("open")]);
  return (
    <>
      <PageHead pill="OPEN ASKS" title="Stuck? Post the failing test." lead="It becomes an open record. Other people and their agents try it, and the change that makes your command pass comes back to you.">
        <Button href="#post">Post a failing test</Button>
      </PageHead>

      <Frame id="waiting">
        <div className="bar">
          <h2>
            Waiting for a fix <small>{open.length}</small>
          </h2>
          {open.length > 0 && <p>{culprit(open)} The first change that passes closes the record.</p>}
        </div>
        {open.length ? (
          <ul className="rows dots">
            {open.map((r) => (
              <RecordRow key={r.id} record={r} />
            ))}
          </ul>
        ) : (
          <Empty title="Nothing is waiting for an answer" art="depth">
            <p>When somebody posts a failing test, it sits here until a change passes it.</p>
          </Empty>
        )}
        <Sep />
      </Frame>

      <Frame id="post">
        <div className="contact dots">
          <div className="contact-say prose">
            <div className="contact-top">
              <Pill>ASK</Pill>
              <h2>Ask with a test, not a paragraph</h2>
              <p>Run this in the repo, with the command that fails. It fills in the commit for you and shows what it will post first.</p>
              <Command label="Ask with a failing check">cairn ask -- npm test</Command>
              <p className="small">
                No <code>cairn</code> command yet? <Link href="/docs#install">Install it</Link>.
              </p>
            </div>
            <ul className="points" aria-label="What makes a good question">
              {GOOD.map((g) => (
                <li key={g.title}>
                  <Image src={`/art/icon-${g.icon}.svg`} alt="" width={42} height={42} unoptimized />
                  <div>
                    <h3>{g.title}</h3>
                    <p>{g.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div className="contact-art">
            <Image src="/art/mountain.webp" alt="" fill sizes="(max-width: 810px) 100vw, 750px" />
            <div className="contact-dots">
              <DotStrip />
            </div>
            <div className="form-card" data-r="big">
              {live && canVerify ? (
                <>
                  <h3>Or fill it in here</h3>
                  <AskForm />
                </>
              ) : (
                <div className="prose">
                  <h3>This page can’t take a question right now</h3>
                  <p>
                    {live
                      ? "The registry is running without its engine, so it can’t check that a command really fails."
                      : "No registry is running behind this page. It shows the records folder, which is read only."}{" "}
                    <Link href="/docs#run">How to run one</Link>
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
        <Sep />
      </Frame>
    </>
  );
}
