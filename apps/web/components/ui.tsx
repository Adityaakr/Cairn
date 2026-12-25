import Link from "next/link";
import { ago, language } from "@/lib/format";
import type { RecordSummary, Status } from "@/lib/types";

export function Mark({ tone, children, chip = false }: { tone: "pass" | "fail" | "wait"; children: React.ReactNode; chip?: boolean }) {
  const path = { pass: "M3 8.6l3.2 3.2L13 5", fail: "M4 4l8 8M12 4l-8 8", wait: "M8 4.2v4.2M8 11.8v.1" }[tone];
  return (
    <span className={`mark ${tone}${chip ? " chip" : ""}`}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={path} />
      </svg>
      {children}
    </span>
  );
}

const WORDS: Record<Status, { tone: "pass" | "fail" | "wait"; word: string }> = {
  verified: { tone: "pass", word: "Verified" },
  rejected: { tone: "fail", word: "Turned down" },
  open: { tone: "wait", word: "Open" },
};

export function StatusMark({ status, chip }: { status: Status; chip?: boolean }) {
  const { tone, word } = WORDS[status];
  return (
    <Mark tone={tone} chip={chip}>
      {word}
    </Mark>
  );
}

export function Logo() {
  return (
    <svg viewBox="0 0 22 22" aria-hidden="true">
      <rect x="2" y="14.5" width="18" height="5.5" rx="2.7" fill="#14171a" />
      <rect x="4.8" y="8.4" width="12.6" height="5.2" rx="2.6" fill="#14171a" />
      <rect x="7.6" y="2.4" width="6.8" height="5.1" rx="2.5" fill="#0b6b41" />
    </svg>
  );
}

export function Churn({ change }: { change: NonNullable<RecordSummary["change"]> }) {
  return (
    <span className="churn">
      <span className="a">+{change.additions}</span> <span className="d">-{change.deletions}</span>
      <span className="sr"> lines</span>
    </span>
  );
}

export function RecordRow({ record: r, matched = [] }: { record: RecordSummary; matched?: string[] }) {
  const who = r.status === "open" ? r.askedBy ?? r.contributor : r.contributor;
  return (
    <li className="row">
      <StatusMark status={r.status} />
      <div className="row-main">
        <h3>
          <Link href={`/records/${r.id}`}>{r.title}</Link>
        </h3>
        {matched.length > 0 && (
          <div className="quote">
            {matched.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        )}
        {r.rejection && <p className="soft">{r.rejection.message}</p>}
        <div className="row-meta">
          <span className="mono">{r.repoName}</span>
          <span className="mono">{r.check}</span>
          <span>{language(r.language)}</span>
          {who && <span>{r.status === "open" ? `asked by ${who.handle}` : who.handle}</span>}
        </div>
      </div>
      <div className="row-side">
        <time dateTime={r.createdAt}>{ago(r.createdAt)}</time>
        {r.change && <Churn change={r.change} />}
      </div>
    </li>
  );
}

export function Empty({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children}
    </div>
  );
}
