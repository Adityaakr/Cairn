"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { NAV } from "@/lib/site";

function Links() {
  const path = usePathname();
  return NAV.map((n) => (
    <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}>
      {n.label}
    </Link>
  ));
}

export function Nav() {
  const path = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page closes the menu
  useEffect(() => {
    menu.current?.removeAttribute("open");
  }, [path]);
  return (
    <>
      <nav className="nav" aria-label="Main">
        <Links />
      </nav>
      <Link className="btn" href="/docs#install">
        Install the plugin
      </Link>
      <details className="menu" ref={menu}>
        <summary>Menu</summary>
        <nav aria-label="Main, small screens">
          <Links />
          <Link href="/docs#install">Install the plugin</Link>
        </nav>
      </details>
    </>
  );
}
