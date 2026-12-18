"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { trackAddToCart, trackBeginCheckout, trackViewItem, type AnalyticsItem } from "@/lib/analytics/analytics";

export interface PurchaseVariant {
  id: string;
  title: string;
  price: number;
  /** Numeric id used in the Shopify cart link. */
  cartId: string;
  available: boolean;
  /** How many can be bought at most (tracked stock), or null when there is no limit. */
  maxQuantity: number | null;
  stockLabel: string;
}

interface ProductPurchasePanelProps {
  productId: string;
  title: string;
  currency: string;
  variants: PurchaseVariant[];
  /** "https://<shop>/cart/" or null when the shop address is not configured. */
  cartBase: string | null;
}

const MAX_PER_ORDER = 10;

export function ProductPurchasePanel({ productId, title, currency, variants, cartBase }: ProductPurchasePanelProps) {
  const firstAvailable = variants.find((variant) => variant.available) ?? variants[0];
  const [variantId, setVariantId] = useState(firstAvailable?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  const variant = variants.find((v) => v.id === variantId) ?? firstAvailable;
  const viewed = useRef(false);

  const format = useMemo(() => new Intl.NumberFormat("en", { style: "currency", currency }), [currency]);
  const limit = Math.min(MAX_PER_ORDER, variant?.maxQuantity ?? MAX_PER_ORDER);
  const safeQuantity = Math.max(1, Math.min(quantity, limit));

  const item = (v: PurchaseVariant, qty: number): AnalyticsItem => ({
    item_id: productId.split("/").pop() ?? productId,
    item_name: title,
    price: v.price,
    quantity: qty,
    ...(variants.length > 1 ? { item_variant: v.title } : {}),
  });

  useEffect(() => {
    if (viewed.current || !firstAvailable) return;
    viewed.current = true;
    trackViewItem(currency, item(firstAvailable, 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only once per page view
  }, []);

  if (!variant) {
    return <p className="text-sm text-ink-muted">This product cannot be bought right now.</p>;
  }

  const total = format.format(variant.price * safeQuantity);
  const canBuy = variant.available && cartBase !== null;

  return (
    <div className="space-y-6">
      <p className="font-display text-4xl text-ink">{format.format(variant.price)}</p>

      {variants.length > 1 ? (
        <div>
          <label htmlFor="variant" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
            Option
          </label>
          <select
            id="variant"
            className="field"
            value={variant.id}
            onChange={(e) => {
              setVariantId(e.target.value);
              setQuantity(1);
            }}
          >
            {variants.map((v) => (
              <option key={v.id} value={v.id} disabled={!v.available}>
                {v.title} · {format.format(v.price)}
                {v.available ? "" : " · sold out"}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <div>
        <label htmlFor="quantity" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
          Quantity
        </label>
        <input
          id="quantity"
          className="field max-w-28"
          type="number"
          inputMode="numeric"
          min={1}
          max={limit}
          value={quantity}
          disabled={!variant.available}
          onChange={(e) => setQuantity(Number.parseInt(e.target.value, 10) || 1)}
        />
        <p className={`mt-1.5 text-xs ${variant.available ? "text-ink-dim" : "text-crimson-300"}`}>
          {variant.stockLabel}
        </p>
      </div>

      {canBuy ? (
        <a
          href={`${cartBase}${variant.cartId}:${safeQuantity}`}
          className="btn btn-primary w-full sm:w-auto"
          onClick={() => {
            trackAddToCart(currency, item(variant, safeQuantity));
            trackBeginCheckout(currency, [item(variant, safeQuantity)]);
          }}
        >
          Buy now · {total}
        </a>
      ) : (
        <button type="button" className="btn btn-primary w-full sm:w-auto" disabled>
          {variant.available ? "Checkout is not available" : "Sold out"}
        </button>
      )}
      <p className="text-xs text-ink-dim">You finish the purchase at Shopify&apos;s secure checkout.</p>
    </div>
  );
}
