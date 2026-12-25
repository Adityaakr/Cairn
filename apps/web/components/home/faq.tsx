"use client";

import { useState } from "react";

export function Faq({ items }: { items: [question: string, answer: string][] }) {
  const [at, setAt] = useState<number | null>(0);
  return (
    <div className="faq-list" data-r>
      {items.map(([q, a], i) => {
        const on = at === i;
        return (
          <div key={q} className="faq-item" data-on={on ? "" : undefined}>
            <h3>
              <button type="button" aria-expanded={on} aria-controls={`faq-${i}`} onClick={() => setAt(on ? null : i)}>
                {q}
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M11 12H0m24 0H13" />
                  <path className="up" d="M12 11V0m0 24V13" />
                </svg>
              </button>
            </h3>
            <div className="faq-a" id={`faq-${i}`} role="region" aria-label={q} inert={!on}>
              <div>
                <p>{a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
