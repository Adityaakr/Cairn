import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Frame, PageHead } from "@/components/page-head";
import { Pill, Sep, StatusMark } from "@/components/ui";
import { getProfile } from "@/lib/data";
import { date, plural } from "@/lib/format";
import type { Ref } from "@/lib/types";
import "../../pages.css";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProfile(decodeURIComponent((await params).handle));
  return p ? { title: p.handle, description: `What ${p.handle} has solved, shared and asked on Cairn.` } : { title: "No such profile" };
}

/** One repo on the left, its records on the right, the way a changelog groups its versions. */
function Refs({ title, refs, none }: { title: string; refs: Ref[]; none: string }) {
  const repos = new Map<string, Ref[]>();
  for (const r of refs) repos.set(r.repoName, [...(repos.get(r.repoName) ?? []), r]);
  return (
    <section>
      <div className="bar">
        <h2>
          {title} <small>{refs.length}</small>
        </h2>
        {!refs.length && <p>{none}</p>}
      </div>
      {[...repos].map(([repo, all]) => (
        <div className="log" key={repo}>
          <div className="log-side">
            <div>
              <h3 className="mono">{repo}</h3>
              <p className="small">{plural(all.length, "record")}</p>
            </div>
          </div>
          <ul>
            {all.map((r) => (
              <li className="row" key={r.id}>
                <StatusMark status={r.status} />
                <div className="row-main">
                  <h4>
                    <Link href={`/records/${r.id}`}>{r.title}</Link>
                  </h4>
                </div>
                <div className="row-side">
                  <time dateTime={r.at}>{date(r.at)}</time>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

export default async function ProfilePage({ params }: Props) {
  const p = await getProfile(decodeURIComponent((await params).handle));
  if (!p) notFound();
  const credited = p.contributions.length + p.solves.length;
  const repos = new Set([...p.contributions, ...p.solves].map((r) => r.repoName)).size;
  return (
    <>
      <PageHead
        left
        pill={p.machine ? "MACHINE CONTRIBUTOR" : "PROFILE"}
        title={p.handle}
        lead={
          <>
            <p className="lift">
              {credited ? `${plural(credited, "verified fix", "verified fixes")} in public, across ${plural(repos, "repo")}.` : "No verified fix yet."}
              {p.machine && " Each record links to where its fix came from."}
            </p>
            {p.url && (
              <p>
                <a href={p.url} rel="nofollow ugc">
                  {p.url.replace(/^https?:\/\//, "")}
                </a>
              </p>
            )}
          </>
        }
      />
      <Frame>
        <Refs title="Shared" refs={p.contributions} none="Nothing shared from a session yet." />
        {(!p.machine || p.solves.length > 0) && (
          <>
            <Sep slim />
            <Refs title="Solved for others" refs={p.solves} none={p.attempts.total ? `${plural(p.attempts.total, "answer")} sent, none has passed yet.` : "No open record answered yet."} />
          </>
        )}
        {(!p.machine || p.asks.length > 0) && (
          <>
            <Sep slim />
            <Refs title="Asked" refs={p.asks} none="No questions posted." />
          </>
        )}
        <Sep slim />
        <div className="pane">
          <Pill>GOOD TO KNOW</Pill>
          <p className="fine">Handles are not verified yet, so read a profile as a name on records and not as proof of who someone is. Earnings appear here once a record sells. None has.</p>
        </div>
        <Sep />
      </Frame>
    </>
  );
}
