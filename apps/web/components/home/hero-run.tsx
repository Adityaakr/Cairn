"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { duration } from "@/lib/format";
import { passed, tally } from "@/lib/runs";
import type { Run } from "@/lib/types";
import { Down, Note, Page, Plus, Send } from "../icons";
import { Mark } from "../ui";

interface Props {
  id: string;
  title: string;
  repo: string;
  command: string;
  tags: string[];
  runs: { old: Run[]; fresh: Run[] };
}

/** The window in the hero. The switch reruns one real record: red twice, then green twice. */
export function HeroRun({ id, title, repo, command, tags, runs }: Props) {
  const all = [...runs.old, ...runs.fresh];
  // The server sends the finished picture, so it is there without any script.
  const [on, setOn] = useState(true);
  const [shown, setShown] = useState(all.length);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const stop = useCallback(() => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
  }, []);
  const play = useCallback(
    (wait: number) => {
      stop();
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(all.length);
      setShown(0);
      timers.current = all.map((_, i) => setTimeout(() => setShown(i + 1), wait + i * 620 + (i >= runs.old.length ? 380 : 0)));
    },
    [all.length, runs.old.length, stop],
  );
  useEffect(() => {
    play(2300);
    return stop;
  }, [play, stop]);

  const flip = () => {
    if (on) stop();
    else play(350);
    setOn(!on);
  };
  const side = (name: string, list: Run[], from: number) => (
    <div className="hr-side">
      <p>{name}</p>
      <ul>
        {list.map((r, i) => {
          const done = shown > from + i;
          return (
            <li key={r.attempt} data-done={done ? "" : undefined}>
              {done ? <Mark tone={passed(r) ? "pass" : "fail"}>{tally(r)}</Mark> : <span className="hr-wait">Running</span>}
              <span>{done ? duration(r.durationMs) : `run ${r.attempt}`}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <div className="hr">
      <div className="hr-bar">
        <button type="button" role="switch" aria-checked={on} className="hr-switch" onClick={flip}>
          Engine rerun
          <i aria-hidden="true" />
        </button>
        <Link className="hr-icon" href={`/records/${id}#change`} aria-label="Read the change">
          <Note />
        </Link>
        <Link className="hr-icon" href={`/records/${id}`} aria-label="Open this record">
          <Page />
        </Link>
      </div>
      <div className="stage" style={{ "--w": 1063, "--wt": 800, "--wp": 470 } as React.CSSProperties}>
        <div className="stage-in hr-screen">
          <div className="hr-ask">
            <p className="mono">{command}</p>
            <div className="ask-foot" aria-hidden="true">
              <span className="ask-plus">
                <Plus />
              </span>
              <span className="ask-chip">
                CAIRN 0.1 <Down />
              </span>
              <span className="ask-send">
                <Send />
              </span>
            </div>
          </div>
          <ul className="hr-tags">
            {tags.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <div className="hr-panel">
            <p className="hr-title">
              <span>{title}</span>
              <small>{repo}</small>
            </p>
            {on ? (
              <div className="hr-sides">
                {side("Old code", runs.old, 0)}
                {side("New code", runs.fresh, runs.old.length)}
              </div>
            ) : (
              <p className="hr-off">The agent says it works. Nobody has rerun it.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
