"use client";

import { type ReactNode, useRef, useState } from "react";

interface Props {
  summary: ReactNode;
  files: { path: string; id: string }[];
  unified: ReactNode;
  split: ReactNode;
}

export function DiffSwitch({ summary, files, unified, split }: Props) {
  const [two, setTwo] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const jump = (index: number) => {
    const target = box.current?.querySelectorAll<HTMLDetailsElement>("details.dfile")[index];
    if (!target) return;
    target.open = true;
    target.style.scrollMarginTop = "5rem";
    target.scrollIntoView({ block: "start" });
    target.querySelector("summary")?.focus({ preventScroll: true });
  };
  return (
    <>
      <div className="diff-bar">
        {summary}
        <div className="toggle">
          <button type="button" aria-pressed={!two} onClick={() => setTwo(false)}>
            Unified
          </button>
          <button type="button" aria-pressed={two} onClick={() => setTwo(true)}>
            Side by side
          </button>
        </div>
      </div>
      {files.length > 0 && (
        <ul className="jump" aria-label="Files in this change">
          {files.map((f, i) => (
            <li key={f.path}>
              <a
                href={`#${f.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  jump(i);
                }}
              >
                {f.path}
              </a>
            </li>
          ))}
        </ul>
      )}
      <div ref={box}>{two ? split : unified}</div>
    </>
  );
}
