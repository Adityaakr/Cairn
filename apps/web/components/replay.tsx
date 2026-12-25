"use client";

import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Output } from "./output";
import { Mark } from "./ui";

interface Props {
  id: string;
  command: string;
  failure: string;
  failEnd: string;
  passEnd: string;
  passNote: string;
  changeNote: string;
  diff: ReactNode;
}

type Step = 0 | 1 | 2;
const HOLD = [0, 4200, 0];

/** Plays one real record: the check fails, the change goes in, the same check passes. */
export function Replay({ id, command, failure, failEnd, passEnd, passNote, changeNote, diff }: Props) {
  const lines = failure.replace(/\n+$/, "").split("\n");
  const [step, setStep] = useState<Step>(0);
  // Characters typed and lines printed. Infinity is the finished picture, which is what the server sends.
  const [typed, setTyped] = useState(Number.POSITIVE_INFINITY);
  const [printed, setPrinted] = useState(Number.POSITIVE_INFINITY);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);

  const stop = useCallback(() => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
  }, []);

  const show = useCallback(
    (s: Step) => {
      stop();
      setStep(s);
      setTyped(Number.POSITIVE_INFINITY);
      setPrinted(Number.POSITIVE_INFINITY);
    },
    [stop],
  );

  const play = useCallback(() => {
    stop();
    const at = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
    let t = 0;
    const run = (s: Step, count: number) => {
      at(t, () => {
        setStep(s);
        setTyped(0);
        setPrinted(0);
      });
      const pace = Math.min(45, 900 / command.length);
      for (let i = 1; i <= command.length; i++) at(t + 300 + i * pace, () => setTyped(i));
      t += 300 + command.length * pace + 500;
      const gap = Math.min(140, 1600 / Math.max(count, 1));
      for (let i = 1; i <= count; i++) at(t + i * gap, () => setPrinted(i));
      t += count * gap + 250;
      at(t, () => setPrinted(Number.POSITIVE_INFINITY));
      t += 2200;
    };
    run(0, lines.length);
    at(t, () => setStep(1));
    t += HOLD[1]!;
    run(2, 1);
  }, [command, lines.length, stop]);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !box.current) return;
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        seen.disconnect();
        play();
      },
      { threshold: 0.6 },
    );
    seen.observe(box.current);
    return () => {
      seen.disconnect();
      stop();
    };
  }, [play, stop]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: each step starts at its own top
  useEffect(() => {
    view.current?.scrollTo(0, 0);
  }, [step]);

  const steps = [
    { name: "The check fails", note: failEnd, tone: "var(--fail-lit)" },
    { name: "The change", note: changeNote, tone: "#fff" },
    { name: "The same check passes", note: passEnd, tone: "var(--pass-lit)" },
  ];
  const typing = typed < command.length;

  return (
    <div className="replay" ref={box}>
      <div className="replay-steps">
        <div className="replay-tabs" role="tablist" aria-label="One record, played back">
        {steps.map((s, i) => (
          <button key={s.name} type="button" role="tab" id={`step-${i}`} aria-selected={step === i} aria-controls="replay-view" style={{ "--tone": s.tone } as React.CSSProperties} onClick={() => show(i as Step)}>
            <strong>{s.name}</strong>
            <span>{s.note}</span>
          </button>
        ))}
        </div>
        <div className="replay-foot">
          <button type="button" onClick={play}>
            Play it again
          </button>
          <Link href={`/records/${id}`}>Open this record</Link>
        </div>
      </div>
      <div className={`replay-view${step === 1 ? " is-diff" : ""}`} id="replay-view" role="tabpanel" aria-labelledby={`step-${step}`} ref={view} tabIndex={0}>
        {step === 1 ? (
          diff
        ) : (
          <div className="term">
            <span className="prompt">$ </span>
            <span className={`cmd${typing ? " caret" : ""}`}>{command.slice(0, typed)}</span>
            {"\n\n"}
            {!typing && (step === 0 ? <Output text={lines.slice(0, printed).join("\n")} /> : printed > 0 && `${passNote}\n`)}
            {printed === Number.POSITIVE_INFINITY && (
              <span className={`end ${step === 0 ? "fail" : "pass"}`}>
                <span className="mark">
                  <Mark tone={step === 0 ? "fail" : "pass"}>{step === 0 ? failEnd : passEnd}</Mark>
                </span>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
