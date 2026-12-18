import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Inter } from "next/font/google";
import Link from "next/link";
import { signOut } from "@/app/login/actions";
import { GtmNoScript, GtmScript } from "@/components/GoogleTagManager";
import { getAdminUser } from "@/lib/auth";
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

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Null for everyone except a signed-in admin. Decides whether the admin bar shows.
  const admin = await getAdminUser();

  return (
    <html lang="en" className={`${displayFont.variable} ${bodyFont.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <GtmNoScript />
        <GtmScript />
        <a
          href="#content"
          className="btn btn-primary sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[70]"
        >
          Skip to content
        </a>

        <header className="glass sticky top-0 z-50">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 max-[340px]:px-3 sm:px-6">
            <Link href="/" aria-label="Timelost Cards - home">
              <Wordmark className="text-lg sm:text-2xl" />
            </Link>

            <nav aria-label="Main" className="flex items-center gap-3 text-sm max-[340px]:gap-2 sm:gap-7">
              <Link href="/store" className="text-ink-muted transition-colors hover:text-ink">
                Store
              </Link>
              {admin ? null : (
                <Link href="/login" className="btn btn-ghost px-3 py-1.5 whitespace-nowrap">
                  Log in
                </Link>
              )}
            </nav>
          </div>

          {admin ? (
            <div className="border-t border-line bg-crimson-950/70">
              <nav
                aria-label="Admin"
                className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-6 py-2 text-xs"
              >
                <span className="font-medium tracking-[0.18em] text-crimson-300 uppercase">Admin</span>
                <Link href="/admin" className="text-ink-muted transition-colors hover:text-ink">
                  Admin Control Panel
                </Link>
                <Link href="/logs" className="text-ink-muted transition-colors hover:text-ink">
                  Logs
                </Link>
                <div className="ml-auto flex items-center gap-4">
                  <span className="hidden text-ink-dim sm:inline">{admin.email}</span>
                  <form action={signOut}>
                    <button
                      type="submit"
                      className="cursor-pointer text-ink-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
                    >
                      Sign out
                    </button>
                  </form>
                </div>
              </nav>
            </div>
          ) : null}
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
            <div className="mt-10 flex items-center justify-between border-t border-line pt-6 text-xs text-ink-dim">
              <p>&copy; 2026 Timelost Cards</p>
              {admin ? null : (
                <Link href="/login" className="transition-colors hover:text-ink">
                  Admin login
                </Link>
              )}
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
