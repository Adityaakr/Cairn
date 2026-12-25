import Image from "next/image";
import Link from "next/link";
import { useId } from "react";
import { ago, language } from "@/lib/format";
import type { RecordSummary, Status } from "@/lib/types";
import { Arrow, Cross } from "./icons";

type Tone = "pass" | "fail" | "wait";

export function Mark({ tone, children, chip = false }: { tone: Tone; children: React.ReactNode; chip?: boolean }) {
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

const WORDS: Record<Status, { tone: Tone; word: string }> = {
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

/** Three stones, lit from yellow to blue. */
export function Logo() {
  const id = useId();
  return (
    <svg viewBox="0 0 21 24" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="21" y1="12" y2="12" gradientUnits="userSpaceOnUse">
          <stop stopColor="#eacc9c" />
          <stop offset="1" stopColor="#8fd7e4" />
        </linearGradient>
      </defs>
      <g fill={`url(#${id})`}>
        <path d="M7.3 4.8C7.3 2.7 8.9 1 11 1s3.6 1.4 3.6 3.3c0 1.8-1.5 2.9-3.7 2.9S7.3 6.4 7.3 4.8Z" />
        <path d="M4.1 12.1c0-2.2 2.6-3.5 6.1-3.5 3.7 0 7 1 7 3.4 0 2.2-2.8 3.2-6.5 3.2s-6.6-1-6.6-3.1Z" />
        <path d="M.6 20.1c0-2.6 3.7-3.6 9.4-3.6 6 0 10.4 1.1 10.4 3.6 0 2.2-4 2.9-10 2.9S.6 22.2.6 20.1Z" />
      </g>
    </svg>
  );
}

export const Pill = ({ children }: { children: React.ReactNode }) => <p className="pill">{children}</p>;

type Look = "ring" | "plain" | "white" | "dim";

/** The one button, in the four looks the design uses. Hover scrambles the label. */
export function Button({ href, look = "plain", wide, children }: { href: string; look?: Look; wide?: boolean; children: string }) {
  const cls = `btn${look === "plain" ? "" : ` ${look}`}${wide ? " wide" : ""}`;
  const inner = (
    <>
      <span>{children}</span>
      {look === "ring" && <Arrow />}
    </>
  );
  return href.startsWith("http") ? (
    <a className={cls} href={href} data-scramble>
      {inner}
    </a>
  ) : (
    <Link className={cls} href={href} data-scramble>
      {inner}
    </Link>
  );
}

export function TextLink({ href, children }: { href: string; children: string }) {
  const inner = (
    <>
      <Cross />
      <span>{children}</span>
    </>
  );
  return href.startsWith("http") ? (
    <a className="go-link" href={href} data-scramble>
      {inner}
    </a>
  ) : (
    <Link className="go-link" href={href} data-scramble>
      {inner}
    </Link>
  );
}

export const Sep = ({ slim }: { slim?: boolean }) => <div className={`sep${slim ? " slim" : ""}`} aria-hidden="true" />;

/** Pill, heading and one sentence, the way every section opens. */
export function Cap({ pill, title, children, id }: { pill: string; title: string; children?: React.ReactNode; id?: string }) {
  return (
    <div className="cap" data-r="big">
      <Pill>{pill}</Pill>
      <h2 id={id}>{title}</h2>
      {children && <p>{children}</p>}
    </div>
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
  const who = r.status === "open" ? (r.askedBy ?? r.contributor) : r.contributor;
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
        {r.rejection && <p>{r.rejection.message}</p>}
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

export function Empty({ title, art, children }: { title: string; art?: "depth" | "coverage"; children: React.ReactNode }) {
  return (
    <div className="empty dots">
      {art && <Image src={`/art/${art}.webp`} alt="" width={1200} height={916} />}
      <h3>{title}</h3>
      {children}
    </div>
  );
}
