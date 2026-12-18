// src/lib/analytics.ts
import { pushToDataLayer } from "./gtm";

export interface AnalyticsItem {
  item_id: string;
  item_name: string;
  price: number;
  quantity: number;
  item_variant?: string;
}

export function trackAddToCart(currency: string, item: AnalyticsItem): void {
  const value = Number((item.price * item.quantity).toFixed(2));

  // GA4 / GTM ecommerce convention: clear previous ecommerce object first
  pushToDataLayer({ event: "add_to_cart", ecommerce: undefined });
  pushToDataLayer({
    event: "add_to_cart",
    ecommerce: {
      currency,
      value,
      items: [item],
    },
  });
}
