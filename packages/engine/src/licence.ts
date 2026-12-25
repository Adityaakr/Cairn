import { parse as parseToml } from "smol-toml";
import type { Repo } from "./repo.js";

const TEXTS: ReadonlyArray<readonly [string, RegExp]> = [
  ["Apache-2.0", /Apache License\s+Version 2\.0/i],
  ["AGPL-3.0", /GNU AFFERO GENERAL PUBLIC LICENSE\s+Version 3/i],
  ["LGPL-3.0", /GNU LESSER GENERAL PUBLIC LICENSE\s+Version 3/i],
  ["LGPL-2.1", /GNU LESSER GENERAL PUBLIC LICENSE\s+Version 2\.1/i],
  ["GPL-3.0", /GNU GENERAL PUBLIC LICENSE\s+Version 3/i],
  ["GPL-2.0", /GNU GENERAL PUBLIC LICENSE\s+Version 2/i],
  ["MPL-2.0", /Mozilla Public License,? (?:Version|v\.) ?2\.0/i],
  ["ISC", /Permission to use, copy, modify, and(?:\/or)? distribute this software for any\s+purpose/i],
  ["BSD-3-Clause", /Redistribution and use in source and binary forms[\s\S]*Neither the name/i],
  ["BSD-2-Clause", /Redistribution and use in source and binary forms/i],
  ["MIT", /Permission is hereby granted, free of charge, to any person obtaining a copy/i],
  ["Unlicense", /This is free and unencumbered software released into the public domain/i],
];
const SPDX = /^[A-Za-z0-9.+-]+(?: (?:OR|AND|WITH) [A-Za-z0-9.+-]+)*$/;

/** The repo's licence as an SPDX id, or NOASSERTION when it is not clear. */
export async function detectLicence(repo: Repo, tree: string): Promise<string> {
  const files = [...(await repo.entries(tree)).keys()].filter((path) => /^(?:licen[cs]e|copying)(?:[.-][\w.-]+)?$/i.test(path));
  for (const file of files) {
    const text = (await repo.read(tree, file)) ?? "";
    const match = TEXTS.find(([, pattern]) => pattern.test(text));
    if (match) return match[0];
  }
  return declared(await repo.read(tree, "package.json"), await repo.read(tree, "pyproject.toml")) ?? "NOASSERTION";
}

function declared(packageJson: string | null, pyproject: string | null): string | null {
  const values: unknown[] = [];
  try {
    if (packageJson) values.push(JSON.parse(packageJson).license);
    if (pyproject) {
      const project = parseToml(pyproject).project as { license?: unknown } | undefined;
      values.push(project?.license, (project?.license as { text?: unknown } | undefined)?.text);
    }
  } catch {
    // An unreadable manifest declares nothing.
  }
  return values.find((value): value is string => typeof value === "string" && SPDX.test(value) && value !== "UNLICENSED") ?? null;
}
