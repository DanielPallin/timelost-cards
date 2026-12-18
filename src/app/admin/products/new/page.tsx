import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ProductCreateForm } from "@/components/ProductCreateForm";
import { getProductTypes } from "@/lib/admin-products";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Add product",
  robots: { index: false, follow: false },
};

// Server actions on this page may call Shopify many times (up to 100 products per batch).
export const maxDuration = 60;

export default async function NewProductPage() {
  // Wait for a real request, so the build never calls Shopify.
  await connection();

  await requireAdmin("/admin/products/new");
  const productTypes = await getProductTypes();

  return (
    <main className="mx-auto max-w-3xl px-6 py-14">
      <Link
        href="/admin"
        className="text-sm text-ink-muted underline-offset-4 hover:text-crimson-300 hover:underline"
      >
        ← Admin Control Panel
      </Link>

      <header className="mb-10 mt-6">
        <p className="eyebrow">Admin</p>
        <h1 className="mt-3 font-display text-5xl font-semibold tracking-tight text-ink">Add product</h1>
        <p className="mt-4 max-w-2xl text-ink-muted">
          The product is created in Shopify and written to the log. It starts as a Draft, so nothing is shown in the
          store until it has its price and the status you chose.
        </p>
      </header>

      <ProductCreateForm knownCategories={productTypes} />
    </main>
  );
}
