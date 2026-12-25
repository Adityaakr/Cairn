import "server-only";
import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import type { DiffFile } from "./diff";

export interface Token {
  text: string;
  /** A class suffix, so colours live in the stylesheet with everything else. */
  kind: "" | "key" | "str" | "num" | "com" | "fn" | "type";
}

const COLOURS: Record<string, Token["kind"]> = { "#000001": "key", "#000002": "str", "#000003": "num", "#000004": "com", "#000005": "fn", "#000006": "type" };

/** The theme's colours are only tags that map to the classes above. */
const theme = {
  name: "cairn",
  type: "light" as const,
  fg: "#000000",
  bg: "#ffffff",
  settings: [
    { settings: { foreground: "#000000", background: "#ffffff" } },
    { scope: ["keyword", "storage", "storage.type", "variable.language", "keyword.control", "entity.name.tag"], settings: { foreground: "#000001" } },
    { scope: ["keyword.operator", "punctuation"], settings: { foreground: "#000000" } },
    { scope: ["string", "punctuation.definition.string", "string.regexp"], settings: { foreground: "#000002" } },
    { scope: ["constant.numeric", "constant.language", "support.constant"], settings: { foreground: "#000003" } },
    { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: "#000004" } },
    { scope: ["entity.name.function", "support.function", "meta.function-call.generic.python"], settings: { foreground: "#000005" } },
    { scope: ["entity.name.type", "entity.name.class", "support.type", "support.class", "support.type.property-name"], settings: { foreground: "#000006" } },
  ],
};

let ready: Promise<HighlighterCore> | null = null;
const highlighter = () =>
  (ready ??= createHighlighterCore({
    themes: [theme],
    langs: [
      import("shiki/langs/typescript.mjs"),
      import("shiki/langs/tsx.mjs"),
      import("shiki/langs/javascript.mjs"),
      import("shiki/langs/python.mjs"),
      import("shiki/langs/json.mjs"),
      import("shiki/langs/yaml.mjs"),
      import("shiki/langs/toml.mjs"),
      import("shiki/langs/css.mjs"),
    ],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  }));

const BY_EXT: Record<string, string> = {
  ts: "typescript", mts: "typescript", cts: "typescript", tsx: "tsx", jsx: "tsx", js: "javascript", mjs: "javascript", cjs: "javascript",
  py: "python", pyi: "python", json: "json", yml: "yaml", yaml: "yaml", toml: "toml", css: "css",
};

async function tokenize(code: string, lang: string): Promise<Token[][]> {
  const { tokens } = (await highlighter()).codeToTokens(code, { lang, theme: "cairn" });
  return tokens.map((line) => line.map((t) => ({ text: t.content, kind: COLOURS[(t.color ?? "").toLowerCase()] ?? "" })));
}

/** Tokens for every line of a file's diff, as `[hunk][line]`. Old and new lines are read as their own text. */
export async function highlightFile(file: DiffFile): Promise<Token[][][]> {
  const plain = () => file.hunks.map((h) => h.lines.map((l) => [{ text: l.text, kind: "" as const }]));
  const lang = BY_EXT[file.path.split(".").at(-1)?.toLowerCase() ?? ""];
  const size = file.hunks.reduce((n, h) => n + h.lines.reduce((m, l) => m + l.text.length, 0), 0);
  if (!lang || size > 200_000) return plain();
  try {
    return await Promise.all(
      file.hunks.map(async (h) => {
        const read = (skip: "add" | "del") => tokenize(h.lines.filter((l) => l.type !== skip).map((l) => l.text).join("\n"), lang);
        const [before, after] = await Promise.all([read("add"), read("del")]);
        let i = 0;
        let j = 0;
        return h.lines.map((l) => {
          if (l.type === "del") return before[i++] ?? [];
          if (l.type === "context") i++;
          return after[j++] ?? [];
        });
      }),
    );
  } catch {
    return plain();
  }
}

/** Cuts tokens at the edges of the changed ranges, so a mark can wrap part of a token. */
export function withMarks(tokens: Token[], marks: [number, number][]): (Token & { mark: boolean })[] {
  const out: (Token & { mark: boolean })[] = [];
  let at = 0;
  for (const t of tokens) {
    let from = 0;
    while (from < t.text.length) {
      const pos = at + from;
      const inside = marks.find(([a, b]) => pos >= a && pos < b);
      const next = inside ? inside[1] : Math.min(...marks.filter(([a]) => a > pos).map(([a]) => a), Number.POSITIVE_INFINITY);
      const to = Math.min(t.text.length, next - at);
      out.push({ text: t.text.slice(from, to), kind: t.kind, mark: Boolean(inside) });
      from = to;
    }
    at += t.text.length;
  }
  return out;
}
