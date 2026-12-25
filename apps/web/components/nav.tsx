"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NAV } from "@/lib/site";
import { Cross } from "./icons";
import { Button, Logo } from "./ui";

function Links() {
  const path = usePathname();
  return NAV.map((n) => (
    <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined} data-scramble>
      <Cross />
      <span>{n.label}</span>
    </Link>
  ));
}

export function Nav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [away, setAway] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page closes the menu
  useEffect(() => {
    setOpen(false);
    setAway(false);
  }, [path]);

  // Goes away while reading down, and comes back on the way up.
  useEffect(() => {
    let last = scrollY;
    const onScroll = () => {
      const y = scrollY;
      if (Math.abs(y - last) < 6) return;
      setAway(y > last && y > 120);
      last = y;
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="nav" data-away={away && !open ? "" : undefined}>
      <div className="brand">
        <Link className="brand" href="/" aria-label="Cairn home">
          <Logo />
          <span>Cairn</span>
        </Link>
      </div>
      <nav className="nav-links" aria-label="Main">
        <Links />
      </nav>
      <div className="go">
        <Button href="/docs#install" look="white">
          Get started
        </Button>
      </div>
      <button ref={toggle} className="burger" type="button" aria-expanded={open} aria-controls="sheet" aria-label="Menu" onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 26 24" aria-hidden="true">
          <path d="M1 4h24" />
          <path d="M1 12h24" />
          <path d="M1 20h24" />
        </svg>
      </button>
      <nav className="sheet" id="sheet" data-open={open ? "" : undefined} aria-label="Main, small screens">
        <Links />
        <Button href="/docs#install" look="white">
          Get started
        </Button>
      </nav>
    </header>
  );
}
