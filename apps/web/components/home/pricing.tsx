"use client";

import { useState } from "react";
import { Button } from "../ui";

export interface Tier {
  name: string;
  price: [string, string];
  /** The price once the 90 days are over, where it changes. */
  later?: [string, string];
  text: string;
  points: string[];
  button: { href: string; label: string };
  lead?: boolean;
}

export function Pricing({ tiers }: { tiers: Tier[] }) {
  const [later, setLater] = useState(false);
  return (
    <div className="price">
      <div className="price-flip" data-r="big">
        <span data-on={later ? undefined : ""}>Days 1 to 90</span>
        <button type="button" role="switch" aria-checked={later} aria-label="Show prices after day 90" onClick={() => setLater(!later)}>
          <i />
        </button>
        <span data-on={later ? "" : undefined}>After day 90</span>
        <em>Free</em>
      </div>
      <div className="price-cards">
        {tiers.map((t, i) => {
          const [big, small] = (later && t.later) || t.price;
          return (
            <section key={t.name} className={`dots price-card${t.lead ? " lead" : ""}`} data-r style={{ "--d": `${i * 100}ms` } as React.CSSProperties}>
              <div className="price-top">
                <h3 className="pill">{t.name}</h3>
                <p className="price-num" aria-live={t.later ? "polite" : undefined}>
                  <b>{big}</b> {small}
                </p>
                <p>{t.text}</p>
              </div>
              <div className="sep slim" aria-hidden="true" />
              <ul>
                {t.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <Button href={t.button.href} look={t.lead ? "plain" : "white"} wide>
                {t.button.label}
              </Button>
            </section>
          );
        })}
      </div>
    </div>
  );
}
