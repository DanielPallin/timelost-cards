import { getActiveProducts } from "@/lib/products";
import { ProductCard } from "@/components/ProductCard";

export default async function HomePage() {
  const products = await getActiveProducts();

  return (
    <main className="mx-auto max-w-6xl px-6 py-14">
      <section className="mb-14 text-center">
        <p className="eyebrow">Collectible lore &middot; Gods, beasts &amp; legends</p>
        <h1 className="mt-4 font-display text-5xl font-semibold tracking-tight text-ink sm:text-7xl">
          Time-lost <span className="text-crimson-400">Cards</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-ink-muted">
          Discover rare cards featuring ancient gods, mythical beasts, and historical legends.
        </p>
        <div className="mt-8 flex justify-center">
          <a href="#packs" className="btn btn-primary">
            Browse packs
          </a>
        </div>
      </section>

      <div className="divider-ornament mb-12" aria-hidden="true">
        <span>&#9670;</span>
      </div>

      <section id="packs" aria-labelledby="packs-heading" className="scroll-mt-24">
        <div className="mb-8 flex items-end justify-between gap-4">
          <h2 id="packs-heading" className="font-display text-3xl font-semibold text-ink">
            Card Packs
          </h2>
          <p className="text-sm text-ink-dim">
            {products.length} {products.length === 1 ? "pack" : "packs"}
          </p>
        </div>

        {products.length === 0 ? (
          <div className="rounded-card border border-dashed border-line-strong px-6 py-16 text-center">
            <p className="font-display text-2xl text-ink">The vault is empty</p>
            <p className="mt-2 text-sm text-ink-muted">
              No packs are available right now. Check back soon.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
