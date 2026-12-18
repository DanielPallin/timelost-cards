import type { Metadata } from "next";
import { connection } from "next/server";
import { ProductCard } from "@/components/ProductCard";
import { getActiveProducts } from "@/lib/products";
import type { Product } from "@/types/shopify";

export const metadata: Metadata = {
  title: "Store",
  description: "Every card pack and gift card in the Timelost Cards vault.",
};

export default async function StorePage() {
  // Wait for a real request, so the build never calls Shopify.
  await connection();

  let products: Product[] = [];
  let failed = false;
  try {
    products = await getActiveProducts();
  } catch {
    failed = true;
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-14">
      <header className="mb-12">
        <p className="eyebrow">The vault</p>
        <h1 className="mt-3 font-display text-5xl font-semibold tracking-tight text-ink">Store</h1>
        <p className="mt-4 max-w-2xl text-ink-muted">
          Every card pack and gift card we have. Pick a theme and open something that time forgot.
        </p>
      </header>

      <section aria-labelledby="products-heading">
        <div className="mb-8 flex items-end justify-between gap-4">
          <h2 id="products-heading" className="font-display text-3xl font-semibold text-ink">
            All products
          </h2>
          <p className="text-sm text-ink-dim">
            {failed ? "" : `${products.length} ${products.length === 1 ? "product" : "products"}`}
          </p>
        </div>

        {products.length === 0 ? (
          <div className="rounded-card border border-dashed border-line-strong px-6 py-16 text-center">
            <p className="font-display text-2xl text-ink">
              {failed ? "The vault is closed for a moment" : "The vault is empty"}
            </p>
            <p className="mt-2 text-sm text-ink-muted">
              {failed
                ? "We could not load the products. Please try again shortly."
                : "Nothing is available right now. Check back soon."}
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
