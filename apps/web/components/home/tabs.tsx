"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";

export interface Tab {
  title: string;
  text: string;
  href: string;
  /** What the picture is, for someone who cannot see it. */
  alt: string;
  screen: ReactNode;
}

const HOLD = 7000;

/** Five screens of the site. They move on by themselves until somebody takes over. */
export function Tabs({ tabs }: { tabs: Tab[] }) {
  const [at, setAt] = useState(0);
  const [mine, setMine] = useState(false);
  const [hover, setHover] = useState(false);
  const [near, setNear] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const run = !mine && !hover && near;

  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const io = new IntersectionObserver(([e]) => setNear(!still && (e?.isIntersecting ?? false)), { threshold: 0.35 });
    io.observe(box.current!);
    return () => io.disconnect();
  }, []);

  const pick = (i: number) => {
    setMine(true);
    setAt((i + tabs.length) % tabs.length);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + tabs.length) % tabs.length;
    pick(next);
    box.current?.querySelector<HTMLElement>(`#tab-${next}`)?.focus();
  };

  return (
    <div className="tabs" ref={box} onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)} onPointerLeave={() => setHover(false)}>
      <div className="tabs-list dots" role="tablist" aria-label="Views of the site" aria-orientation="vertical" onKeyDown={onKey}>
        {tabs.map((t, i) => (
          <button key={t.title} type="button" role="tab" id={`tab-${i}`} aria-selected={i === at} aria-controls="tab-view" tabIndex={i === at ? 0 : -1} onClick={() => pick(i)}>
            <span className="tab-title">{t.title}</span>
            <span className="tab-more">
              <span>
                <span className="tab-text">{t.text}</span>
                <span className="tab-bar">
                  <i
                    key={`${at}-${run}`}
                    data-run={i === at && run ? "" : undefined}
                    data-full={i === at && mine ? "" : undefined}
                    style={{ animationDuration: `${HOLD}ms` }}
                    onAnimationEnd={() => setAt((at + 1) % tabs.length)}
                  />
                </span>
              </span>
            </span>
          </button>
        ))}
      </div>
      <div className="tabs-view" role="tabpanel" id="tab-view" aria-labelledby={`tab-${at}`}>
        {tabs.map((t, i) => (
          <Link key={t.title} className="win" href={t.href} aria-label={`${t.alt} Open this page.`} data-on={i === at ? "" : undefined} data-past={i < at ? "" : undefined} tabIndex={i === at ? 0 : -1} aria-hidden={i !== at}>
            <div className="win-bar" />
            <div className="win-body" inert>
              {t.screen}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
