import { pushToDataLayer } from "./gtm";

export interface AnalyticsItem {
  item_id: string;
  item_name: string;
  price: number;
  quantity: number;
  item_variant?: string;
}

function pushEcommerce(event: string, currency: string, items: AnalyticsItem[]): void {
  // GA4 / GTM ecommerce convention: clear the previous ecommerce object first, without an event so no extra hit is sent
  pushToDataLayer({ ecommerce: null });
  pushToDataLayer({
    event,
    ecommerce: {
      currency,
      value: Number(items.reduce((sum, item) => sum + item.price * item.quantity, 0).toFixed(2)),
      items,
    },
  });
}

export function trackViewItem(currency: string, item: AnalyticsItem): void {
  pushEcommerce("view_item", currency, [item]);
}

export function trackAddToCart(currency: string, item: AnalyticsItem): void {
  pushEcommerce("add_to_cart", currency, [item]);
}

export function trackBeginCheckout(currency: string, items: AnalyticsItem[]): void {
  pushEcommerce("begin_checkout", currency, items);
}
