import type { Metadata } from "next";
import { connection } from "next/server";
import { BatchTable } from "@/components/BatchTable";
import { getAdminCatalog } from "@/lib/admin-products";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Admin Control Panel",
  robots: { index: false, follow: false },
};

export default async function AdminControlPanelPage() {
  // Wait for a real request, so the build never tries to call Shopify.
  await connection();

  // Only a signed-in admin gets past this line. (The proxy already redirects
  // visitors without a session; this is the check that actually protects.)
  await requireAdmin("/admin");

  let catalog: Awaited<ReturnType<typeof getAdminCatalog>> | null = null;
  let errorMessage: string | null = null;
  try {
    catalog = await getAdminCatalog();
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : "Unknown error";
  }

  const products = catalog?.products ?? [];
  const counts = {
    total: products.length,
    active: products.filter((p) => p.status === "ACTIVE").length,
    draft: products.filter((p) => p.status === "DRAFT").length,
    archived: products.filter((p) => p.status === "ARCHIVED").length,
  };

  return (
    <main className="mx-auto max-w-6xl px-6 py-14">
      <header className="mb-10">
        <p className="eyebrow">Admin</p>
        <h1 className="mt-3 font-display text-5xl font-semibold tracking-tight text-ink">
          Admin Control Panel
        </h1>
        <p className="mt-4 max-w-2xl text-ink-muted">
          Every product in the store, straight from Shopify. Tick the products you want to change,
          then preview a price change before anything is applied.
        </p>
      </header>

      {errorMessage || !catalog ? (
        <div role="alert" className="rounded-card border border-crimson-700 bg-crimson-950 px-6 py-8">
          <p className="font-display text-2xl text-ink">Could not load products from Shopify</p>
          <p className="mt-2 text-sm text-ink-muted">
            Check the SHOPIFY_* values in .env.local and that the dev server was restarted.
          </p>
          {process.env.NODE_ENV === "development" && errorMessage ? (
            <pre className="mt-4 overflow-x-auto whitespace-pre-wrap text-xs text-crimson-300">
              {errorMessage}
            </pre>
          ) : null}
        </div>
      ) : (
        <>
          <dl className="mb-6 flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <div className="flex gap-2">
              <dt className="text-ink-dim">Products</dt>
              <dd className="text-ink">{counts.total}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-ink-dim">Active</dt>
              <dd className="text-ink">{counts.active}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-ink-dim">Draft</dt>
              <dd className="text-ink">{counts.draft}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-ink-dim">Archived</dt>
              <dd className="text-ink">{counts.archived}</dd>
            </div>
          </dl>

          {catalog.truncated ? (
            <p className="mb-4 text-sm text-gold-400">
              Showing the first {products.length} products only.
            </p>
          ) : null}

          {products.length === 0 ? (
            <div className="rounded-card border border-dashed border-line-strong px-6 py-16 text-center">
              <p className="font-display text-2xl text-ink">No products yet</p>
              <p className="mt-2 text-sm text-ink-muted">Add products in the Shopify admin first.</p>
            </div>
          ) : (
            <BatchTable products={products} currencyCode={catalog.currencyCode} />
          )}
        </>
      )}
    </main>
  );
}
