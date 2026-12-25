"use client";

import { useRef, useState } from "react";

/** A command, or a few lines of them, with a copy button. */
export function Command({ children, label = "Command" }: { children: string; label?: string }) {
  const [said, setSaid] = useState("Copy");
  const code = useRef<HTMLElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(children);
      setSaid("Copied");
    } catch {
      // Without clipboard access, select the text so one keystroke copies it.
      const range = document.createRange();
      range.selectNodeContents(code.current!);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
      setSaid("Selected");
    }
    setTimeout(() => setSaid("Copy"), 1600);
  };
  return (
    <div className="cmdline">
      <code ref={code} tabIndex={0} aria-label={label}>
        {children}
      </code>
      <button type="button" onClick={copy} aria-live="polite">
        {said}
      </button>
    </div>
  );
}
