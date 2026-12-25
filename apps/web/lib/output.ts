const PASSED = /^\s*(✓|✔|√)\s|^ok \d+|\bPASSED\b\s*(\[\s*\d+%\])?\s*$/;

/** Folds each run of passing tests into a count, so what broke is near the top. Every other line stays as printed. */
export function foldPassing(text: string): string {
  const out: string[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length > 2) out.push(`${/^\s*/.exec(run[0]!)![0]}… ${run.length} passing tests not shown`);
    else out.push(...run);
    run = [];
  };
  for (const line of text.replace(/\n+$/, "").split("\n")) {
    if (PASSED.test(line)) run.push(line);
    else {
      flush();
      out.push(line);
    }
  }
  flush();
  return out.join("\n");
}
