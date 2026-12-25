import { parseShell, type Segment } from './shell.js';

export type CheckKind = 'test' | 'typecheck' | 'lint' | 'build' | 'check';

/** How Cairn learned whether a check passed. */
export type ResultSource = 'exit-code' | 'echoed' | 'output';

export interface CheckRun {
  /** The check on its own, with pipes, redirections and `cd` removed. */
  command: string;
  kind: CheckKind;
  /** Directory the line moved to before the check, as typed. */
  dir: string | null;
  exit: number;
  source: ResultSource;
}

const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
/** Commands that set the scene and do not fail in practice. */
const QUIET = new Set(['cd', 'export', 'source', '.', 'set', 'echo', 'true', 'printf', 'unset', 'pwd', 'clear']);
/** Pipe targets that pass the check's own words through unfiltered. */
const PASS_THROUGH = new Set(['tail', 'head', 'cat', 'tee']);

/** Modes that watch, rewrite files or only describe the tool: not a check. */
const NOT_A_CHECK =
  /^(--version|--help|--watch(=.*)?|--watchAll|--fix|--fix-dry-run|--write|--init|--collect-only|--co|--listTests|--list|--ui|--snapshot-update|--updateSnapshot|--update-snapshots?|--update)$/;

const DIRECT: Record<string, CheckKind> = {
  vitest: 'test', jest: 'test', mocha: 'test', ava: 'test', tap: 'test', uvu: 'test',
  pytest: 'test', 'py.test': 'test', tox: 'test', nox: 'test', unittest: 'test',
  tsc: 'typecheck', 'vue-tsc': 'typecheck', tsgo: 'typecheck', 'svelte-check': 'typecheck', attw: 'typecheck',
  mypy: 'typecheck', pyright: 'typecheck', basedpyright: 'typecheck', dmypy: 'typecheck',
  eslint: 'lint', oxlint: 'lint', flake8: 'lint', pylint: 'lint', xo: 'lint', standard: 'lint', stylelint: 'lint',
  knip: 'lint', publint: 'lint',
  tsup: 'build', webpack: 'build', rollup: 'build', unbuild: 'build', tsdown: 'build',
};

const WITH_SUBCOMMAND: Record<string, Record<string, CheckKind>> = {
  playwright: { test: 'test' },
  cypress: { run: 'test' },
  biome: { check: 'check', lint: 'lint', ci: 'check' },
  deno: { test: 'test', lint: 'lint', check: 'typecheck' },
  vite: { build: 'build' },
  next: { build: 'build', lint: 'lint' },
  astro: { build: 'build', check: 'typecheck' },
  svelte: { check: 'typecheck' },
};

function kindOfName(name: string): CheckKind | null {
  if (/(^|[:\-_.])(watch|dev|fix|format|update|clean|serve|start|install|gen|generate)($|[:\-_.])/.test(name)) return null;
  const has = (words: string) => new RegExp(`(^|[:\\-_./])(${words})($|[:\\-_.])`).test(name);
  if (has('test|tests|spec|unit|e2e|integration|coverage')) return 'test';
  if (has('typecheck|type-check|types|tsc|check-types|check-type|mypy|pyright')) return 'typecheck';
  if (has('lint|eslint|ruff')) return 'lint';
  if (has('build|compile')) return 'build';
  if (has('check|checks|verify|validate|ci')) return 'check';
  return null;
}

/** Drops leading flags, and the values of flags known to take one. */
function skipFlags(words: string[], takesValue: RegExp): string[] {
  let i = 0;
  while (i < words.length && words[i]!.startsWith('-')) {
    i += takesValue.test(words[i]!) && !words[i]!.includes('=') ? 2 : 1;
  }
  return words.slice(i);
}

const PACKAGE_MANAGER_VALUES = /^(--filter|-F|--prefix|-C|--dir|--cwd|--workspace|-w)$/;

/** Decides whether a simple command is a check, and of what kind. */
export function classify(input: string[]): CheckKind | null {
  let words = [...input];
  while (words[0] && ASSIGNMENT.test(words[0])) words.shift();
  if (words[0] === 'env' || words[0] === 'time' || words[0] === 'command') return classify(words.slice(1));
  if (words[0] === 'timeout' || words[0] === 'gtimeout') {
    return classify(skipFlags(words.slice(1), /^(-k|-s|--signal|--kill-after)$/).slice(1));
  }
  if (words.length === 0) return null;
  if (words.some((w) => NOT_A_CHECK.test(w))) return null;

  const tool = words[0]!.replace(/^.*\//, '');
  const rest = words.slice(1);

  if (tool === 'npx' || tool === 'bunx' || tool === 'pnpx' || tool === 'uvx') {
    return classify(skipFlags(rest, /^(-p|--package|--from|--with)$/));
  }
  if (tool === 'npm' || tool === 'pnpm' || tool === 'yarn' || tool === 'bun') {
    // `pnpm -w` is a bare flag; `npm -w name` takes a value.
    const values = tool === 'npm' ? PACKAGE_MANAGER_VALUES : /^(--filter|-F|--prefix|-C|--dir|--cwd)$/;
    let args = skipFlags(rest, values);
    if (args[0] === 'workspace' && tool === 'yarn') args = args.slice(2);
    if (args[0] === 'exec' || args[0] === 'dlx' || args[0] === 'x') {
      return classify(skipFlags(args.slice(1), /^$/));
    }
    const explicit = args[0] === 'run' || args[0] === 'run-script';
    if (explicit) args = skipFlags(args.slice(1), values);
    const script = args[0];
    if (!script) return null;
    if (script === 't' && tool === 'npm') return 'test';
    // `npm ci` installs. Only npm needs `run` for scripts other than test.
    if (!explicit && tool === 'npm' && script !== 'test') return null;
    if (!explicit && /^(ci|install|add|publish|pack|audit)$/.test(script)) return null;
    return kindOfName(script) ?? (explicit ? null : classify(args));
  }
  if ((tool === 'uv' || tool === 'poetry' || tool === 'pipenv' || tool === 'hatch' || tool === 'pdm' || tool === 'rye') && rest[0] === 'run') {
    const args = skipFlags(rest.slice(1), /^(--with|--extra|--group|--python|-p|--package|--directory|--env-file)$/);
    return classify(args) ?? (args.length === 1 ? kindOfName(args[0]!) : null);
  }
  if (/^python(\d(\.\d+)?)?$/.test(tool)) {
    if (rest[0] === '-m' && rest[1] === 'build') return 'build';
    if (rest[0] === '-m') return classify(rest.slice(1));
    return null;
  }
  if (tool === 'node') return rest.includes('--test') ? 'test' : null;
  if (tool === 'ruff') return rest[0] === 'check' || (rest[0] === 'format' && rest.includes('--check')) ? 'lint' : null;
  if (tool === 'prettier') return rest.includes('--check') || rest.includes('-c') ? 'lint' : null;
  if (tool === 'black' || tool === 'isort') return rest.some((w) => w.startsWith('--check')) ? 'lint' : null;
  if (tool === 'turbo' || tool === 'nx' || tool === 'make' || tool === 'just') {
    const args = skipFlags(rest, /^(-C|-f|-j|--filter)$/).filter((w) => w !== 'run' && !ASSIGNMENT.test(w));
    return args[0] ? kindOfName(args[0].replace(/^.*:/, '')) : null;
  }
  if (WITH_SUBCOMMAND[tool]) return WITH_SUBCOMMAND[tool]![rest[0] ?? ''] ?? null;

  const kind = Object.hasOwn(DIRECT, tool) ? DIRECT[tool]! : null;
  // `vitest -u` and `jest -u` rewrite the expected answer; `-w` never ends.
  if (kind === 'test' && /^(vitest|jest)$/.test(tool) && rest.includes('-u')) return null;
  if ((kind === 'typecheck' || kind === 'build' || tool === 'vitest') && (rest.includes('-w') || rest[0] === 'watch')) return null;
  return kind;
}

/** Removes colour codes and other terminal control sequences. */
export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(\u0007|\u001b\\)/g, '');
}

const FAILED = [
  /\b[1-9]\d* failed\b/i,
  /\berror TS\d+/,
  /\bFound [1-9]\d* errors?\b/,
  /✖ [1-9]\d* problems? \([1-9]\d* errors?/,
  /\bnpm (ERR!|error)/,
  /\bELIFECYCLE\b/,
  /exited with code [1-9]|[Cc]ommand failed with exit code [1-9]/,
  /^# fail [1-9]/m,
  /^ℹ fail [1-9]/m,
  /=+ .*\b[1-9]\d* errors?\b.* =+/,
  /\b[1-9]\d* failing\b/,
];
const PASSED = [
  /\bTests?:?\s+[1-9]\d* passed\b/,
  /=+ .*\b[1-9]\d* passed\b.* =+/,
  /^[1-9]\d* passed\b.* in [\d.]+s/m,
  /\bSuccess: no issues found\b/,
  /\bAll checks passed!/,
  /\b0 errors, 0 warnings/,
  /^# fail 0$/m,
  /^ℹ fail 0$/m,
];

/** Reads a result from the check's own summary, or null when it is not clear. */
export function readOutcome(output: string, unfiltered: boolean, silentOnSuccess: boolean): number | null {
  const text = stripAnsi(output).trim();
  if (FAILED.some((re) => re.test(text))) return 1;
  // A filter such as grep can hide failures, so silence or "passed" proves nothing.
  if (!unfiltered) return null;
  if (PASSED.some((re) => re.test(text))) return 0;
  return silentOnSuccess && text === '' ? 0 : null;
}

function echoedExit(echo: Segment | undefined, piped: boolean, output: string): number | null {
  if (!echo || (echo.words[0] !== 'echo' && echo.words[0] !== 'printf')) return null;
  const template = echo.words.slice(1).filter((w) => w !== '-e' && w !== '-n').join(' ');
  const variable = piped ? /\$\{PIPESTATUS\[0\]\}|\$\{?pipestatus\[1\]\}?/ : /\$\?/;
  const at = variable.exec(template);
  if (!at) return null;
  const escape = (s: string) => s.replace(/\\n/g, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`${escape(template.slice(0, at.index))}(\\d{1,3})(?!\\d)`, 'g');
  const match = [...stripAnsi(output).matchAll(pattern)].at(-1);
  return match ? Number(match[1]) : null;
}

/** Exit codes that mean the check never really ran. */
export function isInconclusive(exit: number): boolean {
  return exit === 124 || exit === 126 || exit === 127 || exit >= 128;
}

/**
 * Finds every check in a command whose result is known.
 *
 * `exit` is the exit code of the whole line. It is only credited to a check
 * when the shell's rules say it must be that check's own result. Otherwise
 * Cairn falls back to an echoed `$?`, then to the tool's own summary line, and
 * gives up when neither is clear.
 */
export function findCheckRuns(command: string, exit: number, output: string): CheckRun[] {
  const segments = parseShell(command);
  if (!segments) return [];

  const checks: { index: number; kind: CheckKind; dir: string | null }[] = [];
  let dir: string | null = null;
  segments.forEach((segment, index) => {
    if (segment.words[0] === 'cd') {
      const target = segment.words[1] ?? null;
      dir = dir && target && !/^[/~]/.test(target) ? `${dir}/${target}` : target;
      return;
    }
    if (index > 0 && segments[index - 1]!.next === '|') return;
    const kind = classify(segment.words);
    if (kind) checks.push({ index, kind, dir });
  });
  if (checks.length === 0) return [];

  const pipefail = segments.some((s) => s.words[0] === 'set' && s.words.includes('pipefail'));

  // The trailing `a && b && c` chain is the only part the line's exit covers.
  let chainStart = segments.length - 1;
  while (chainStart > 0 && ['&&', '|'].includes(segments[chainStart - 1]!.next ?? '')) chainStart--;
  const chainIsPlain = segments.at(-1)!.next === null;
  const heads = segments.filter((s, i) => i >= chainStart && segments[i - 1]?.next !== '|' && !QUIET.has(s.words[0]!));

  const runs: CheckRun[] = [];
  for (const { index, kind, dir: checkDir } of checks) {
    const segment = segments[index]!;
    if (segment.next === '&') continue;
    let end = index;
    while (segments[end]!.next === '|') end++;
    const piped = end > index;
    const base = { command: segment.text, kind, dir: checkDir };

    const covered = index >= chainStart && chainIsPlain && (chainStart === 0 || segments[chainStart - 1]!.next === ';');
    // A pipe that is not last still has to succeed for the chain to go on, but
    // its status is the last command's, so only pipefail makes it the check's.
    if (covered && (!piped || pipefail) && (exit === 0 || heads.length === 1)) {
      runs.push({ ...base, exit, source: 'exit-code' });
      continue;
    }
    if (checks.length > 1) continue;
    const echoed = segments[end]!.next === ';' ? echoedExit(segments[end + 1], piped && !pipefail, output) : null;
    if (echoed !== null) {
      runs.push({ ...base, exit: echoed, source: 'echoed' });
      continue;
    }
    const unfiltered = segments.slice(index + 1, end + 1).every((s) => PASS_THROUGH.has(s.words[0]!));
    const alone = segments.every((s, i) => (i >= index && i <= end) || QUIET.has(s.words[0]!));
    const silent = alone && (kind === 'typecheck' || kind === 'lint') && !/^(npm|pnpm|yarn|bun)$/.test(segment.words[0]!);
    const read = readOutcome(output, unfiltered, silent && !segments.some((s) => s.words[0] === 'echo'));
    if (read !== null) runs.push({ ...base, exit: read, source: 'output' });
  }
  return runs.filter((run) => !isInconclusive(run.exit));
}
