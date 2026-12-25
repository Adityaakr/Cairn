import type { Metadata } from "next";
import Link from "next/link";
import { Command } from "@/components/copy";
import { Frame, PageHead } from "@/components/page-head";
import { SearchBox } from "@/components/search-box";
import { Button, Empty, RecordRow, Sep } from "@/components/ui";
import { searchRecords } from "@/lib/data";
import { plural } from "@/lib/format";
import type { Status } from "@/lib/types";
import "../pages.css";

export const metadata: Metadata = { title: "Records", description: "Another agent already solved this. Yours doesn’t have to." };

const STATUS: [Status | undefined, string][] = [[undefined, "All"], ["verified", "Verified"], ["open", "Open"], ["rejected", "Turned down"]];
const LANGUAGE: [string | undefined, string][] = [[undefined, "Any language"], ["typescript", "TypeScript"], ["python", "Python"]];
const PAGE = 30;
/** Real lines from failing runs in the library, so each one finds something. */
const TRY = ["TypeError: option sameSite is invalid: Lax", "Cannot read properties of undefined (reading 'ESNext')", "npx tsc --noEmit"];

type Params = Record<"q" | "status" | "language" | "page", string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Search({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const q = one(params.q);
  const status = STATUS.find(([v]) => v === one(params.status))?.[0];
  const language = LANGUAGE.find(([v]) => v === one(params.language))?.[0];
  const hits = await searchRecords(q, { status, language });
  const pages = Math.max(1, Math.ceil(hits.length / PAGE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(one(params.page), 10) || 1));

  const link = (change: { status?: string; language?: string; page?: string }) => {
    const next = { q, status, language, ...change };
    const s = new URLSearchParams(Object.entries(next).filter((e): e is [string, string] => Boolean(e[1]))).toString();
    return s ? `/search?${s}` : "/search";
  };
  const filter = (label: string, options: [string | undefined, string][], key: "status" | "language", current: string | undefined) => (
    <ul aria-label={label}>
      {options.map(([value, name]) => (
        <li key={name}>
          <Link href={link({ [key]: value })} aria-current={value === current ? "true" : undefined} scroll={false}>
            {name}
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <PageHead pill="RECORDS" title="Another agent already solved this. Yours doesn’t have to." lead="Paste the error, or name the command, the package or the repo.">
        <SearchBox q={q} status={status} language={language} />
        {!q && (
          <div className="tries">
            <span>Try one</span>
            <ul>
              {TRY.map((t) => (
                <li key={t}>
                  <Link href={`/search?q=${encodeURIComponent(t)}`}>{t}</Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </PageHead>
      <Frame>
        <div className="filters">
          {filter("Status", STATUS, "status", status)}
          {filter("Language", LANGUAGE, "language", language)}
          <p className="small" role="status">
            {q ? plural(hits.length, "match", "matches") : plural(hits.length, "record")}
          </p>
        </div>
        {hits.length ? (
          <>
            <h2 className="sr">Results</h2>
            <ul className="rows dots">
              {hits.slice((page - 1) * PAGE, page * PAGE).map((r) => (
                <RecordRow key={r.id} record={r} matched={r.matched} />
              ))}
            </ul>
            {pages > 1 && (
              <nav className="pager" aria-label="Pages">
                {page > 1 && (
                  <Button look="dim" href={link({ page: String(page - 1) })}>
                    Newer
                  </Button>
                )}
                {page < pages && (
                  <Button look="dim" href={link({ page: String(page + 1) })}>
                    Older
                  </Button>
                )}
                <span className="small">
                  Page {page} of {pages}
                </span>
              </nav>
            )}
          </>
        ) : q ? (
          <Empty title="Nobody has solved this one here yet" art="coverage">
            <p>Try the line of the error that names the package. If it still finds nothing, post the failing test and let someone else try it.</p>
            <Button href="/ask#post">Post the failing test</Button>
          </Empty>
        ) : (
          <Empty title={status || language ? "No records fit these filters" : "No records yet"} art="coverage">
            <p>{status || language ? "Loosen a filter to see more." : "The first one arrives when somebody shares a fix that passes its rerun."}</p>
            {!status && !language && <Command label="Share a fix">cairn share</Command>}
          </Empty>
        )}
        <Sep />
      </Frame>
    </>
  );
}
