"use client";

import { useEffect, useRef, useState } from "react";
import { Down, Plus, Send } from "./icons";

const EXAMPLE = "TypeError: option sameSite is invalid: Lax";
const LANGUAGES = { "": "Any language", typescript: "TypeScript", python: "Python" };

/** A plain GET form, so a search is a link. Enter searches, and a pasted error keeps its lines. */
export function SearchBox({ q, status, language }: { q: string; status?: string; language?: string }) {
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [lang, setLang] = useState(language ?? "");
  useEffect(() => {
    if (box.current && box.current.value !== q) box.current.value = q;
  }, [q]);
  useEffect(() => setLang(language ?? ""), [language]);
  return (
    <form className="search" action="/search" ref={form}>
      <div className="ask-frame">
        <label className="sr" htmlFor="q">
          Search the records
        </label>
        <textarea
          id="q"
          name="q"
          ref={box}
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
        <div className="ask-foot">
          <button
            type="button"
            className="ask-plus"
            aria-label="Try an example error"
            title="Try an example error"
            onClick={() => {
              box.current!.value = EXAMPLE;
              box.current!.focus();
            }}
          >
            <Plus />
          </button>
          <label className="ask-chip ask-pick">
            {LANGUAGES[lang as keyof typeof LANGUAGES] ?? lang} <Down />
            <select aria-label="Language" name={lang ? "language" : undefined} value={lang} onChange={(e) => setLang(e.target.value)}>
              {Object.entries(LANGUAGES).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button className="ask-send" type="submit" aria-label="Search">
            <Send />
          </button>
        </div>
      </div>
      {status && <input type="hidden" name="status" value={status} />}
    </form>
  );
}
