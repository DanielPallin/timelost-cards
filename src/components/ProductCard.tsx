import Image from "next/image";
import Link from "next/link";
import type { Product } from "@/types/shopify";

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const image = product.featuredMedia?.preview?.image;
  const price = product.priceRangeV2.minVariantPrice;

  return (
    <Link
      href={`/products/${product.handle}`}
      className="group overflow-hidden rounded-xl border border-slate-800 bg-slate-900 transition hover:border-amber-400/60"
    >
      <div className="relative aspect-[4/3] w-full bg-slate-800">
        {image ? (
          <Image
            src={image.url}
            alt={image.altText || product.title}
            fill
            className="object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            No image
          </div>
        )}
      </div>

      <div className="p-5">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {product.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-300"
            >
              {tag}
            </span>
          ))}
        </div>

        <h2 className="text-lg font-semibold text-white group-hover:text-amber-300">
          {product.title}
        </h2>

        <p className="mt-3 text-base font-bold text-slate-200">
          {Number(price.amount).toFixed(2)} {price.currencyCode}
        </p>
      </div>
    </Link>
  );
}