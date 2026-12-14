import Image from "next/image";
import Link from "next/link";
import type { Product } from "@/types/shopify";

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const image = product.featuredMedia?.preview?.image;
  const price = product.priceRangeV2.minVariantPrice;
  const formattedPrice = new Intl.NumberFormat("en", {
    style: "currency",
    currency: price.currencyCode,
  }).format(Number(price.amount));

  return (
    <Link
      href={`/products/${product.handle}`}
      className="card-frame group flex flex-col overflow-hidden"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-void">
        {image ? (
          <Image
            src={image.url}
            alt={image.altText || product.title}
            fill
            sizes="(min-width: 1152px) 352px, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition duration-500 ease-out group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-linear-to-br from-crimson-900 via-surface to-void">
            <span aria-hidden="true" className="font-display text-5xl text-crimson-700">
              &#9670;
            </span>
            <span className="sr-only">No image</span>
          </div>
        )}
        {/* Soft fade so the image melts into the card body */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-t from-surface to-transparent"
        />
      </div>

      <div className="flex flex-1 flex-col p-5">
        {product.tags.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {product.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="chip">
                {tag}
              </span>
            ))}
          </div>
        )}

        <h2 className="font-display text-2xl leading-tight font-semibold text-ink transition-colors group-hover:text-crimson-300">
          {product.title}
        </h2>

        <div className="mt-auto flex items-center justify-between pt-4">
          <p className="font-semibold text-ink">{formattedPrice}</p>
          <span
            aria-hidden="true"
            className="text-crimson-400 transition-transform duration-300 group-hover:translate-x-1"
          >
            &rarr;
          </span>
        </div>
      </div>
    </Link>
  );
}
