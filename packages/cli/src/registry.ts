import type { CairnRecord, Rejection } from '@cairn/format';
import type { AnswerSubmission, Submission } from './submission.js';
import { CairnError } from './ui.js';

export const DEFAULT_REGISTRY = 'http://127.0.0.1:8787';

/** A record as lists show it. Fields this version does not use are left out. */
export type RecordSummary = Pick<
  CairnRecord,
  'id' | 'title' | 'status' | 'rejection' | 'repo' | 'licence' | 'environment' | 'check' | 'change' | 'difficulty' | 'contributor' | 'source' | 'created_at'
> & { repo_name: string; answer_count: number };

export interface SearchHit extends RecordSummary {
  score: number;
  coverage: number;
  matched: string[];
}

export interface RecordDetail extends RecordSummary {
  instruction: string;
  /** The change as a patch. Null on an open record. */
  change_patch: string | null;
}

/** Where a submission has got to while the registry reruns its check. */
export interface Receipt {
  id: string;
  status: 'queued' | 'checking' | 'open' | 'already_open' | 'verified' | 'already_shared' | 'rejected' | 'error';
  record_id: string | null;
  rejection: Rejection | null;
  error: string | null;
}

/** Where an answer to an open record has got to. */
export interface AnswerReceipt {
  id: string;
  status: 'queued' | 'verifying' | 'verified' | 'rejected' | 'superseded' | 'error';
  rejection: Rejection | null;
  error: string | null;
}

/** Quick at first, so an instant verdict feels instant, then easier on the server. */
const POLL_MS = [150, 300, 600, 1_000, 2_000];
const PATIENCE_MS = 30 * 60_000;

export class Registry {
  readonly url: string;

  constructor(url: string) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new CairnError(`${url} is not a registry address.`);
    }
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname);
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && local)) {
      throw new CairnError(`The registry address must use https: ${url}`);
    }
    this.url = parsed.href.replace(/\/+$/, '');
  }

  private async call<T>(path: string, init: RequestInit = {}, timeout = 15_000): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.url}${path}`, { ...init, signal: AbortSignal.timeout(timeout), headers: { accept: 'application/json', ...init.headers } });
    } catch (error) {
      if ((error as Error).name === 'TimeoutError') throw new CairnError(`The registry at ${this.url} did not answer in time.`);
      throw new CairnError(`Could not reach the registry at ${this.url}.`, 'Start one with `pnpm --filter @cairn/registry start`, or point Cairn at another with CAIRN_REGISTRY.');
    }
    const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!response.ok || body === null) {
      throw new CairnError(body?.error ?? `The registry answered with status ${response.status}.`);
    }
    return body;
  }

  private post<T>(path: string, body: unknown): Promise<T> {
    return this.call<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, 60_000);
  }

  health(): Promise<{ ok: boolean; records: number; can_run_checks: boolean }> {
    return this.call('/health', {}, 3_000);
  }

  search(query: string, filters: { language?: string; repo?: string; status?: string; limit?: number } = {}): Promise<{ total: number; results: SearchHit[] }> {
    const params = new URLSearchParams({ q: query });
    for (const [name, value] of Object.entries(filters)) if (value !== undefined) params.set(name, String(value));
    return this.call(`/search?${params}`);
  }

  record(id: string): Promise<RecordDetail> {
    return this.call(`/records/${encodeURIComponent(id)}`);
  }

  /**
   * Sends an approved submission and waits for the verdict. The registry reruns
   * the check itself, so it never takes this machine's word for it.
   */
  async submit({ capture, files }: Submission): Promise<Receipt> {
    const asking = !capture.after;
    const first = asking
      ? await this.post<Receipt>('/ask', {
          title: capture.title,
          problem: capture.problem,
          repo: capture.repo.url,
          commit: capture.repo.commit,
          check: capture.check.command,
          language: capture.environment.language,
          workdir: capture.environment.workdir,
          before: files['before.patch'] ?? null,
          handle: capture.contributor.handle,
        })
      : await this.post<Receipt>('/records', { capture, files });
    return this.settle(first, `/questions/${encodeURIComponent(first.id)}`);
  }

  /** Sends an approved change for an open record and waits for the verdict. */
  async answer({ record_id, ...body }: AnswerSubmission): Promise<AnswerReceipt> {
    const path = `/records/${encodeURIComponent(record_id)}/answers`;
    const first = await this.post<AnswerReceipt>(path, body);
    return this.settle(first, `${path}/${encodeURIComponent(first.id)}`);
  }

  private async settle<T extends { status: string }>(first: T, path: string): Promise<T> {
    const deadline = Date.now() + PATIENCE_MS;
    let receipt = first;
    for (let tries = 0; ['queued', 'checking', 'verifying'].includes(receipt.status); tries++) {
      if (Date.now() > deadline) throw new CairnError('The registry is still checking it.', `Look again later: ${this.url}${path}`);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS[Math.min(tries, POLL_MS.length - 1)]));
      receipt = await this.call<T>(path);
    }
    return receipt;
  }
}
