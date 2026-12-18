// Pure helpers for adding a product (no network, no React), so the form and the server check the same rules.

import { formatHundredths, parseHundredths } from "@/lib/price-ops";
import { validateFields, type ProductFields } from "@/lib/product-edit";

const MAX_PRICE_HUNDREDTHS = 100_000_000; // 1,000,000.00

export type NewProductField = "title" | "productType" | "tags" | "price" | "status";

export const NEW_PRODUCT_LABELS: Record<NewProductField, string> = {
  title: "Title",
  productType: "Category",
  tags: "Tags",
  price: "Price",
  status: "Status",
};

/** "69,99" -> "69.99". Null unless it is a price above 0 with at most 2 decimals. */
export function normalisePrice(text: string): string | null {
  const hundredths = parseHundredths(text, false);
  if (hundredths === null || hundredths <= 0 || hundredths > MAX_PRICE_HUNDREDTHS) return null;
  return formatHundredths(hundredths);
}

/** Returns a message for the first problem, or null when the new product is fine. */
export function validateNewProduct(fields: ProductFields, priceText: string): string | null {
  const problem = validateFields(fields);
  if (problem) return problem;
  if (normalisePrice(priceText) === null) {
    return "The price must be a number above 0 with at most 2 decimals, e.g. 69.99.";
  }
  return null;
}

export interface PlannedField {
  field: NewProductField;
  value: string;
}

/** What will be set on the new product, in the order it is logged. An empty category or tag list is not set. */
export function plannedFields(fields: ProductFields, priceText: string): PlannedField[] {
  const planned: PlannedField[] = [{ field: "title", value: fields.title.trim() }];
  if (fields.productType.trim() !== "") planned.push({ field: "productType", value: fields.productType.trim() });
  if (fields.tags.length > 0) planned.push({ field: "tags", value: fields.tags.join(", ") });
  planned.push({ field: "price", value: normalisePrice(priceText) ?? priceText.trim() });
  planned.push({ field: "status", value: fields.status });
  return planned;
}
