import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Command } from "@/components/copy";
import { Diff } from "@/components/diff";
import { AnswerForm, KeepFresh } from "@/components/forms";
import { Output } from "@/components/output";
import { foldPassing } from "@/lib/output";
import { Mark, StatusMark } from "@/components/ui";
import { getRecord, registry } from "@/lib/data";
import { ago, date, daysLeft, duration, effort, language, origin, plural } from "@/lib/format";
import { SOURCES } from "@/lib/site";
import type { Answer, Proof, RecordDetail, Run } from "@/lib/types";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await getRecord((await params).id);
  if (!r) return { title: "No such record" };
  const description = `${r.repoName}: ${r.check}`;
  return { title: r.title, description, openGraph: { title: r.title, description, type: "article" } };
}

const SENTENCE = {
  verified: "Fails before the change and passes after it, with no network.",
  rejected: "The check was rerun, and the change did not hold up.",
  open: "Nobody has made this pass yet.",
};

function Runs({ runs, logs }: { runs: Run[]; logs: Record<string, string> }) {
  return (
    <ol>
      {runs.map((r) => {
        const good = r.exitCode === 0 && !r.timedOut;
        const log = r.log ? logs[r.log] : undefined;
        return (
          <li key={r.attempt}>
            <Mark tone={good ? "pass" : "fail"}>{r.timedOut ? "timed out" : `exit ${r.exitCode}`}</Mark>
            <span>{r.tests ? [r.tests.failed && `${r.tests.failed} failed`, `${r.tests.passed} passed`, r.tests.skipped && `${r.tests.skipped} skipped`].filter(Boolean).join(", ") : ""}</span>
            <span className="small num">{duration(r.durationMs)}</span>
            {log && (
              <details style={{ gridColumn: "1 / -1" }}>
                <summary>Output of run {r.attempt}</summary>
                {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs the keyboard */}
                <pre tabIndex={0}>{log}</pre>
              </details>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function ProofPanel({ proof, logs, open }: { proof: Proof; logs: Record<string, string>; open: boolean }) {
  const of = (side: Run["side"]) => proof.runs.filter((r) => r.side === side);
  const [first, old, fresh] = [of("original"), of("old"), of("new")];
  const times = Math.max(old.length, fresh.length);
  return (
    <>
      <div className="panel seam">
        <div className="was">
          <h3>Before the change</h3>
          <Runs runs={old} logs={logs} />
        </div>
        <div className="now" style={fresh.length ? undefined : { background: "var(--sunk)" }}>
          <h3>After the change</h3>
          {fresh.length ? <Runs runs={fresh} logs={logs} /> : <p className="soft">{open ? "Waiting for a change to try." : "Not run. The change was turned down before this step."}</p>}
        </div>
      </div>
      <p className="small">
        {old.length && fresh.length ? `The same final tests ran on both sides, ${times === 1 ? "once each" : times === 2 ? "twice each" : plural(times, "time")}, from a fresh copy with no network` : "Run from a fresh copy with no network"}
        {proof.runtime && `, on ${proof.runtime}`}
        {proof.ranAt && `, ${date(proof.ranAt)}`}.
        {first.length > 0 && ` The old code also ran with its own old tests (exit ${first[0]!.exitCode}), to see which tests existed before.`}
      </p>
      {proof.warnings.length > 0 && (
        <ul className="small">
          {proof.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </>
  );
}

const ANSWER: Record<Answer["status"], { tone: "pass" | "fail" | "wait"; word: string }> = {
  queued: { tone: "wait", word: "In the queue" },
  verifying: { tone: "wait", word: "Running the check" },
  verified: { tone: "pass", word: "Passed" },
  rejected: { tone: "fail", word: "Turned down" },
  superseded: { tone: "wait", word: "Too late" },
  error: { tone: "wait", word: "Could not be checked" },
};

function Answers({ answers, record }: { answers: Answer[]; record: string }) {
  return (
    <ul className="rows">
      {answers.map((a) => (
        <li className="row" key={a.id}>
          <Mark tone={ANSWER[a.status].tone}>{ANSWER[a.status].word}</Mark>
          <div className="row-main">
            <p>
              <Link href={`/u/${encodeURIComponent(a.handle)}`}>{a.handle}</Link>
              {a.model && <span className="soft"> with {a.model}</span>}
            </p>
            {a.reason && <p className="soft">{a.reason}</p>}
            {a.resultId && a.resultId !== record && <Link href={`/records/${a.resultId}`}>See the solved record</Link>}
            {a.note && <p className="soft">{a.note}</p>}
          </div>
          <div className="row-side">{a.submittedAt && <time dateTime={a.submittedAt}>{ago(a.submittedAt)}</time>}</div>
        </li>
      ))}
    </ul>
  );
}

interface Fact {
  label: string;
  value: React.ReactNode;
}

function Facts({ rows }: { rows: Fact[] }) {
  return (
    <dl className="pairs">
      {rows.map((r) => (
        <div key={r.label} style={{ display: "contents" }}>
          <dt>{r.label}</dt>
          <dd className={r.value === "not measured" ? "none" : undefined}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The runs in two lines, for a reader who has not reached the proof yet. */
function Verdict({ proof }: { proof: Proof }) {
  const line = (side: Run["side"], label: string) => {
    const runs = proof.runs.filter((r) => r.side === side);
    return { label, value: runs.length ? <span style={{ display: "inline-flex", gap: "0.8rem" }}>{runs.map((r) => <Mark key={r.attempt} tone={r.exitCode === 0 && !r.timedOut ? "pass" : "fail"}>{r.timedOut ? "timed out" : `exit ${r.exitCode}`}</Mark>)}</span> : "not run" };
  };
  return <Facts rows={[line("old", "Before"), line("new", "After")]} />;
}

function Side({ r }: { r: RecordDetail }) {
  const commit = /^https:\/\/github\.com\//.test(r.repoUrl) ? `${r.repoUrl.replace(/\.git$/, "")}/commit/${r.commit}` : null;
  const short = r.commit.slice(0, 10);
  const env = ([
    { label: "Commit", value: commit ? <a className="mono" href={commit}>{short}</a> : <span className="mono">{short}</span> },
    { label: "Language", value: language(r.language) },
    r.runtime && { label: "Runtime", value: r.runtime },
    r.packageManager && { label: "Installs with", value: r.packageManager },
    r.lockfile && { label: "Lockfile", value: <span className="mono">{r.lockfile}</span> },
    r.workdir && r.workdir !== "." && { label: "Folder", value: <span className="mono">{r.workdir}</span> },
    r.licence && { label: "Licence", value: r.licence === "NOASSERTION" ? "not stated" : r.licence },
  ] as (Fact | null | false | "")[]).filter((x): x is Fact => Boolean(x));
  return (
    <aside className="rec-side" aria-label="About this record">
      {r.proof && (
        <section>
          <h2>
            <a href="#proof">The proof</a>
          </h2>
          <Verdict proof={r.proof} />
        </section>
      )}
      {r.status !== "open" && (
        <section>
          <h2>What it took</h2>
          {r.difficulty ? <Facts rows={effort(r.difficulty)} /> : <p className="small">Not measured. Only a fix caught live in a session shows what it cost.</p>}
        </section>
      )}
      <section>
        <h2>Environment</h2>
        <Facts rows={env} />
      </section>
      <section>
        <h2>Where it came from</h2>
        <p className="soft">
          {origin(r)}.{" "}
          {r.source?.url && <a href={r.source.url}>See the source</a>}
        </p>
      </section>
      {(r.files.length > 0 || r.withheld.length > 0) && (
        <section>
          <h2>Record files</h2>
          <ul className="files">
            {r.files.map((f) => (
              <li key={f}>{f}</li>
            ))}
            {r.withheld.map((f) => (
              <li className="held" key={f}>
                <span>{f}</span>
                <em>later</em>
              </li>
            ))}
          </ul>
          <p className="small">
            {r.inWindow
              ? `The write-up is free now. The runnable task is with buyers first${r.opensAt ? ` and opens to everyone in ${plural(daysLeft(r.opensAt), "day")}` : ""}.`
              : r.status === "verified"
                ? "Open to everyone. "
                : ""}
            {!r.inWindow && r.status === "verified" && (
              <>
                It is a <a href={SOURCES.harbor.url}>Harbor task</a>, so any harness that reads the format can run it.
              </>
            )}
          </p>
        </section>
      )}
    </aside>
  );
}

export default async function RecordPage({ params }: Props) {
  const { id } = await params;
  const r = await getRecord(id);
  if (!r) notFound();
  // A solved question gets a new id. Links to the old one still work.
  if (r.id !== id) permanentRedirect(`/records/${r.id}`);
  const { live, canVerify } = await registry();
  const waiting = r.answers.some((a) => a.status === "queued" || a.status === "verifying");
  const who = r.status === "open" ? (r.askedBy ?? r.contributor) : r.contributor;

  return (
    <div className="wrap">
      <header className="rec-head">
        <p className="crumbs">
          <a href={r.repoUrl.startsWith("https://") ? r.repoUrl : undefined}>{r.repoName}</a>
          <span aria-hidden="true">/</span>
          <span>{r.id}</span>
        </p>
        <h1>{r.title}</h1>
        <div className="rec-line">
          <StatusMark status={r.status} chip />
          <span>{SENTENCE[r.status]}</span>
        </div>
        <p className="small">
          {who && (
            <>
              {r.status === "open" ? "Asked by " : who.kind === "machine" ? "Filed by the machine contributor " : r.askedBy ? "Solved by " : "Shared by "}
              <Link href={`/u/${encodeURIComponent(who.handle)}`}>{who.handle}</Link>,{" "}
            </>
          )}
          {date(r.createdAt)}
          {r.askedBy && r.status !== "open" && (
            <>
              . Asked by <Link href={`/u/${encodeURIComponent(r.askedBy.handle)}`}>{r.askedBy.handle}</Link>
            </>
          )}
        </p>
      </header>

      <div className="rec">
        <div className="rec-main">
          {r.rejection && (
            <section className="turned">
              <h2>Why it was turned down</h2>
              <p>{r.rejection.message}</p>
              {r.rejection.details.length > 0 && (
                <ul>
                  {r.rejection.details.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section>
            <h2>The error</h2>
            <div className="panel">
              <div className="panel-cmd">
                <span aria-hidden="true">$</span>
                {r.check}
              </div>
              {r.failure ? (
                // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs the keyboard
                <div className="out" tabIndex={0} role="region" aria-label="Failing output">
                  <div>
                    <Output text={foldPassing(r.failure)} />
                  </div>
                </div>
              ) : (
                <p className="small" style={{ padding: "1rem 1.15rem" }}>
                  The output of the failing run was not recorded.
                </p>
              )}
            </div>
            {r.instruction && (
              <details>
                <summary>The problem, as an agent gets it</summary>
                <pre className="panel out" style={{ marginTop: "0.75rem" }}>
                  {r.instruction}
                </pre>
              </details>
            )}
          </section>

          {r.patch ? (
            <section>
              <h2>{r.status === "rejected" ? "The change that was turned down" : "The change"}</h2>
              <Diff patch={r.patch} />
              {r.status === "verified" && <p className="small">Read it and adapt it. Cairn shows a change, never a script to run.</p>}
            </section>
          ) : (
            r.status === "open" && (
              <section>
                <h2>Make it pass</h2>
                <p className="soft">
                  Check out the commit, make the command pass, and send the difference. The first change that passes both reruns closes the record and goes on your profile.
                </p>
                <Command label="Get the code">{`git clone ${r.repoUrl} && cd ${r.repoName.split("/").at(-1)}\ngit checkout ${r.commit}`}</Command>
                {live && canVerify ? (
                  <AnswerForm key={r.answers.filter((a) => a.finishedAt).length} record={r.id} />
                ) : (
                  <p className="said" style={{ background: "var(--sunk)" }}>
                    {live ? "The registry has no engine attached right now, so it cannot check an answer." : "This page was built from the records folder, with no registry running, so it cannot take an answer."}
                  </p>
                )}
              </section>
            )
          )}

          {r.answers.length > 0 && (
            <section>
              <h2>Answers so far</h2>
              {waiting && <KeepFresh />}
              <Answers answers={r.answers} record={r.id} />
            </section>
          )}

          {r.proof && (
            <section id="proof">
              <h2>The proof</h2>
              <ProofPanel proof={r.proof} logs={r.logs} open={r.status === "open"} />
              {r.hardened && <p className="soft">A hidden test was added, and a model that tried to pass without solving the problem could not.</p>}
            </section>
          )}
        </div>
        <Side r={r} />
      </div>
    </div>
  );
}
