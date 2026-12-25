"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Arrow } from "../icons";

export interface Verdict {
  id: string;
  says: string;
  who: string;
  role: string;
  pill: string;
  log: string;
}

const HOLD = 9000;

/** What the engine said about real records, one at a time. */
export function Verdicts({ items }: { items: Verdict[] }) {
  const [at, setAt] = useState(0);
  const [hold, setHold] = useState(true);
  const [mine, setMine] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const v = items[at]!;
  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const io = new IntersectionObserver(([e]) => setHold(still || !e?.isIntersecting), { threshold: 0.4 });
    io.observe(box.current!);
    return () => io.disconnect();
  }, []);
  const next = () => setAt((at + 1) % items.length);
  const run = !hold && !mine;
  return (
    <div className="ver" ref={box}>
      <div className="ver-text dots" key={v.id} aria-live={mine ? "polite" : "off"}>
        <blockquote>{v.says}</blockquote>
        <div>
          <p className="ver-who">
            <Link href={`/records/${v.id}`}>{v.who}</Link>
          </p>
          <p className="ver-role">{v.role}</p>
        </div>
        <p className="pill">{v.pill}</p>
      </div>
      <div className="ver-pic" aria-hidden="true">
        <pre key={v.id}>{v.log}</pre>
      </div>
      <button
        type="button"
        className="ver-next"
        onClick={() => {
          setMine(true);
          next();
        }}
      >
        <i key={`${at}-${run}`} data-run={run ? "" : undefined} style={{ animationDuration: `${HOLD}ms` }} onAnimationEnd={next} />
        <span>
          Next <Arrow />
        </span>
      </button>
    </div>
  );
}
