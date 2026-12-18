// Pure maths for changing category, tags or status on many products at once (no network, no React),
// so the browser's preview and the server's real run use the very same function.

import { isProductStatus, MAX_TAGS, MAX_TEXT, parseTags, tagsToText, type ProductStatus } from "@/lib/product-edit";

export type ProductBatchKind = "category" | "tags_add" | "tags_remove" | "status";

export const PRODUCT_BATCH_KINDS: readonly ProductBatchKind[] = ["category", "tags_add", "tags_remove", "status"];

export interface ProductBatchOperation {
  kind: ProductBatchKind;
  /** The category, the tag(s) separated by commas, or the status (ACTIVE, DRAFT, ARCHIVED). */
  value: string;
}

export interface ProductBatchInput {
  id: string;
  title: string;
  productType: string;
  tags: string[];
  status: string;
}

export type ProductBatchField = "productType" | "tags" | "status";
export type ProductBatchRowStatus = "change" | "unchanged" | "invalid";

export interface ProductBatchRow {
  productId: string;
  productTitle: string;
  field: ProductBatchField;
  oldValue: string;
  /** Null when the row is invalid. */
  newValue: string | null;
  /** The full tag list after the change. Only set for tag changes that will happen. */
  nextTags: string[] | null;
  status: ProductBatchRowStatus;
  reason: string | null;
}

export interface ProductBatchPreview {
  /** Set when the operation itself is wrong (empty value, unknown status, ...). */
  operationError: string | null;
  rows: ProductBatchRow[];
  counts: { change: number; unchanged: number; invalid: number };
}

/** Longest text the server accepts for one value, so a huge request is refused early. */
export const MAX_BATCH_VALUE_LENGTH = 1000;

export function isBatchKind(value: unknown): value is ProductBatchKind {
  return typeof value === "string" && (PRODUCT_BATCH_KINDS as readonly string[]).includes(value);
}

export function fieldForKind(kind: ProductBatchKind): ProductBatchField {
  if (kind === "category") return "productType";
  if (kind === "status") return "status";
  return "tags";
}

function operationProblem(op: ProductBatchOperation): string | null {
  const value = op.value.trim();
  if (value.length > MAX_BATCH_VALUE_LENGTH) return "The value is too long.";

  if (op.kind === "status") {
    return isProductStatus(value) ? null : "Pick a status.";
  }
  if (op.kind === "category") {
    if (value === "") return "Enter the category to move the products to.";
    if (value.length > MAX_TEXT) return `A category can be at most ${MAX_TEXT} characters.`;
    return null;
  }

  const tags = parseTags(value);
  if (tags.length === 0) return op.kind === "tags_add" ? "Enter the tag to add." : "Enter the tag to remove.";
  if (tags.some((tag) => tag.length > MAX_TEXT)) return `A tag can be at most ${MAX_TEXT} characters.`;
  return null;
}

export function previewProductBatch(products: ProductBatchInput[], op: ProductBatchOperation): ProductBatchPreview {
  const error = operationProblem(op);
  const field = fieldForKind(op.kind);
  const value = op.value.trim();
  const wantedTags = error === null && field === "tags" ? parseTags(value) : [];
  const rows: ProductBatchRow[] = [];
  const counts = { change: 0, unchanged: 0, invalid: 0 };

  for (const product of products) {
    const oldValue = field === "productType" ? product.productType : field === "status" ? product.status : tagsToText(product.tags);
    const base = { productId: product.id, productTitle: product.title, field, oldValue, nextTags: null };

    if (error !== null) {
      counts.unchanged++;
      rows.push({ ...base, newValue: null, status: "unchanged", reason: null });
      continue;
    }

    if (field === "productType") {
      if (product.productType === value) {
        counts.unchanged++;
        rows.push({ ...base, newValue: value, status: "unchanged", reason: null });
      } else {
        counts.change++;
        rows.push({ ...base, newValue: value, status: "change", reason: null });
      }
      continue;
    }

    if (field === "status") {
      if (!isProductStatus(product.status)) {
        counts.invalid++;
        rows.push({ ...base, newValue: null, status: "invalid", reason: "Shopify gave an unknown status for this product" });
      } else if (product.status === value) {
        counts.unchanged++;
        rows.push({ ...base, newValue: value, status: "unchanged", reason: null });
      } else {
        counts.change++;
        rows.push({ ...base, newValue: value as ProductStatus, status: "change", reason: null });
      }
      continue;
    }

    // Tags are compared without caring about capital letters, like Shopify does.
    const has = (tag: string) => product.tags.some((existing) => existing.toLowerCase() === tag.toLowerCase());
    let next: string[];
    if (op.kind === "tags_add") {
      next = [...product.tags, ...wantedTags.filter((tag) => !has(tag))];
    } else {
      const remove = new Set(wantedTags.map((tag) => tag.toLowerCase()));
      next = product.tags.filter((tag) => !remove.has(tag.toLowerCase()));
    }

    if (next.length === product.tags.length) {
      counts.unchanged++;
      rows.push({ ...base, newValue: tagsToText(product.tags), status: "unchanged", reason: null });
    } else if (next.length > MAX_TAGS) {
      counts.invalid++;
      rows.push({ ...base, newValue: null, status: "invalid", reason: `A product can have at most ${MAX_TAGS} tags` });
    } else {
      counts.change++;
      rows.push({ ...base, newValue: tagsToText(next), nextTags: next, status: "change", reason: null });
    }
  }

  return { operationError: error, rows, counts };
}
