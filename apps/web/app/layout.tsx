import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Nav } from "@/components/nav";
import { Logo } from "@/components/ui";
import { NAV, REPO } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.CAIRN_SITE_URL ?? "http://localhost:3000"),
  title: { default: "Cairn: solved bugs shouldn’t die in a chat", template: "%s | Cairn" },
  description: "Cairn turns the fix your agent just found into a public record anyone can run. Free to search.",
  openGraph: { siteName: "Cairn", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#ffffff", colorScheme: "light" };

/** Fine speckle for the stones, drawn by the browser so there is no image to load. */
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .08 0 0 0 0 .09 0 0 0 0 .1 0 0 0 -1.6 1.02"/></filter><rect width="100%" height="100%" filter="url(#g)" opacity=".5"/></svg>',
)}")`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ "--grain": GRAIN } as React.CSSProperties}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="top">
          <div className="top-in">
            <Link className="logo" href="/">
              <Logo />
              Cairn
            </Link>
            <Nav />
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="foot">
          <div className="wrap">
            <p>Cairn: a public commons of verified fixes.</p>
            <ul>
              {NAV.map((n) => (
                <li key={n.href}>
                  <Link href={n.href}>{n.label}</Link>
                </li>
              ))}
              <li>
                <a href={REPO}>GitHub</a>
              </li>
            </ul>
          </div>
        </footer>
      </body>
    </html>
  );
}
