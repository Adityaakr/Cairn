import type { Metadata, Viewport } from "next";
import Image from "next/image";
import Link from "next/link";
import { Fx } from "@/components/fx";
import { DotStrip } from "@/components/halftone";
import { Cross } from "@/components/icons";
import { Nav } from "@/components/nav";
import { Logo, Sep } from "@/components/ui";
import { FOOTER, REPO } from "@/lib/site";
import "./globals.css";
import "./app.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.CAIRN_SITE_URL ?? "http://localhost:3000"),
  title: { default: "Cairn: solved bugs shouldn’t die in a chat", template: "%s | Cairn" },
  description: "Cairn turns solved bugs into tests and fixes that any agent can reuse.",
  openGraph: { siteName: "Cairn", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#0a0d14", colorScheme: "dark" };

function Footer() {
  return (
    <footer className="sec foot">
      <div className="in" style={{ paddingTop: 0 }}>
        <div className="foot-row">
          <div className="foot-brand">
            <Link className="brand" href="/" aria-label="Cairn home">
              <Logo />
              <span>Cairn</span>
            </Link>
            <p>A question is a failing test. An answer makes it pass.</p>
            <p>© 2026 Cairn</p>
            <a className="social" href={REPO} aria-label="Cairn on GitHub">
              <Image src="/logos/github.svg" alt="" width={24} height={24} unoptimized />
            </a>
          </div>
          {FOOTER.map((c) => (
            <div key={c.title}>
              <h2>{c.title}</h2>
              <ul>
                {c.links.map((l) => (
                  <li key={l.label}>
                    {l.href.startsWith("http") ? (
                      <a href={l.href} data-scramble>
                        <Cross />
                        <span>{l.label}</span>
                      </a>
                    ) : (
                      <Link href={l.href} data-scramble>
                        <Cross />
                        <span>{l.label}</span>
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="wordmark" aria-hidden="true">
          <svg viewBox="0 0 1272 292">
            <defs>
              <linearGradient id="word" x1="0" x2="1">
                <stop stopColor="#eacc9c" />
                <stop offset="1" stopColor="#8fd7e4" />
              </linearGradient>
            </defs>
            <text x="636" y="284" textAnchor="middle" textLength="1258" lengthAdjust="spacing" fill="url(#word)" fontFamily="Alpha Lyrae" fontWeight="500" fontSize="392">
              Cairn
            </text>
          </svg>
        </div>
        <Sep />
        <div className="foot-dots">
          <DotStrip angle={22} reach={0.4} />
        </div>
      </div>
    </footer>
  );
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <div className="rail l" aria-hidden="true" />
        <div className="rail r" aria-hidden="true" />
        <Nav />
        <main id="main">{children}</main>
        <Footer />
        <Fx />
      </body>
    </html>
  );
}
