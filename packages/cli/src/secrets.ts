import { hash } from './core/store.js';

export interface Finding {
  rule: string;
  /** `block` stops the share. `warn` is shown and left to the person. */
  level: 'block' | 'warn';
  where: string;
  line: number;
  /** The match with its middle hidden, safe to print. */
  preview: string;
  fingerprint: string;
}

const RULES: { rule: string; level: Finding['level']; re: RegExp; group?: number }[] = [
  { rule: 'private key', level: 'block', re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g },
  { rule: 'AWS access key', level: 'block', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { rule: 'GitHub token', level: 'block', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/g },
  { rule: 'GitLab token', level: 'block', re: /\bglpat-[A-Za-z0-9_-]{20,}/g },
  { rule: 'model provider key', level: 'block', re: /\bsk-(?:ant-|proj-|or-)?[A-Za-z0-9_-]{24,}/g },
  { rule: 'Slack token', level: 'block', re: /\bxox[abeprs]-[A-Za-z0-9-]{10,}/g },
  { rule: 'Slack webhook', level: 'block', re: /hooks\.slack\.com\/services\/[A-Za-z0-9/]{20,}/g },
  { rule: 'Google API key', level: 'block', re: /\bAIza[0-9A-Za-z_-]{35}/g },
  { rule: 'npm token', level: 'block', re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { rule: 'PyPI token', level: 'block', re: /\bpypi-[A-Za-z0-9_-]{50,}/g },
  { rule: 'Hugging Face token', level: 'block', re: /\bhf_[A-Za-z0-9]{30,}\b/g },
  { rule: 'Stripe key', level: 'block', re: /\b(?:[sr]k_live_[0-9a-zA-Z]{20,}|whsec_[0-9a-zA-Z]{24,})\b/g },
  { rule: 'SendGrid key', level: 'block', re: /\bSG\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g },
  { rule: 'signed token', level: 'block', re: /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/g },
  { rule: 'password in a URL', level: 'block', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"`]+:([^\s/@'"`]{3,})@/gi, group: 1 },
  {
    rule: 'secret-looking value',
    level: 'block',
    re: /(?:secret|token|passw(?:or)?d|api[_-]?key|access[_-]?key|private[_-]?key|credential)[\w-]*["'`]?\s*(?::|=|=>)\s*["'`]?([A-Za-z0-9+/_=.-]{16,})/gi,
    group: 1,
  },
  { rule: 'home folder path', level: 'warn', re: /(?:\/Users\/|\/home\/|[A-Z]:\\Users\\)[A-Za-z0-9._-]+/g },
  { rule: 'email address', level: 'warn', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g },
];

function entropy(text: string): number {
  const counts = new Map<string, number>();
  for (const c of text) counts.set(c, (counts.get(c) ?? 0) + 1);
  let bits = 0;
  for (const n of counts.values()) bits -= (n / text.length) * Math.log2(n / text.length);
  return bits;
}

/** Code such as `token = process.env.TOKEN` names a secret without holding one. */
function isPlaceholder(value: string): boolean {
  if (/^(process|import|os|env|self|this|config|settings|options|ctx|req|res)\b[.[]/.test(value)) return true;
  if (/example|placeholder|changeme|your[_-]|dummy|xxxx|\.\.\.|0000|1234567/i.test(value)) return true;
  // Identifiers and dotted paths have no digits. Real keys nearly always do.
  if (!/\d/.test(value) || !/[a-z]/i.test(value)) return true;
  return entropy(value) < 3.3;
}

function hide(value: string): string {
  return value.length <= 8 ? '*'.repeat(value.length) : `${value.slice(0, 4)}${'*'.repeat(Math.min(value.length - 6, 12))}${value.slice(-2)}`;
}

export function scanText(where: string, text: string, lineOf: (index: number) => number = () => 1): Finding[] {
  const found: Finding[] = [];
  text.split('\n').forEach((line, index) => {
    const taken: string[] = [];
    for (const { rule, level, re, group } of RULES) {
      for (const match of line.matchAll(re)) {
        const value = match[group ?? 0]!;
        if (group === 1 && isPlaceholder(value)) continue;
        if (rule === 'email address' && (/^(git|noreply|no-reply)@/i.test(value) || /@(example|test|localhost)\.|\.(example|test|invalid)$|@users\.noreply\./i.test(value))) continue;
        if (taken.some((t) => t.includes(value))) continue;
        taken.push(match[0]);
        found.push({ rule, level, where, line: lineOf(index), preview: hide(value), fingerprint: hash(rule, value).slice(0, 8) });
      }
    }
  });
  return found;
}

/** Scans what a patch would add, naming the file and line in the new version. */
export function scanPatch(patch: string): Finding[] {
  const found: Finding[] = [];
  let file = '';
  let next = 0;
  let oldLeft = 0;
  let newLeft = 0;
  for (const line of patch.split('\n')) {
    if (oldLeft > 0 || newLeft > 0) {
      if (line.startsWith('+')) {
        found.push(...scanText(file, line.slice(1), () => next));
        next++;
        newLeft--;
      } else if (line.startsWith('-')) oldLeft--;
      else if (!line.startsWith('\\')) {
        next++;
        oldLeft--;
        newLeft--;
      }
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      oldLeft = Number(hunk[1] ?? 1);
      next = Number(hunk[2]);
      newLeft = Number(hunk[3] ?? 1);
    } else if (line.startsWith('diff --git ')) {
      file = line.replace(/^diff --git a\/.* b\//, '');
      found.push(...scanText(`the name of ${file}`, file));
    } else if (line === 'GIT binary patch') {
      found.push({ rule: 'binary file, which cannot be scanned', level: 'warn', where: file, line: 0, preview: '', fingerprint: hash('binary', file).slice(0, 8) });
    }
  }
  return found;
}

/** Hides anything key-shaped, plus home folders, in text a person did not write. */
export function redact(text: string): string {
  let out = text;
  for (const { rule, re, group } of RULES) {
    if (rule === 'home folder path') out = out.replace(re, '~');
    else out = out.replace(re, (match, value) => (group === 1 ? (isPlaceholder(String(value)) ? match : match.replace(String(value), '[hidden]')) : '[hidden]'));
  }
  return out;
}
