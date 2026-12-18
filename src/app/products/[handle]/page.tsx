import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ProductGallery } from "@/components/ProductGallery";
import { ProductPurchasePanel, type PurchaseVariant } from "@/components/ProductPurchasePanel";
import { getProductByHandle, type ProductPageData, type ProductPageVariant } from "@/lib/products";

type Params = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  await connection();
  const { handle } = await params;
  try {
    const product = await getProductByHandle(handle);
    if (!product) return { title: "Product not found" };
    const image = product.media.nodes[0]?.preview?.image;
    const description = product.description.trim().slice(0, 160) || `${product.title} from Timelost Cards.`;
    return {
      title: product.title,
      description,
      openGraph: { title: product.title, description, ...(image ? { images: [{ url: image.url }] } : {}) },
    };
  } catch {
    return { title: "Product" };
  }
}

function purchaseVariant(variant: ProductPageVariant): PurchaseVariant {
  const tracked = variant.inventoryItem?.tracked ?? false;
  const quantity = variant.inventoryQuantity ?? 0;
  const sellsPastZero = variant.inventoryPolicy === "CONTINUE";
  const available = !tracked || quantity > 0 || sellsPastZero;
  const limited = tracked && !sellsPastZero;

  return {
    id: variant.id,
    title: variant.title,
    price: Number(variant.price),
    cartId: variant.id.split("/").pop() ?? variant.id,
    available,
    maxQuantity: limited ? Math.max(quantity, 0) : null,
    stockLabel: !available ? "Sold out" : limited && quantity <= 5 ? `Only ${quantity} left` : "In stock",
  };
}

function cartBaseUrl(): string | null {
  const domain = process.env.SHOPIFY_STORE_DOMAIN ?? "";
  return /^[a-z0-9.-]+(:\d{1,5})?$/i.test(domain) ? `https://${domain}/cart/` : null;
}

function galleryImages(product: ProductPageData) {
  return product.media.nodes.flatMap((media) => {
    const image = media.preview?.image;
    return image
      ? [{ id: media.id, url: image.url, alt: image.altText || media.alt || product.title, width: image.width, height: image.height }]
      : [];
  });
}

export default async function ProductPage({ params }: Params) {
  // Wait for a real request, so the build never calls Shopify.
  await connection();

  const { handle } = await params;
  let product: ProductPageData | null = null;
  try {
    product = await getProductByHandle(handle);
  } catch {
    return (
      <main className="mx-auto max-w-3xl px-6 py-24 text-center">
        <p className="font-display text-3xl text-ink">The vault is closed for a moment</p>
        <p className="mt-3 text-sm text-ink-muted">We could not load this product. Please try again shortly.</p>
        <Link href="/store" className="btn btn-ghost mt-8">
          Back to the store
        </Link>
      </main>
    );
  }
  if (!product) notFound();

  const variants = product.variants.nodes.map(purchaseVariant);

  return (
    <main className="mx-auto max-w-6xl px-6 py-14">
      <Link
        href="/store"
        className="text-sm text-ink-muted underline-offset-4 hover:text-crimson-300 hover:underline"
      >
        ← Back to the store
      </Link>

      <div className="mt-8 grid gap-10 lg:grid-cols-2 lg:gap-16">
        <ProductGallery images={galleryImages(product)} title={product.title} />

        <div>
          {product.tags.length > 0 ? (
            <ul className="mb-4 flex flex-wrap gap-1.5" aria-label="Tags">
              {product.tags.map((tag) => (
                <li key={tag} className="chip">
                  {tag}
                </li>
              ))}
            </ul>
          ) : null}

          <h1 className="font-display text-5xl font-semibold leading-tight tracking-tight text-ink">{product.title}</h1>

          {product.description.trim() ? (
            <p className="mt-5 whitespace-pre-line text-ink-muted">{product.description.trim()}</p>
          ) : null}

          <div className="mt-8 border-t border-line pt-8">
            <ProductPurchasePanel
              productId={product.id}
              title={product.title}
              currency={product.priceRangeV2.minVariantPrice.currencyCode}
              variants={variants}
              cartBase={cartBaseUrl()}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
