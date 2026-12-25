/** True when `next` may break a user of `current`: a new major, or a new minor below 1.0. */
export function isBreaking(current: string, next: string): boolean {
  const parse = (v: string) => /^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(v)?.slice(1).map((n) => Number(n ?? 0));
  const a = parse(current);
  const b = parse(next);
  if (!a || !b) return false; // prereleases and odd versions are not filed
  if (b[0] !== a[0]) return b[0]! > a[0]!;
  return b[0] === 0 && b[1]! > a[1]!;
}

/** The versions uv.lock pins, by package name. */
export function uvPins(lock: string): Map<string, string> {
  return new Map([...lock.matchAll(/^\[\[package\]\]\nname = "([^"]+)"\nversion = "([^"]+)"/gm)].map((m) => [m[1]!, m[2]!]));
}

/** Direct dependency names of the test groups and the project itself, from pyproject.toml. */
export function pythonDirect(project: string): string[] {
  const names = [...project.matchAll(/^\s*"([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*(?:[<>=!~;][^"]*)?",?\s*$/gm)];
  return [...new Set(names.map((m) => m[1]!.toLowerCase().replace(/[._]+/g, "-")))];
}
