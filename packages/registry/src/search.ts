import MiniSearch from "minisearch";
import { repoSlug } from "./record.ts";
import type { Store, StoredRecord } from "./store.ts";
import { normaliseError, processTerm, terms, tokenise } from "./text.ts";

export interface SearchFilters {
  language?: string;
  repo?: string;
  status?: string;
  limit?: number;
}

export interface Hit {
  id: string;
  score: number;
  /** Share of the query's informative words this record contains, 0 to 1. */
  coverage: number;
  /** Which parts of the record matched. */
  matched: string[];
}

const FIELDS = ["title", "failure", "check", "repo", "language", "tags", "instruction"];

/** BM25 over the record folder, rebuilt when the folder changes. */
export class SearchIndex {
  #store: Store;
  #version = -1;
  #mini!: MiniSearch;

  constructor(store: Store) {
    this.#store = store;
  }

  #index(): MiniSearch {
    this.#store.refresh();
    if (this.#version !== this.#store.version) {
      this.#mini = new MiniSearch({ fields: FIELDS, tokenize: tokenise, processTerm });
      this.#mini.addAll(this.#store.all().map(toDocument));
      this.#version = this.#store.version;
    }
    return this.#mini;
  }

  search(query: string, filters: SearchFilters = {}): Hit[] {
    const wanted = terms(normaliseError(query.slice(0, 8000))).slice(0, 200);
    if (wanted.length === 0) return [];
    // A pasted stack trace is long and mostly noise, so it needs a smaller share
    // of its words to match than a short, deliberate query does.
    const floor = wanted.length <= 3 ? 0.5 : wanted.length <= 12 ? 0.3 : 0.15;
    return this.#index()
      .search(wanted.join(" "), {
        boost: { failure: 3, title: 2, check: 2, repo: 1.5, tags: 1.5 },
        prefix: (term) => term.length >= 5,
        combineWith: "OR",
        filter: (r) => {
          const stored = this.#store.get(String(r.id));
          return stored !== undefined && passes(stored, filters);
        },
      })
      .map((r) => ({
        id: String(r.id),
        score: round(r.score),
        coverage: round(new Set(r.queryTerms).size / wanted.length),
        matched: FIELDS.filter((f) => Object.values(r.match).some((fields) => fields.includes(f))),
      }))
      .filter((h) => h.coverage >= floor)
      .slice(0, filters.limit ?? 20);
  }
}

export function passes(s: StoredRecord, f: SearchFilters): boolean {
  if (f.status && s.record.status !== f.status) return false;
  if (f.language && s.record.environment.language !== f.language.toLowerCase()) return false;
  if (f.repo && repoSlug(s.record.repo.url).toLowerCase() !== repoSlug(f.repo).toLowerCase()) return false;
  return true;
}

function toDocument({ record, instruction }: StoredRecord) {
  return {
    id: record.id,
    title: record.title,
    failure: normaliseError(record.failure ?? ""),
    check: record.check.command,
    repo: repoSlug(record.repo.url),
    language: record.environment.language,
    tags: record.tags.join(" "),
    instruction: normaliseError(instruction),
  };
}

const round = (n: number) => Math.round(n * 1000) / 1000;
