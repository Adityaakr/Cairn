import type { CheckKind } from "@cairn/format";

export type PackageManager = "npm" | "pnpm" | "yarn" | "uv" | "pip";
export type Runner = "vitest" | "jest" | "pytest";

export interface CheckPlan {
  /** The command as captured. */
  command: string;
  /** The same command, asked to also write a report of each test. Equal to `command` if that is not possible. */
  instrumented: string;
  env: Record<string, string>;
  runner: Runner | null;
  kind: CheckKind;
  /** The package.json scripts the command goes through. */
  scripts: string[];
}

const SCRIPT_CALL = /^(?:(?:npm|pnpm|yarn|bun)\s+(?:run(?:-script)?\s+)?)([\w:.@/-]+)(?=\s|$)/;
const NOT_SCRIPTS = new Set(["install", "ci", "i", "add", "exec", "dlx", "run", "run-script", "pack", "publish", "rebuild", "node", "workspace", "workspaces"]);

/** Splits on the shell operators between commands, leaving quoted text alone. */
export function splitCommands(command: string): string[] {
  const parts: string[] = [];
  let current = "";
  let quote = "";
  for (let i = 0; i < command.length; i++) {
    const char = command[i]!;
    if (quote) {
      if (char === quote) quote = "";
      current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      current += char;
    } else if (char === ";" || char === "|" || char === "&" || char === "\n") {
      parts.push(current);
      current = "";
      if (command[i + 1] === char) i++;
    } else current += char;
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** Drops leading settings such as CI=1 and wrappers such as npx. */
function bare(command: string): string {
  let text = command.trim();
  for (let last = ""; last !== text; ) {
    last = text;
    text = text
      .replace(/^(?:cross-env|env|dotenv|time|exec|command)\s+(?:--\s+)?/, "")
      .replace(/^[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)\s+/, "")
      .replace(/^(?:npx|pnpx|bunx|pnpm\s+exec|pnpm\s+dlx|yarn\s+exec|npm\s+exec(?:\s+--)?|uv\s+run|poetry\s+run|hatch\s+run|pdm\s+run)\s+(?:(?:-y|--yes|--no-install|--no|--frozen|--no-sync|--offline|--)\s+)*/, "")
      .replace(/^(?:\.\/)?node_modules\/\.bin\//, "")
      .replace(/^python[\d.]*\s+-m\s+/, "");
  }
  return text;
}

function scriptName(command: string, scripts: Record<string, string>): string | null {
  const name = SCRIPT_CALL.exec(bare(command))?.[1];
  if (!name) return null;
  const real = name === "t" || name === "tst" ? "test" : name;
  return !NOT_SCRIPTS.has(real) && Object.hasOwn(scripts, real) ? real : null;
}

interface Expansion {
  leaves: string[];
  scripts: string[];
}

/** Follows package.json scripts down to the programs that really run. */
export function expand(command: string, scripts: Record<string, string>, seen: string[] = []): Expansion {
  const result: Expansion = { leaves: [], scripts: [] };
  for (const part of splitCommands(command)) {
    const name = scriptName(part, scripts);
    if (!name || seen.includes(name)) {
      result.leaves.push(bare(part));
      continue;
    }
    for (const step of [`pre${name}`, name, `post${name}`]) {
      if (!Object.hasOwn(scripts, step)) continue;
      const inner = expand(scripts[step]!, scripts, [...seen, name]);
      result.leaves.push(...inner.leaves);
      result.scripts.push(step, ...inner.scripts);
    }
  }
  result.scripts = [...new Set(result.scripts)];
  return result;
}

const KINDS: ReadonlyArray<readonly [CheckKind, RegExp]> = [
  ["test", /^(?:vitest|jest|mocha|ava|tap|jasmine|pytest|py\.test|unittest|nose2|tox|nox|playwright\s+test|node\s+(?:\S+\s+)*--test|tsx\s+(?:\S+\s+)*--test|bun\s+test|deno\s+test|react-scripts\s+test|(?:\S+\s+)?manage\.py\s+test)(?=\s|$)/],
  ["types", /^(?:tsc|vue-tsc|tsgo|mypy|pyright|basedpyright|ty|attw)(?=\s|$)/],
  ["lint", /^(?:eslint|biome|oxlint|prettier|ruff|flake8|pylint|black|stylelint|knip|xo|standard)(?=\s|$)/],
  ["build", /^(?:vite\s+build|next\s+build|tsup|rollup|webpack|esbuild|turbo\s+(?:run\s+)?build|tsdown|unbuild|python\s+-m\s+build)(?=\s|$)/],
];

/** Adds arguments to the program at the end of a command, through any npm scripts in between. */
function append(command: string, extra: string, scripts: Record<string, string>, depth = 0): string | null {
  const last = splitCommands(command).at(-1);
  if (!last || depth > 5) return null;
  const name = scriptName(last, scripts);
  if (!name) return `${command} ${extra}`;
  if (Object.hasOwn(scripts, `post${name}`)) return null;
  const inner = append(scripts[name]!, extra, scripts, depth + 1);
  if (inner === null) return null;
  const passed = inner.slice(scripts[name]!.length + 1);
  // npm needs -- before arguments meant for the script. pnpm and yarn pass them on as they are.
  const separator = /^npm\s/.test(bare(last)) && !/\s--(?:\s|$)/.test(last) ? "-- " : "";
  return `${command} ${separator}${passed}`;
}

export function planCheck(command: string, scripts: Record<string, string>, reportFile: string): CheckPlan {
  const { leaves, scripts: used } = expand(command, scripts);
  const kind = KINDS.find(([, pattern]) => leaves.some((leaf) => pattern.test(leaf)))?.[0] ?? "other";
  const plan: CheckPlan = { command, instrumented: command, env: {}, runner: null, kind, scripts: used };

  if (leaves.some((leaf) => /^(?:pytest|py\.test|tox|nox)(?=\s|$)/.test(leaf))) {
    // pytest reads its own variable, so this works through any wrapper and leaves the command as it is.
    return { ...plan, runner: "pytest", env: { PYTEST_ADDOPTS: `--junitxml=${reportFile} -o junit_family=xunit1` } };
  }
  const last = leaves.at(-1) ?? "";
  const hasOwnReport = /--(?:reporter|outputFile|json)\b/.test(last);
  if (/^vitest(?=\s|$)/.test(last) && !hasOwnReport && !/^vitest\s+(?:bench|list|typecheck)/.test(last)) {
    const instrumented = append(command, `--reporter=default --reporter=json --outputFile.json=${reportFile}`, scripts);
    if (instrumented) return { ...plan, runner: "vitest", instrumented };
  }
  if (/^jest(?=\s|$)/.test(last) && !hasOwnReport) {
    const instrumented = append(command, `--json --outputFile=${reportFile}`, scripts);
    if (instrumented) return { ...plan, runner: "jest", instrumented };
  }
  return plan;
}
