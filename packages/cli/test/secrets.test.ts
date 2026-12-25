import { describe, expect, it } from 'vitest';
import { redact, scanPatch, scanText } from '../src/secrets.js';
import { scanSubmission, type Submission } from '../src/submission.js';
import { clean } from '../src/ui.js';

// Built at runtime, so no key-shaped text sits in this public repo.
const chars = (n: number) => 'aB3dE6gH9jK2mN5pQ8sT1vW4yZ7'.repeat(4).slice(0, n);
const upper = (n: number) => chars(n).toUpperCase();
const rules = (text: string, level = 'block') => scanText('x', text).filter((f) => f.level === level).map((f) => f.rule);

describe('scanText', () => {
  it.each([
    ['private key', `-----BEGIN ${'OPENSSH'} PRIVATE KEY-----`],
    ['AWS access key', `AKIA${upper(16)}`],
    ['GitHub token', `ghp_${chars(36)}`],
    ['model provider key', `sk-ant-${chars(40)}`],
    ['Slack token', `xoxb-${chars(20)}`],
    ['npm token', `npm_${chars(36)}`],
    ['Stripe key', `sk_live_${chars(24)}`],
    ['password in a URL', `postgres://admin:${chars(14)}@db.internal/app`],
    ['secret-looking value', `"client_secret": "${chars(32)}"`],
    ['secret-looking value', `API_KEY=${chars(32)}`],
  ])('stops on a %s', (rule, text) => expect(rules(text)).toContain(rule));

  it.each([
    'const token = process.env.GITHUB_TOKEN;',
    'password: "changeme-please-now"',
    'apiKey: config.providers.openrouter.apiKey',
    'const tokenPattern = tokenizerConfiguration;',
    'postgres://user:password@localhost/db',
    '"integrity": "sha512-9Zx8LkP0aQ7yUu4mBq3W=="',
    'https://github.com/a/b@1.2.3',
    'token_type: "authorization_code"',
  ])('lets ordinary code through: %s', (text) => expect(rules(text)).toEqual([]));

  it('points out emails and home folders without stopping', () => {
    const home = ['', 'Users', 'someone'].join('/');
    expect(rules(`${home}/project by someone@company.dev`, 'warn')).toEqual(['home folder path', 'email address']);
    expect(rules('git@github.com noreply@x.dev a@example.com', 'warn')).toEqual([]);
  });

  it('never shows the whole match', () => {
    const key = `ghp_${chars(36)}`;
    expect(JSON.stringify(scanText('x', key))).not.toContain(key.slice(6, 30));
  });
});

describe('scanPatch', () => {
  const patch = (body: string[], count = `-1,2 +7,${body.filter((l) => l[0] !== '-').length}`) => `diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ ${count} @@\n${body.join('\n')}\n`;

  it('reads added lines only, and gives the line in the new file', () => {
    const key = `ghp_${chars(36)}`;
    expect(scanPatch(patch([' same', `-${key}`, `+${key}`]))).toMatchObject([{ rule: 'GitHub token', where: 'a.ts', line: 8 }]);
    expect(scanPatch(patch([' same', `-${key}`, '+fine']))).toEqual([]);
  });

  it('is not misled by content that looks like a header', () => {
    const found = scanPatch(patch(['+diff --git a/fake b/fake', `+ghp_${chars(36)}`], '-0,0 +1,2'));
    expect(found).toMatchObject([{ where: 'a.ts', line: 2 }]);
  });

  it('says when a file cannot be scanned', () => {
    expect(scanPatch('diff --git a/i.png b/i.png\nindex 1..2\nGIT binary patch\nliteral 3\n')).toMatchObject([{ level: 'warn', where: 'i.png' }]);
  });
});

it('stops on what the registry would refuse, even in lines that did not change', () => {
  const files = { 'before.patch': `diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -1,2 +1,2 @@\n ghp_${chars(36)}\n-a\n+b\n` };
  const capture = { title: 't', check: { command: 'npm test' } } as Submission['capture'];
  expect(scanSubmission({ capture, files })).toMatchObject([{ rule: 'GitHub token', level: 'block', where: 'before.patch' }]);
});

it('redacts a pasted error', () => {
  const home = ['', 'home', 'ada'].join('/');
  expect(redact(`${home}/app: API_KEY=${chars(32)} failed for token = process.env.TOKEN_VALUE_NAME`)).toBe('~/app: API_KEY=[hidden] failed for token = process.env.TOKEN_VALUE_NAME');
});

it('shows terminal controls and direction marks instead of obeying them', () => {
  expect(clean('a\u001b[2Jb\u202ec\r\nd\te\r')).toBe('a<U+001B>[2Jb<U+202E>c\nd\te<U+000D>');
});
