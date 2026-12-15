// src/lib/price-ops.ts
// Pure price-change maths for the Batch Admin tool. No network, no React, no
// server-only imports, so the browser can use it for the live preview and the
// server can run the very same function again before it writes to Shopify.
//
// All money is handled as whole "hundredths" (149.00 -> 14900) so we never get
// floating-point surprises like 0.1 + 0.2.

export type PriceMode = "set" | "percent" | "amount";
export type PriceRounding = "cents" | "whole";

export interface PriceOperation {
  mode: PriceMode;
  /** What the admin typed: "149", "-10", "7.5". Comma or dot as decimal mark. */
  value: string;
  /** "cents" keeps 2 decimals, "whole" rounds to a whole krona/dollar/etc. */
  rounding: PriceRounding;
}

export interface PriceInputProduct {
  id: string;
  title: string;
  variants: Array<{ id: string; title: string; price: string }>;
}

export type PriceRowStatus = "change" | "unchanged" | "invalid";

export interface PricePreviewRow {
  productId: string;
  productTitle: string;
  variantId: string;
  variantTitle: string;
  oldPrice: string;
  newPrice: string | null;
  status: PriceRowStatus;
  /** Why a row is invalid. */
  reason: string | null;
}

export interface PricePreview {
  /** Set when the operation itself is wrong (empty or unreadable number). */
  operationError: string | null;
  rows: PricePreviewRow[];
  counts: { change: number; unchanged: number; invalid: number };
}

/** "149.00" -> 14900, "-7,5" -> -750, "abc" -> null. Max 2 decimals. */
export function parseHundredths(text: string, allowSign: boolean): number | null {
  const cleaned = text.trim().replace(",", ".");
  const pattern = allowSign ? /^[+-]?\d{1,9}(\.\d{1,2})?$/ : /^\d{1,9}(\.\d{1,2})?$/;
  if (!pattern.test(cleaned)) return null;
  const negative = cleaned.startsWith("-");
  const unsigned = cleaned.replace(/^[+-]/, "");
  const [whole, fraction = ""] = unsigned.split(".");
  const hundredths = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return negative ? -hundredths : hundredths;
}

/** 14900 -> "149.00". Only for non-negative numbers. */
export function formatHundredths(hundredths: number): string {
  const whole = Math.floor(hundredths / 100);
  const fraction = hundredths % 100;
  return `${whole}.${String(fraction).padStart(2, "0")}`;
}

/** Integer division of two integers, rounding half up (for positive numbers). */
function divideRoundHalfUp(numerator: number, denominator: number): number {
  const adjusted = numerator + Math.floor(denominator / 2);
  return (adjusted - (adjusted % denominator)) / denominator;
}

function roundToWhole(hundredths: number): number {
  return divideRoundHalfUp(hundredths, 100) * 100;
}

/** Works out the new price (in hundredths) for one old price. */
function applyOperation(oldHundredths: number, mode: PriceMode, amount: number): number {
  switch (mode) {
    case "set":
      return amount;
    case "amount":
      return oldHundredths + amount;
    case "percent": {
      // amount is the percentage in hundredths of a percent (10% -> 1000).
      const numerator = oldHundredths * (10000 + amount);
      return Number.isSafeInteger(numerator) ? divideRoundHalfUp(numerator, 10000) : NaN;
    }
  }
}

export function previewPriceChange(
  products: PriceInputProduct[],
  operation: PriceOperation,
): PricePreview {
  const empty: PricePreview["counts"] = { change: 0, unchanged: 0, invalid: 0 };

  const amount = parseHundredths(operation.value, operation.mode !== "set");
  if (amount === null) {
    const hint =
      operation.mode === "set"
        ? "Enter the new price, for example 149 or 149.50."
        : operation.mode === "percent"
          ? "Enter a percentage, for example 10 or -7.5."
          : "Enter an amount, for example 20 or -15.";
    return {
      operationError: operation.value.trim() === "" ? hint : `“${operation.value}” is not a valid number. ${hint}`,
      rows: [],
      counts: empty,
    };
  }

  if (operation.mode === "percent" && amount > 100000) {
    return { operationError: "A percentage above 1000% is not allowed.", rows: [], counts: empty };
  }

  const rows: PricePreviewRow[] = [];
  const counts = { change: 0, unchanged: 0, invalid: 0 };

  for (const product of products) {
    for (const variant of product.variants) {
      const base = {
        productId: product.id,
        productTitle: product.title,
        variantId: variant.id,
        variantTitle: variant.title,
        oldPrice: variant.price,
      };

      const old = parseHundredths(variant.price, false);
      if (old === null) {
        rows.push({ ...base, newPrice: null, status: "invalid", reason: "Current price is unreadable" });
        counts.invalid++;
        continue;
      }

      let next = applyOperation(old, operation.mode, amount);
      if (operation.rounding === "whole" && next > 0) next = roundToWhole(next);

      if (!Number.isSafeInteger(next)) {
        rows.push({ ...base, newPrice: null, status: "invalid", reason: "Price out of range" });
        counts.invalid++;
        continue;
      }

      if (next < 1) {
        rows.push({ ...base, newPrice: null, status: "invalid", reason: "New price must be above 0" });
        counts.invalid++;
        continue;
      }

      if (next === old) {
        rows.push({ ...base, newPrice: formatHundredths(next), status: "unchanged", reason: null });
        counts.unchanged++;
      } else {
        rows.push({ ...base, newPrice: formatHundredths(next), status: "change", reason: null });
        counts.change++;
      }
    }
  }

  return { operationError: null, rows, counts };
}
