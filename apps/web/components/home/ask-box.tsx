"use client";

import { useRef } from "react";
import { Down, Plus, Send } from "../icons";

/** The prompt in the closing picture. It is a real search. */
export function AskBox() {
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  return (
    <form ref={form} className="ask-live" action="/search">
      <label className="sr" htmlFor="ask-live">
        Paste the error
      </label>
      <textarea
        id="ask-live"
        ref={box}
        name="q"
        placeholder="Paste the error"
        maxLength={4000}
        spellCheck={false}
        required
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          form.current?.requestSubmit();
        }}
      />
      <div className="ask-foot">
        <button type="button" className="ask-plus" aria-label="Try an example error" title="Try an example error" onClick={() => {
          box.current!.value = "TypeError: option sameSite is invalid: Lax";
          box.current!.focus();
        }}>
          <Plus />
        </button>
        <span className="ask-chip" aria-hidden="true">
          CAIRN 0.1 <Down />
        </span>
        <button type="submit" className="ask-send" aria-label="Search the records">
          <Send />
        </button>
      </div>
    </form>
  );
}
