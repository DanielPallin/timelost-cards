// src/lib/stock-ops.ts
// Pure stock-change maths for the Admin Control Panel. No network, no React, no
// server-only imports, so the browser can use it for the live preview and the
// server can run the very same function again before it writes to Shopify.
//
// Stock is whole numbers, so (unlike prices) there are no decimals to worry about.

export type StockMode = "set" | "add";

export interface StockOperation {
  mode: StockMode;
  /** What the admin typed: "50" (set) or "10" / "-5" (add). */
  value: string;
}

export interface StockInputProduct {
  id: string;
  title: string;
  variants: Array<{
    id: string;
    title: string;
    tracked: boolean;
    inventoryItemId: string | null;
    levels: Array<{ locationId: string; available: number }>;
    hasMoreLevels: boolean;
  }>;
}

export type StockRowStatus = "change" | "unchanged" | "invalid";

export interface StockPreviewRow {
  productId: string;
  productTitle: string;
  variantId: string;
  variantTitle: string;
  inventoryItemId: string | null;
  locationId: string | null;
  oldQuantity: number | null;
  newQuantity: number | null;
  status: StockRowStatus;
  /** Why a row is invalid. */
  reason: string | null;
}

export interface StockPreview {
  /** Set when the operation itself is wrong (empty or unreadable number). */
  operationError: string | null;
  rows: StockPreviewRow[];
  counts: { change: number; unchanged: number; invalid: number };
}

/** A fat-finger guard: nobody has a million copies of one card. */
export const MAX_STOCK = 1_000_000;

/** "50" -> 50, "-5" -> -5 (only if allowSign), "5.5" or "abc" -> null. */
export function parseWholeNumber(text: string, allowSign: boolean): number | null {
  const cleaned = text.trim().replace("\u2212", "-"); // typographic minus
  const pattern = allowSign ? /^[+-]?\d{1,7}$/ : /^\d{1,7}$/;
  if (!pattern.test(cleaned)) return null;
  return Number(cleaned);
}

function operationError(op: StockOperation): { error: string | null; amount: number } {
  const amount = parseWholeNumber(op.value, op.mode === "add");
  if (op.value.trim() === "") return { error: "Enter a whole number.", amount: 0 };
  if (amount === null) {
    return {
      error:
        op.mode === "set"
          ? "Enter a whole number, 0 or higher (no decimals, no minus sign)."
          : "Enter a whole number, for example 10 to add or -5 to remove.",
      amount: 0,
    };
  }
  if (Math.abs(amount) > MAX_STOCK) {
    return { error: `The number is too large (the limit is ${MAX_STOCK.toLocaleString("en")}).`, amount: 0 };
  }
  if (op.mode === "add" && amount === 0) {
    return { error: "Adding 0 changes nothing. Use a number such as 10 or -5.", amount: 0 };
  }
  return { error: null, amount };
}

export function previewStockChange(products: StockInputProduct[], op: StockOperation): StockPreview {
  const { error, amount } = operationError(op);
  const rows: StockPreviewRow[] = [];
  const counts = { change: 0, unchanged: 0, invalid: 0 };

  for (const product of products) {
    for (const variant of product.variants) {
      const base = {
        productId: product.id,
        productTitle: product.title,
        variantId: variant.id,
        variantTitle: variant.title,
        inventoryItemId: variant.inventoryItemId,
      };
      const invalid = (reason: string, locationId: string | null = null, old: number | null = null) => {
        counts.invalid++;
        rows.push({
          ...base,
          locationId,
          oldQuantity: old,
          newQuantity: null,
          status: "invalid",
          reason,
        });
      };

      if (!variant.tracked) {
        invalid("Stock is not tracked for this variant");
        continue;
      }
      if (variant.inventoryItemId === null) {
        invalid("Shopify gave no inventory item for this variant");
        continue;
      }
      if (variant.levels.length === 0) {
        invalid("Not stocked at any location");
        continue;
      }
      if (variant.levels.length > 1 || variant.hasMoreLevels) {
        invalid("Stocked at several locations. Change it in Shopify.");
        continue;
      }

      const level = variant.levels[0];
      if (error !== null) {
        // The operation is wrong, so there is no new number. Keep the row so the table stays stable.
        rows.push({ ...base, locationId: level.locationId, oldQuantity: level.available, newQuantity: null, status: "unchanged", reason: null });
        counts.unchanged++;
        continue;
      }

      const next = op.mode === "set" ? amount : level.available + amount;
      if (next < 0) {
        invalid("Would go below 0", level.locationId, level.available);
      } else if (next > MAX_STOCK) {
        invalid(`Would be above ${MAX_STOCK.toLocaleString("en")}`, level.locationId, level.available);
      } else if (next === level.available) {
        counts.unchanged++;
        rows.push({ ...base, locationId: level.locationId, oldQuantity: level.available, newQuantity: next, status: "unchanged", reason: null });
      } else {
        counts.change++;
        rows.push({ ...base, locationId: level.locationId, oldQuantity: level.available, newQuantity: next, status: "change", reason: null });
      }
    }
  }

  return { operationError: error, rows, counts };
}
