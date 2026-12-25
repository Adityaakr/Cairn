import { type DiffFile, type DiffLine, parseDiff, splitRows } from "@/lib/diff";
import { highlightFile, type Token, withMarks } from "@/lib/highlight";
import { plural } from "@/lib/format";
import { DiffSwitch } from "./diff-switch";

const SIGN = { add: "+", del: "-", context: "" };
const MANY_LINES = 400;

function Code({ tokens, line }: { tokens: Token[]; line: DiffLine }) {
  if (!line.text) return "\n";
  return withMarks(tokens, line.marks).map((t, i) => {
    const inner = t.kind ? <span className={`k-${t.kind}`}>{t.text}</span> : t.text;
    // biome-ignore lint/suspicious/noArrayIndexKey: tokens never reorder
    return t.mark ? <mark key={i}>{inner}</mark> : <span key={i} className={t.kind ? `k-${t.kind}` : undefined}>{t.text}</span>;
  });
}

const cls = (l: DiffLine) => (l.type === "context" ? "" : l.type);

function Unified({ file, tokens }: { file: DiffFile; tokens: Token[][][] }) {
  return (
    <table role="presentation" className="dt">
      {file.hunks.map((h, hi) => (
        <tbody key={`${h.oldStart}-${h.newStart}`}>
          <tr className="hh">
            <td colSpan={4}>
              Line {h.newStart || h.oldStart}
              {h.heading && `  ${h.heading}`}
            </td>
          </tr>
          {h.lines.map((l, li) => (
            <tr key={`${l.oldNo}-${l.newNo}`}>
              <td className={`no ${cls(l)}`} data-n={l.oldNo ?? ""} />
              <td className={`no ${cls(l)}`} data-n={l.newNo ?? ""} />
              <td className={`sg ${cls(l)}`} data-s={SIGN[l.type]} />
              <td className={`tx ${cls(l)}`}>
                {l.type !== "context" && <span className="sr">{l.type === "add" ? "added: " : "removed: "}</span>}
                <Code tokens={tokens[hi]?.[li] ?? []} line={l} />
              </td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}

function Split({ file, tokens }: { file: DiffFile; tokens: Token[][][] }) {
  return (
    <table role="presentation" className="dt two">
      <colgroup>
        <col style={{ width: "3.1rem" }} />
        <col style={{ width: "1.3rem" }} />
        <col />
        <col style={{ width: "3.1rem" }} />
        <col style={{ width: "1.3rem" }} />
        <col />
      </colgroup>
      {file.hunks.map((h, hi) => {
        const at = new Map(h.lines.map((l, i) => [l, tokens[hi]?.[i] ?? []]));
        const half = (l: DiffLine | null, no: "oldNo" | "newNo") =>
          l ? (
            <>
              <td className={`no ${cls(l)}`} data-n={l[no] ?? ""} />
              <td className={`sg ${cls(l)}`} data-s={SIGN[l.type]} />
              <td className={`tx ${cls(l)}`}>
                <Code tokens={at.get(l) ?? []} line={l} />
              </td>
            </>
          ) : (
            <>
              <td className="gap" />
              <td className="gap" />
              <td className="gap" />
            </>
          );
        return (
          <tbody key={`${h.oldStart}-${h.newStart}`}>
            <tr className="hh">
              <td colSpan={6}>
                Line {h.newStart || h.oldStart}
                {h.heading && `  ${h.heading}`}
              </td>
            </tr>
            {splitRows(h.lines).map((row) => (
              <tr key={`${row.left?.oldNo}-${row.right?.newNo}`}>
                {half(row.left, "oldNo")}
                {half(row.right, "newNo")}
              </tr>
            ))}
          </tbody>
        );
      })}
    </table>
  );
}

const anchor = (path: string) => `file-${path.replace(/[^A-Za-z0-9]+/g, "-")}`;

/** Keeps the lines within `near` of one that changed. */
function trim(file: DiffFile, near: number): DiffFile {
  const hunks = file.hunks.map((h) => ({ ...h, lines: h.lines.filter((_, i) => h.lines.slice(Math.max(0, i - near), i + near + 1).some((l) => l.type !== "context")) }));
  return { ...file, hunks };
}

/** The first file of a change, for places that only preview it. */
export async function DiffPreview({ patch, near = Number.POSITIVE_INFINITY }: { patch: string; near?: number }) {
  const files = parseDiff(patch)
    .slice(0, 1)
    .map((f) => trim(f, near));
  const tokens = await Promise.all(files.map(highlightFile));
  return files.map((f, i) => (
    <section className="dfile" key={f.path}>
      <div className="panel-cmd">{f.path}</div>
      <div className="dscroll">
        <Unified file={f} tokens={tokens[i]!} />
      </div>
    </section>
  ));
}

/** The change, as unified and side-by-side views of the same lines. */
export async function Diff({ patch }: { patch: string }) {
  const files = parseDiff(patch);
  if (!files.length) return <pre className="panel out">{patch}</pre>;
  const tokens = await Promise.all(files.map(highlightFile));
  const adds = files.reduce((n, f) => n + f.additions, 0);
  const dels = files.reduce((n, f) => n + f.deletions, 0);

  const view = (View: typeof Unified) => (
    <div className="dfiles">
      {files.map((f, i) => {
        const lines = f.additions + f.deletions;
        return (
          <details key={f.path} className="panel dfile" open={lines <= MANY_LINES}>
            <summary>
              <span>
                {f.kind === "renamed" && f.oldPath ? `${f.oldPath} → ${f.path}` : f.path}
                {f.kind !== "changed" && <span className="kind"> ({f.kind})</span>}
              </span>
              <span className="churn">
                <span className="a">+{f.additions}</span> <span className="d">-{f.deletions}</span>
              </span>
            </summary>
            {f.binary || !f.hunks.length ? (
              <p className="small" style={{ padding: "0.9rem 1rem" }}>
                {f.binary ? "A binary file, so there are no lines to show." : "Moved without changing a line."}
              </p>
            ) : (
              <div className="dscroll" tabIndex={0} role="region" aria-label={`Change to ${f.path}`}>
                <View file={f} tokens={tokens[i]!} />
              </div>
            )}
          </details>
        );
      })}
    </div>
  );

  return (
    <DiffSwitch
      summary={
        <p className="soft">
          {plural(files.length, "file")},{" "}
          <span className="churn">
            <span className="a">+{adds}</span> <span className="d">-{dels}</span>
          </span>
        </p>
      }
      files={files.length > 1 ? files.map((f) => ({ path: f.path, id: anchor(f.path) })) : []}
      unified={view(Unified)}
      split={view(Split)}
    />
  );
}
