"use client";

import { useEffect, useRef, useState } from "react";

/** Types each line, holds it, wipes it and starts the next. Shows the first line whole when motion is off. */
export function Typed({ lines }: { lines: string[] }) {
  const [text, setText] = useState(lines[0]!);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setTimeout>;
    let line = 0;
    let at = 0;
    let back = false;
    let seen = false;
    const tick = () => {
      if (!seen) return;
      const full = lines[line]!;
      at += back ? -1 : 1;
      setText(full.slice(0, at));
      let wait = back ? 50 : 80;
      if (!back && at === full.length) {
        back = true;
        wait = 1500;
      } else if (back && at === 0) {
        back = false;
        line = (line + 1) % lines.length;
        wait = 400;
      }
      timer = setTimeout(tick, wait);
    };
    const io = new IntersectionObserver(([e]) => {
      const now = e?.isIntersecting ?? false;
      if (now === seen) return;
      seen = now;
      clearTimeout(timer);
      if (seen) timer = setTimeout(tick, 300);
    });
    io.observe(ref.current!);
    return () => {
      seen = false;
      io.disconnect();
      clearTimeout(timer);
    };
  }, [lines]);
  return (
    <span className="typed" ref={ref}>
      {text}
      <i />
    </span>
  );
}
