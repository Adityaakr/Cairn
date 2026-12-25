import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusMark } from "@/components/ui";
import { getProfile } from "@/lib/data";
import { date, plural } from "@/lib/format";
import type { Ref } from "@/lib/types";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProfile(decodeURIComponent((await params).handle));
  return p ? { title: p.handle, description: `What ${p.handle} has solved, shared and asked on Cairn.` } : { title: "No such profile" };
}

function Refs({ title, refs, none }: { title: string; refs: Ref[]; none: string }) {
  return (
    <section style={{ display: "grid", gap: "1rem" }}>
      <h2>
        {title} <span style={{ color: "var(--ink-3)" }}>{refs.length}</span>
      </h2>
      {refs.length ? (
        <ul className="rows">
          {refs.map((r) => (
            <li className="row" key={r.id}>
              <StatusMark status={r.status} />
              <div className="row-main">
                <h3>
                  <Link href={`/records/${r.id}`}>{r.title}</Link>
                </h3>
                <div className="row-meta">
                  <span className="mono">{r.repoName}</span>
                </div>
              </div>
              <div className="row-side">
                <time dateTime={r.at}>{date(r.at)}</time>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="soft">{none}</p>
      )}
    </section>
  );
}

export default async function ProfilePage({ params }: Props) {
  const p = await getProfile(decodeURIComponent((await params).handle));
  if (!p) notFound();
  const credited = p.contributions.length + p.solves.length;
  return (
    <div className="wrap tool" style={{ paddingBottom: "var(--band)" }}>
      <div className="head">
        <h1 style={{ overflowWrap: "anywhere", maxWidth: "none" }}>{p.handle}</h1>
        <p className="lead">
          {credited ? `${plural(credited, "verified fix", "verified fixes")} in public.` : "No verified fix yet."}
          {p.machine && " A machine contributor: it files breaking package changes, so nobody has to find them twice."}
        </p>
        {p.url && (
          <p>
            <a href={p.url} rel="nofollow ugc">
              {p.url.replace(/^https?:\/\//, "")}
            </a>
          </p>
        )}
      </div>
      <div style={{ display: "grid", gap: "clamp(2.5rem, 5vw, 4rem)" }}>
        <Refs title="Shared" refs={p.contributions} none="Nothing shared from a session yet." />
        {!p.machine && (
          <>
            <Refs title="Solved for others" refs={p.solves} none={p.attempts.total ? `${plural(p.attempts.total, "answer")} sent, none has passed yet.` : "No open record answered yet."} />
            <Refs title="Asked" refs={p.asks} none="No questions posted." />
          </>
        )}
        <p className="small" style={{ maxWidth: "44rem" }}>
          Handles are not verified yet, so read a profile as a name on records and not as proof of who someone is. Earnings appear here once a record sells. None has.
        </p>
      </div>
    </div>
  );
}
