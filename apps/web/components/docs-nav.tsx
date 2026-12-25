"use client";

import { useEffect, useState } from "react";
import { Cross } from "./icons";

/** The list of sections, with the one being read lit up. */
export function DocsNav({ sections }: { sections: string[][] }) {
  const [at, setAt] = useState(sections[0]![0]!);
  useEffect(() => {
    const parts = sections.map(([id]) => document.getElementById(id!)).filter((e) => e !== null);
    const look = () => {
      const line = innerHeight * 0.3;
      const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
      const now = end ? parts.at(-1) : parts.findLast((p) => p.getBoundingClientRect().top <= line);
      setAt((now ?? parts[0])!.id);
    };
    look();
    addEventListener("scroll", look, { passive: true });
    return () => removeEventListener("scroll", look);
  }, [sections]);
  return (
    <nav className="docs-nav" aria-label="On this page">
      {sections.map(([id, name]) => (
        <a key={id} href={`#${id}`} aria-current={id === at ? "location" : undefined}>
          <Cross />
          {name}
        </a>
      ))}
    </nav>
  );
}
