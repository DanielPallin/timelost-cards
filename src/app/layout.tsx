import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Inter } from "next/font/google";
import Link from "next/link";
import "./globals.css";

// The font CSS variables must sit on <html>. globals.css maps them to the
// `font-display` (headings, logo) and `font-sans` (body) utilities.
const displayFont = Cormorant_Garamond({
  subsets: ["latin"],
  variable: "--font-display-src",
  display: "swap",
});

const bodyFont = Inter({
  subsets: ["latin"],
  variable: "--font-body-src",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Timelost Cards",
    template: "%s | Timelost Cards",
  },
  description: "Collectible cards of historical & mythical legends and lore.",
};

export const viewport: Viewport = {
  themeColor: "#0a0607",
  colorScheme: "dark",
};

const rarities = [
  { name: "Common", dot: "bg-rarity-common" },
  { name: "Uncommon", dot: "bg-rarity-uncommon" },
  { name: "Rare", dot: "bg-rarity-rare" },
  { name: "Epic", dot: "bg-rarity-epic" },
  { name: "Legendary", dot: "bg-rarity-legendary" },
  { name: "Ancient", dot: "bg-oxblood-500 ring-1 ring-gold-400" },
];

function Wordmark({ className }: { className: string }) {
  return (
    <span className={`font-display font-semibold tracking-[0.18em] whitespace-nowrap text-ink ${className}`}>
      TIME<span className="text-crimson-400">LOST</span> CARDS
    </span>
  );
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${displayFont.variable} ${bodyFont.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#content"
          className="btn btn-primary sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[70]"
        >
          Skip to content
        </a>

        <header className="glass sticky top-0 z-50">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
            <Link href="/" aria-label="Timelost Cards - home">
              <Wordmark className="text-xl sm:text-2xl" />
            </Link>

            <nav aria-label="Main" className="flex items-center gap-7 text-sm">
              <Link href="/" className="text-ink-muted transition-colors hover:text-ink">
                Store
              </Link>
              {/* Admin tools: desktop only. Hide behind login once auth exists (Supabase phase). */}
              <div className="hidden items-center gap-7 sm:flex">
                <span className="h-4 w-px bg-line-strong" aria-hidden="true" />
                <Link href="/admin/batch" className="text-ink-muted transition-colors hover:text-ink">
                  Batch Admin
                </Link>
                <Link href="/logs" className="text-ink-muted transition-colors hover:text-ink">
                  Logs
                </Link>
              </div>
            </nav>
          </div>
        </header>

        <div id="content" className="flex-1">
          {children}
        </div>

        <footer className="mt-24 border-t border-line">
          <div className="mx-auto max-w-6xl px-6 py-12">
            <div className="grid gap-10 sm:grid-cols-2">
              <div>
                <Wordmark className="text-2xl" />
                <p className="mt-3 max-w-sm text-sm text-ink-muted">
                  Collectible cards of historical &amp; mythical legends and lore.
                </p>
              </div>
              <div>
                <p className="eyebrow">Rarity tiers</p>
                <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm text-ink-muted sm:grid-cols-3">
                  {rarities.map((r) => (
                    <li key={r.name} className="flex items-center gap-2">
                      <span className={`size-2.5 rounded-full ${r.dot}`} aria-hidden="true" />
                      {r.name}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="mt-10 border-t border-line pt-6 text-xs text-ink-dim">
              &copy; 2026 Timelost Cards
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
