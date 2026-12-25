const BAD = /\b(\w*error|fail(ed|ure|ing)?|exception|traceback|assert\w*|cannot|not found|expected|received|panic)\b|✗|✖|×|^\s*E\s{2,}/i;

/** Terminal output, with the lines that say what broke picked out. */
export function Output({ text }: { text: string }) {
  const lines = text.replace(/\n+$/, "").split("\n");
  return lines.map((line, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: output never reorders
    <span key={i} className={BAD.test(line) ? "bad" : undefined}>
      {line}
      {"\n"}
    </span>
  ));
}
