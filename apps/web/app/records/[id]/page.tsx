import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Fragment } from "react";
import { Command } from "@/components/copy";
import { Diff } from "@/components/diff";
import { AnswerForm, KeepFresh } from "@/components/forms";
import { DotStrip } from "@/components/halftone";
import { Down } from "@/components/icons";
import { Output } from "@/components/output";
import { Frame } from "@/components/page-head";
import { Mark, RecordRow, Sep, StatusMark, TextLink } from "@/components/ui";
import { getRecord, listRecords, registry } from "@/lib/data";
import { ago, date, daysLeft, duration, effort, language, origin, plural } from "@/lib/format";
import { foldPassing } from "@/lib/output";
import { passed, sides, tally } from "@/lib/runs";
import { SOURCES } from "@/lib/site";
import type { Answer, Proof, RecordDetail, Run } from "@/lib/types";
import "../../pages.css";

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

/** The verdict before anything else: old code on the left, new code on the right. */
function Strip({ r }: { r: RecordDetail }) {
  const { old, fresh } = sides(r);
  // A side that never ran still gets its place, so the gap is plain to see.
  const times = Math.max(1, old.length, fresh.length);
  const cells = ([["Old code", old], ["New code", fresh]] as const).flatMap(([side, runs]) =>
    Array.from({ length: runs.length || times }, (_, i) => ({ name: `${side}, run ${i + 1}`, run: runs[i], side })),
  );
  return (
    <ol className="strip-runs dots" style={{ "--n": cells.length } as React.CSSProperties} aria-label="The runs that decide this record">
      {cells.map(({ name, run, side }) => (
        <li key={name} className={run ? (passed(run) ? "good" : "bad") : "none"}>
          <p>{name}</p>
          {run ? <Mark tone={passed(run) ? "pass" : "fail"}>{tally(run)}</Mark> : <Mark tone="wait">{r.status === "open" && side === "New code" ? "Waiting for a fix" : "Not run"}</Mark>}
          <p>{run ? duration(run.durationMs) : r.status === "open" && side === "New code" ? "Yours could be first" : "Turned down before this"}</p>
        </li>
      ))}
    </ol>
  );
}

function RunRow({ run, logs }: { run: Run; logs: Record<string, string> }) {
  const log = run.log ? logs[run.log] : undefined;
  const line = (
    <>
      <b>
        {run.side === "new" ? "New code" : "Old code"}, run {run.attempt}
      </b>
      <span className="run-said">
        <Mark tone={passed(run) ? "pass" : "fail"}>{run.timedOut ? "timed out" : `exit ${run.exitCode}`}</Mark>
        {run.tests && <span>{[run.tests.failed && `${run.tests.failed} failed`, run.tests.passed && `${run.tests.passed} passed`, run.tests.skipped && `${run.tests.skipped} skipped`].filter(Boolean).join(", ")}</span>}
      </span>
      <span>{duration(run.durationMs)}</span>
    </>
  );
  return (
    <li>
      {log ? (
        <details>
          <summary>
            {line}
            <Down />
          </summary>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs the keyboard */}
          <pre className="out" tabIndex={0}>
            {log}
          </pre>
        </details>
      ) : (
        <div className="flat-run small">{line}</div>
      )}
    </li>
  );
}

function ProofPanel({ proof, logs }: { proof: Proof; logs: Record<string, string> }) {
  const of = (side: Run["side"]) => proof.runs.filter((r) => r.side === side);
  const [first, old, fresh] = [of("original"), of("old"), of("new")];
  const times = Math.max(old.length, fresh.length);
  return (
    <>
      <p>
        {old.length && fresh.length ? `The same final tests ran on both sides, ${times === 1 ? "once each" : times === 2 ? "twice each" : plural(times, "time")}, from a fresh copy with no network` : "Run from a fresh copy with no network"}
        {proof.runtime && `, on ${proof.runtime}`}
        {proof.ranAt && `, ${date(proof.ranAt)}`}. Open a run to read everything it printed.
      </p>
      <ol className="runs">
        {[...old, ...fresh].map((x) => (
          <RunRow key={`${x.side}${x.attempt}`} run={x} logs={logs} />
        ))}
      </ol>
      {first.length > 0 && <p className="small">The old code also ran with its own old tests (exit {first[0]!.exitCode}), to see which tests existed before.</p>}
      {proof.warnings.length > 0 && (
        <ul className="plain small">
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
              {(a.harness || a.model) && <span> with {[a.harness, a.model].filter(Boolean).join(", ")}</span>}
            </p>
            {a.reason && <p>{a.reason}</p>}
            {a.resultId && a.resultId !== record && <Link href={`/records/${a.resultId}`}>See the solved record</Link>}
            {a.note && <p>{a.note}</p>}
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
        <Fragment key={r.label}>
          <dt>{r.label}</dt>
          <dd className={r.value === "not measured" ? "none" : undefined}>{r.value}</dd>
        </Fragment>
      ))}
    </dl>
  );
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
        <p className="small">
          {origin(r)}.{" "}
          {r.source?.url && <a href={r.source.url}>See the source</a>}
        </p>
      </section>
      {(r.files.length > 0 || r.withheld.length > 0) && (
        <section>
          <h2>Record files</h2>
          <details>
            <summary>{plural(r.files.length + r.withheld.length, "file")} in the folder</summary>
            <ul className="files">
              {r.files.map((f) => (
                <li key={f} title={f}>
                  {f}
                </li>
              ))}
              {r.withheld.map((f) => (
                <li className="held" key={f}>
                  <span>{f}</span>
                  <em>later</em>
                </li>
              ))}
            </ul>
          </details>
          <p className="small">
            {r.inWindow
              ? `The write-up is free now. The runnable task is with buyers first${r.opensAt ? ` and opens to everyone in ${plural(daysLeft(r.opensAt), "day")}` : ""}.`
              : r.status === "verified"
                ? "Open to everyone. "
                : ""}
            {!r.inWindow && r.status === "verified" && (
              <>
                It is written in the <a href={SOURCES.harbor.url}>Harbor</a> task format.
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
  const near = (await listRecords()).filter((x) => x.repoName === r.repoName && x.id !== r.id).slice(0, 3);
  const waiting = r.answers.some((a) => a.status === "queued" || a.status === "verifying");
  const who = r.status === "open" ? (r.askedBy ?? r.contributor) : r.contributor;

  return (
    <>
      <section className="sec page-head left">
        <div className="in">
          <div className="head-strip">
            <DotStrip />
          </div>
          <header className="rec-top">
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
          <div className="page-end" />
          {r.proof && <Strip r={r} />}
          <Sep slim />
        </div>
      </section>

      <Frame>
      <div className="rec">
        <div className="rec-main">
          {r.rejection && (
            <section className="turned">
              <h2>Why it was turned down</h2>
              <p>{r.rejection.message}</p>
              {r.rejection.details.length > 0 && (
                <ul className="plain mono">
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
                <p className="out">
                  The output of the failing run was not recorded.
                </p>
              )}
            </div>
            {r.instruction && (
              <details>
                <summary>The problem, as an agent gets it</summary>
                <pre className="panel out">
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
                <p>
                  Check out the commit, make the command pass, and send the difference. The first change that passes both reruns closes the record and goes on your profile.
                </p>
                <Command label="Get the code">{`git clone ${r.repoUrl} && cd ${r.repoName.split("/").at(-1)}\ngit checkout ${r.commit}`}</Command>
                <p>Then send it from the terminal:</p>
                <Command label="Send your change">{`git diff --binary | cairn answer ${r.id}`}</Command>
                {live && canVerify && <p>Or paste it here.</p>}
                {live && canVerify ? (
                  <AnswerForm key={r.answers.filter((a) => a.finishedAt).length} record={r.id} />
                ) : (
                  <p className="said">
                    {live ? "The registry has no engine attached right now, so it cannot check an answer." : "This page was built from the records folder, with no registry running, so it cannot take an answer."}
                  </p>
                )}
              </section>
            )
          )}

          {r.status === "verified" && (
            <section>
              <h2>Read it from your terminal</h2>
              <p>The same record, without leaving your session. An agent connected over MCP can read it with cairn_get_record.</p>
              <Command label="Read this record">{`cairn find --id ${r.id}`}</Command>
              <TextLink href="/docs#mcp">Connect your agent</TextLink>
            </section>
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
              <ProofPanel proof={r.proof} logs={r.logs} />
              {r.hardened && <p>A hidden test was added, and a model that tried to pass without solving the problem could not.</p>}
            </section>
          )}
        </div>
        <Side r={r} />
      </div>
      {near.length > 0 && (
        <>
          <Sep slim />
          <div className="bar">
            <h2>More from {r.repoName}</h2>
            <TextLink href={`/search?q=${encodeURIComponent(r.repoName)}`}>See them all</TextLink>
          </div>
          <ul className="rows dots">
            {near.map((x) => (
              <RecordRow key={x.id} record={x} />
            ))}
          </ul>
        </>
      )}
      <Sep />
      </Frame>
    </>
  );
}
