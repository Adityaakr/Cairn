export interface SecretFinding {
  rule: string;
  line: number;
  /** The match with its middle hidden, safe to show. */
  preview: string;
}

const RULES: ReadonlyArray<readonly [string, RegExp]> = [
  ["private key", /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----/g],
  ["AWS access key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/g],
  ["GitLab token", /\bglpat-[A-Za-z0-9_-]{20,}/g],
  ["model provider key", /\bsk-(?:ant-|proj-|or-)?[A-Za-z0-9_-]{32,}/g],
  ["Slack token", /\bxox[abeoprs]-[A-Za-z0-9-]{10,}/g],
  ["Stripe key", /\b[rs]k_live_[A-Za-z0-9]{20,}/g],
  ["Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ["npm token", /\bnpm_[A-Za-z0-9]{36}\b/g],
  ["PyPI token", /\bpypi-[A-Za-z0-9_-]{50,}/g],
  ["Hugging Face token", /\bhf_[A-Za-z0-9]{34,}\b/g],
  ["JSON web token", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g],
  ["password in a URL", /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"`${}<>]+:[^\s/@'"`${}<>]{6,}@[\w.-]+\.[a-z]{2,}/gi],
];

function preview(value: string): string {
  return value.length <= 12 ? `${value.slice(0, 3)}...` : `${value.slice(0, 6)}...${value.slice(-2)}`;
}

/** Looks for well-known key shapes. It is a last gate, not a promise that text is clean. */
export function scanSecrets(text: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  for (const [rule, pattern] of RULES) {
    for (const match of text.matchAll(pattern)) {
      // Vendors publish sample keys that end this way, and repos test with them.
      if (match[0].endsWith("EXAMPLE")) continue;
      findings.push({ rule, line: text.slice(0, match.index).split("\n").length, preview: preview(match[0]) });
    }
  }
  return findings.sort((a, b) => a.line - b.line);
}
