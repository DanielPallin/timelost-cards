// Pure helpers for editing one product (no network, no React), so the form's live
// "what will change" list and the server run the same functions.

export const PRODUCT_STATUSES = ["ACTIVE", "DRAFT", "ARCHIVED"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const STATUS_LABELS: Record<ProductStatus, string> = {
  ACTIVE: "Active (shown in the store)",
  DRAFT: "Draft (hidden)",
  ARCHIVED: "Archived (hidden)",
};

export interface ProductFields {
  title: string;
  /** Shopify calls this "product type". In this project it is the category. */
  productType: string;
  tags: string[];
  status: ProductStatus;
}

export type EditableField = "title" | "productType" | "tags" | "status";

export interface FieldChange {
  field: EditableField;
  oldValue: string;
  newValue: string;
}

export const MAX_TEXT = 255; // Shopify's limit for titles, product types and single tags
export const MAX_TAGS = 250;

export function isProductStatus(value: unknown): value is ProductStatus {
  return typeof value === "string" && (PRODUCT_STATUSES as readonly string[]).includes(value);
}

/** "Greek, Nordic ,greek" -> ["Greek", "Nordic"]. Case-insensitive duplicates are dropped. */
export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of text.split(",")) {
    const tag = part.trim().replace(/\s+/g, " ");
    if (tag === "" || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    tags.push(tag);
  }
  return tags;
}

export function tagsToText(tags: string[]): string {
  return tags.join(", ");
}

/** Returns a message for the first problem, or null when the fields are fine. */
export function validateFields(fields: ProductFields): string | null {
  if (fields.title.trim() === "") return "The title can't be empty.";
  if (fields.title.trim().length > MAX_TEXT) return `The title can be at most ${MAX_TEXT} characters.`;
  if (fields.productType.trim().length > MAX_TEXT) return `The category can be at most ${MAX_TEXT} characters.`;
  if (fields.tags.length > MAX_TAGS) return `A product can have at most ${MAX_TAGS} tags.`;
  if (fields.tags.some((tag) => tag.length > MAX_TEXT)) return `A tag can be at most ${MAX_TEXT} characters.`;
  if (!isProductStatus(fields.status)) return "Pick a status.";
  return null;
}

/** Tags are compared without caring about order or capital letters (Shopify does the same). */
function sameTags(a: string[], b: string[]): boolean {
  const normalise = (tags: string[]) => tags.map((t) => t.toLowerCase()).sort().join("\u0000");
  return normalise(a) === normalise(b);
}

/** What would change when `current` becomes `next`. Empty when nothing would. */
export function diffFields(current: ProductFields, next: ProductFields): FieldChange[] {
  const changes: FieldChange[] = [];
  if (current.title !== next.title.trim()) {
    changes.push({ field: "title", oldValue: current.title, newValue: next.title.trim() });
  }
  if (current.productType !== next.productType.trim()) {
    changes.push({ field: "productType", oldValue: current.productType, newValue: next.productType.trim() });
  }
  if (!sameTags(current.tags, next.tags)) {
    changes.push({ field: "tags", oldValue: tagsToText(current.tags), newValue: tagsToText(next.tags) });
  }
  if (current.status !== next.status) {
    changes.push({ field: "status", oldValue: current.status, newValue: next.status });
  }
  return changes;
}

export const FIELD_LABELS: Record<EditableField, string> = {
  title: "Title",
  productType: "Category",
  tags: "Tags",
  status: "Status",
};

/** The title must be typed exactly (outer spaces ignored) before a product can be deleted. */
export function deleteConfirmationMatches(title: string, typed: string): boolean {
  const expected = title.trim();
  return expected !== "" && typed.trim() === expected;
}
