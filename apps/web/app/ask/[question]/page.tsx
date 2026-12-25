import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { KeepFresh } from "@/components/forms";
import { Mark } from "@/components/ui";
import { getQuestion } from "@/lib/data";

export const metadata: Metadata = { title: "Checking your question", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function QuestionPage({ params }: { params: Promise<{ question: string }> }) {
  const q = await getQuestion((await params).question);
  if (!q) notFound();
  // Open, solved, or the same as one that was there already: each has a record to go to.
  if (q.recordId) redirect(`/records/${encodeURIComponent(q.recordId)}`);
  const waiting = q.status === "queued" || q.status === "checking";
  return (
    <div className="wrap" style={{ paddingBottom: "var(--band)" }}>
      <div className="head">
        {waiting && <KeepFresh />}
        <h1>{waiting ? "Making sure it fails" : "This one didn’t open"}</h1>
        <p className="lead">
          {waiting
            ? "Cairn is checking out your commit, installing from the lockfile and running the command. Once it fails, your record opens and this page takes you there."
            : (q.reason ?? "The registry did not say why.")}
        </p>
        <p role="status">
          <Mark tone={waiting ? "wait" : "fail"}>{q.status === "queued" ? "In the queue" : waiting ? "Running the command" : q.status === "error" ? "Could not be checked" : "Turned down"}</Mark>
        </p>
        {!waiting && (
          <div className="actions">
            <Link className="btn" href="/ask">
              Ask again
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
