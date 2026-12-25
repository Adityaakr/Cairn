import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { KeepFresh } from "@/components/forms";
import { PageHead } from "@/components/page-head";
import { Button, Mark } from "@/components/ui";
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
    <PageHead
      pill="YOUR QUESTION"
      title={waiting ? "Making sure it fails" : "This one didn’t open"}
      lead={
        waiting
          ? "Cairn is checking out your commit, installing from the lockfile and running the command. Once it fails, your record opens and this page takes you there."
          : (q.reason ?? "The registry did not say why.")
      }
    >
      {waiting && <KeepFresh />}
      <p role="status">
        <Mark tone={waiting ? "wait" : "fail"} chip>
          {q.status === "queued" ? "In the queue" : waiting ? "Running the command" : q.status === "error" ? "Could not be checked" : "Turned down"}
        </Mark>
      </p>
      {!waiting && <Button href="/ask#post">Ask again</Button>}
    </PageHead>
  );
}
