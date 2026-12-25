"use client";

import Image from "next/image";
import { Fragment, type ReactNode, useEffect, useRef } from "react";

interface Step {
  title: string;
  text: string;
  screen: ReactNode;
}

/** The heading stays put while three windows go by, and the line between them fills as you read. */
export function Steps({ intro, button, steps }: { intro: ReactNode; button: ReactNode; steps: Step[] }) {
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const r = box.current!.getBoundingClientRect();
      const done = (innerHeight * 0.5 - r.top) / r.height;
      bar.current!.style.transform = `scaleY(${Math.min(1, Math.max(0, done))})`;
    };
    const ask = () => {
      frame ||= requestAnimationFrame(measure);
    };
    measure();
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", ask);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", ask);
      removeEventListener("resize", ask);
    };
  }, []);
  return (
    <div className="steps" ref={box}>
      <div className="steps-left dots">
        <div>
          <div className="steps-say" data-r="big">
            {intro}
          </div>
          <div data-r="big" style={{ "--d": "100ms" } as React.CSSProperties}>
            {button}
          </div>
        </div>
      </div>
      <div className="steps-bar" aria-hidden="true">
        <i ref={bar} />
      </div>
      <ol className="steps-right">
        {steps.map((s, i) => (
          <Fragment key={s.title}>
            {i > 0 && <li className="sep" aria-hidden="true" />}
            <li className="step">
              <h3>{s.title}</h3>
              <p>{s.text}</p>
              <div className="step-pic" aria-hidden="true" inert>
                <Image src="/art/mountain-small.webp" alt="" fill sizes="766px" />
                <div className="step-cut" />
                <div className="step-win">
                  <div className="win-bar" />
                  <div className="win-body">{s.screen}</div>
                </div>
              </div>
            </li>
          </Fragment>
        ))}
      </ol>
    </div>
  );
}
