import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { DeleteProductPanel } from "@/components/DeleteProductPanel";
import { ProductEditForm } from "@/components/ProductEditForm";
import { ProductImagesPanel } from "@/components/ProductImagesPanel";
import { getAdminProduct, getProductMedia, getProductTypes, type AdminProductImage } from "@/lib/admin-products";
import { requireAdmin } from "@/lib/auth";
import { isProductStatus } from "@/lib/product-edit";

export const metadata: Metadata = {
  title: "Edit product",
  robots: { index: false, follow: false },
};

// Server actions on this page may call Shopify many times (up to 100 products per batch).
export const maxDuration = 60;

/** "mystore.myshopify.com" -> link to the same product in the Shopify admin. */
function shopifyAdminUrl(numericId: string): string | null {
  const domain = process.env.SHOPIFY_STORE_DOMAIN ?? "";
  const handle = domain.endsWith(".myshopify.com") ? domain.slice(0, -".myshopify.com".length) : "";
  return /^[a-z0-9-]+$/i.test(handle) ? `https://admin.shopify.com/store/${handle}/products/${numericId}` : null;
}

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  // Wait for a real request, so the build never calls Shopify.
  await connection();

  const { id: numericId } = await params;
  await requireAdmin(/^\d{1,20}$/.test(numericId) ? `/admin/products/${numericId}` : "/admin");
  if (!/^\d{1,20}$/.test(numericId)) notFound();

  let product;
  let productTypes: string[] = [];
  let images: AdminProductImage[] | null = null;
  let errorMessage: string | null = null;
  try {
    [product, productTypes, images] = await Promise.all([
      getAdminProduct(`gid://shopify/Product/${numericId}`),
      getProductTypes(),
      // Editing still works when only the pictures fail to load.
      getProductMedia(`gid://shopify/Product/${numericId}`).catch(() => null),
    ]);
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : "Unknown error";
  }

  if (!errorMessage && (!product || !isProductStatus(product.status))) notFound();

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
        <h1 className="mt-3 font-display text-5xl font-semibold tracking-tight text-ink">Edit product</h1>
        <p className="mt-4 max-w-2xl text-ink-muted">
          Changes are saved straight to Shopify and written to the log.
        </p>
      </header>

      {errorMessage || !product || !isProductStatus(product.status) ? (
        <div role="alert" className="rounded-card border border-crimson-700 bg-crimson-950 px-6 py-8">
          <p className="font-display text-2xl text-ink">Could not load this product from Shopify</p>
          <p className="mt-2 text-sm text-ink-muted">Reload the page, or check the SHOPIFY_* values.</p>
          {process.env.NODE_ENV === "development" && errorMessage ? (
            <pre className="mt-4 overflow-x-auto whitespace-pre-wrap text-xs text-crimson-300">{errorMessage}</pre>
          ) : null}
        </div>
      ) : (
        <>
          <ProductEditForm
            productId={product.id}
            handle={product.handle}
            current={{
              title: product.title,
              productType: product.productType,
              tags: product.tags,
              status: product.status,
            }}
            knownCategories={productTypes}
            shopifyAdminUrl={shopifyAdminUrl(numericId)}
          />
          <ProductImagesPanel productId={product.id} images={images} />
          <DeleteProductPanel productId={product.id} title={product.title} />
        </>
      )}
    </main>
  );
}
