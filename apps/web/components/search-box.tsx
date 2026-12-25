"use client";

import { useEffect, useRef } from "react";

/** A plain GET form, so a search is a link. Enter searches, and a pasted error keeps its lines. */
export function SearchBox({ q, status, language }: { q: string; status?: string; language?: string }) {
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (box.current && box.current.value !== q) box.current.value = q;
  }, [q]);
  return (
    <form className="search" action="/search" ref={form}>
      <label className="sr" htmlFor="q">
        Search the records
      </label>
      <textarea
        id="q"
        name="q"
        ref={box}
        rows={1}
        maxLength={4000}
        spellCheck={false}
        defaultValue={q}
        placeholder="Paste an error or a command"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            form.current?.requestSubmit();
          }
        }}
      />
      {status && <input type="hidden" name="status" value={status} />}
      {language && <input type="hidden" name="language" value={language} />}
      <button className="btn" type="submit">
        Search
      </button>
    </form>
  );
}
