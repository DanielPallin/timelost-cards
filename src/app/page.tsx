import Link from "next/link";
import { connection } from "next/server";
import { ProductCard } from "@/components/ProductCard";
import { getFeaturedProducts } from "@/lib/products";
import type { Product } from "@/types/shopify";

const steps = [
  {
    title: "Choose a theme",
    text: "Greek, Nordic, Egyptian, Mesopotamian, Japanese, Celtic, Aztec and more. Every theme pack is its own corner of history and myth.",
  },
  {
    title: "Open a pack",
    text: "Theme packs hold 10 cards from one theme. Booster packs mix three themes, three cards from each, plus one random card.",
  },
  {
    title: "Collect by rarity",
    text: "Every card belongs to one of six rarity tiers. Build a collection, then hunt for the rarest.",
  },
];

const tiers = [
  { name: "Common", cls: "rarity-common", text: "The foundation of every collection." },
  { name: "Uncommon", cls: "rarity-uncommon", text: "A little harder to find." },
  { name: "Rare", cls: "rarity-rare", text: "Prized by collectors." },
  { name: "Epic", cls: "rarity-epic", text: "Striking, and seldom seen." },
  { name: "Legendary", cls: "rarity-legendary", text: "Golden-framed legends." },
  { name: "Ancient", cls: "rarity-ancient", text: "The rarest tier. Oxblood red with a golden gleam." },
];

export default async function HomePage() {
  // Wait for a real request, so the build never calls Shopify.
  await connection();

  let featured: Product[] = [];
  let featuredFailed = false;
  try {
    featured = await getFeaturedProducts();
  } catch {
    featuredFailed = true;
  }

  return (
    <main>
      <section className="mx-auto max-w-6xl px-6 pt-20 pb-16 text-center sm:pt-28">
        <p className="eyebrow">Collectible lore &middot; Gods, beasts &amp; legends</p>
        <h1 className="mt-5 font-display text-5xl font-semibold tracking-tight text-ink sm:text-7xl">
          Time-lost <span className="text-crimson-400">Cards</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-ink-muted">
          Timelost Cards is a store for collectible cards of ancient gods, mythical beasts and
          historical legends. Open a pack, uncover what time forgot, and chase the rarest cards
          in the vault.
        </p>
        <div className="mt-9 flex flex-wrap justify-center gap-4">
          <Link href="/store" className="btn btn-primary">
            Browse the store
          </Link>
          <a href="#how-it-works" className="btn btn-ghost">
            How it works
          </a>
        </div>
      </section>

      <div className="divider-ornament mx-auto mb-14 max-w-6xl px-6" aria-hidden="true">
        <span>&#9670;</span>
      </div>

      <section aria-labelledby="featured-heading" className="mx-auto max-w-6xl px-6">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Featured</p>
            <h2 id="featured-heading" className="mt-3 font-display text-4xl font-semibold text-ink">
              From the vault
            </h2>
            <p className="mt-2 max-w-xl text-sm text-ink-muted">
              Start with a pack, or give the gift of choice with a gift card.
            </p>
          </div>
          <Link
            href="/store"
            className="text-sm text-crimson-300 underline-offset-4 transition-colors hover:text-crimson-200 hover:underline"
          >
            View all products &rarr;
          </Link>
        </div>

        {featured.length === 0 ? (
          <div className="rounded-card border border-dashed border-line-strong px-6 py-14 text-center">
            <p className="font-display text-2xl text-ink">
              {featuredFailed ? "The vault is closed for a moment" : "Nothing featured yet"}
            </p>
            <p className="mt-2 text-sm text-ink-muted">
              {featuredFailed
                ? "We could not load the products. Please try again shortly."
                : "Check the store for everything we have."}
            </p>
            <Link href="/store" className="btn btn-ghost mt-6">
              Go to the store
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="digital-heading" className="mx-auto mt-24 max-w-6xl px-6">
        <div className="relative overflow-hidden rounded-card border border-gold-500/40 bg-gradient-to-br from-oxblood-900 via-surface to-void px-6 py-12 sm:px-12">
          <div
            className="pointer-events-none absolute -top-24 -right-24 size-80 rounded-full bg-gold-400/10 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative grid items-center gap-10 md:grid-cols-[1.5fr_1fr]">
            <div>
              <p className="eyebrow">Digital companion</p>
              <h2
                id="digital-heading"
                className="mt-3 font-display text-4xl font-semibold text-ink sm:text-5xl"
              >
                Test the game digitally and <span className="text-gold-300">build test-decks</span>
              </h2>
              <p className="mt-4 max-w-xl text-ink-muted">
                Take your cards online. Browse the full library, keep track of what you own and try
                out deck ideas, no pack required.
              </p>
              <ul className="mt-6 flex flex-wrap gap-2 text-xs text-ink-muted">
                {["Full card library", "Collection tracker", "Test decks"].map((label) => (
                  <li key={label} className="rounded-full border border-line-strong bg-surface/60 px-3 py-1">
                    {label}
                  </li>
                ))}
              </ul>
              <a
                href="https://time-lost-sagas.vercel.app"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary mt-8"
              >
                Enter the digital game <span aria-hidden="true">&#8599;</span>
                <span className="sr-only">(opens in a new tab)</span>
              </a>
              <p className="mt-3 text-xs text-ink-dim">time-lost-sagas.vercel.app</p>
            </div>

            <div className="group hidden justify-center md:flex" aria-hidden="true">
              <div className="relative h-56 w-40">
                <div className="absolute inset-0 -translate-x-10 -rotate-12 rounded-xl border border-gold-500/50 bg-gradient-to-b from-oxblood-700 to-oxblood-900 shadow-xl motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:-translate-x-14 motion-safe:group-hover:-rotate-[16deg]" />
                <div className="absolute inset-0 translate-x-10 rotate-12 rounded-xl border border-gold-500/50 bg-gradient-to-b from-oxblood-700 to-oxblood-900 shadow-xl motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:translate-x-14 motion-safe:group-hover:rotate-[16deg]" />
                <div className="absolute inset-0 flex items-center justify-center rounded-xl border border-gold-400 bg-gradient-to-b from-oxblood-500 to-oxblood-900 shadow-2xl motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:-translate-y-2">
                  <span className="font-display text-5xl text-gold-300">&#9670;</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section
        id="how-it-works"
        aria-labelledby="how-heading"
        className="mx-auto mt-24 max-w-6xl scroll-mt-24 px-6"
      >
        <p className="eyebrow">How it works</p>
        <h2 id="how-heading" className="mt-3 font-display text-4xl font-semibold text-ink">
          Three steps to a collection
        </h2>
        <ol className="mt-10 grid gap-6 md:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title} className="rounded-card border border-line bg-surface p-6">
              <span className="font-display text-4xl text-crimson-400" aria-hidden="true">
                {index + 1}
              </span>
              <h3 className="mt-3 font-display text-2xl font-semibold text-ink">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section
        aria-labelledby="rarity-heading"
        className="mx-auto mt-24 max-w-6xl px-6"
      >
        <p className="eyebrow">Rarity</p>
        <h2 id="rarity-heading" className="mt-3 font-display text-4xl font-semibold text-ink">
          Six tiers, one hunt
        </h2>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tiers.map((tier) => (
            <li
              key={tier.name}
              className={`${tier.cls} rounded-card border border-line border-l-4 bg-surface p-5`}
              style={{
                borderLeftColor:
                  tier.name === "Ancient" ? "var(--color-gold-400)" : "var(--rarity)",
              }}
            >
              <span className={`rarity-badge ${tier.cls}`}>{tier.name}</span>
              <p className="mt-3 text-sm text-ink-muted">{tier.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto mt-24 max-w-6xl px-6">
        <div className="glass rounded-card px-6 py-14 text-center">
          <h2 className="font-display text-4xl font-semibold text-ink">
            Ready to open your first pack?
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-ink-muted">
            The vault is open. Pick a theme and see what comes out of it.
          </p>
          <Link href="/store" className="btn btn-primary mt-8">
            Browse the store
          </Link>
        </div>
      </section>
    </main>
  );
}
