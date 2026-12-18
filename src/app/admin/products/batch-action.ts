"use server";

// Same safety order as the price and stock batches: the browser's preview is never trusted. The server
// re-reads Shopify, recalculates every change, and writes the run to the log before it changes anything.

import { revalidatePath } from "next/cache";
import type { ApplyResult } from "@/app/admin/actions";
import { getAdminCatalog } from "@/lib/admin-products";
import { getVerifiedAdminUser } from "@/lib/auth";
import { addEntries, finishRun, startRun, type NewLogEntry, type RunResultStatus } from "@/lib/batch-log";
import {
  fieldForKind,
  isBatchKind,
  MAX_BATCH_VALUE_LENGTH,
  previewProductBatch,
  type ProductBatchOperation,
  type ProductBatchRow,
} from "@/lib/product-batch-ops";
import { shopifyWithRetry } from "@/lib/shopify-retry";

const MAX_PRODUCTS_PER_RUN = 100;
/** Products changed at the same time. Small enough to stay well inside Shopify's rate limit. */
const PARALLEL_UPDATES = 4;
const PRODUCT_GID = /^gid:\/\/shopify\/Product\/\d+$/;

function parseRequest(input: unknown): { productIds: string[]; operation: ProductBatchOperation } | null {
  if (typeof input !== "object" || input === null) return null;
  const { productIds, operation } = input as Record<string, unknown>;

  if (!Array.isArray(productIds) || productIds.length === 0 || productIds.length > MAX_PRODUCTS_PER_RUN) return null;
  if (!productIds.every((id) => typeof id === "string" && PRODUCT_GID.test(id))) return null;

  if (typeof operation !== "object" || operation === null) return null;
  const { kind, value } = operation as Record<string, unknown>;
  if (!isBatchKind(kind)) return null;
  if (typeof value !== "string" || value.length > MAX_BATCH_VALUE_LENGTH) return null;

  return { productIds: [...new Set(productIds as string[])], operation: { kind, value } };
}

const UPDATE_PRODUCT = `
  mutation BatchUpdateProduct($product: ProductUpdateInput!) {
    productUpdate(product: $product) {
      product {
        id
        productType
        tags
        status
      }
      userErrors {
        field
        message
      }
    }
  }
`;

interface UpdateProductResponse {
  productUpdate: {
    product: { id: string; productType: string; tags: string[]; status: string } | null;
    userErrors: Array<{ field: string[] | null; message: string }>;
  } | null;
}

type Outcome = { ok: true; confirmed: string } | { ok: false; error: string };

/** Sends ONLY the one field this run changes. */
async function updateOne(row: ProductBatchRow): Promise<Outcome> {
  const product: Record<string, unknown> = { id: row.productId };
  if (row.field === "productType") product.productType = row.newValue;
  if (row.field === "status") product.status = row.newValue;
  if (row.field === "tags") product.tags = row.nextTags;

  try {
    const data = await shopifyWithRetry<UpdateProductResponse>(UPDATE_PRODUCT, { product });
    const payload = data.productUpdate;
    if (!payload) return { ok: false, error: "Shopify returned no result" };
    if (payload.userErrors.length > 0) return { ok: false, error: payload.userErrors.map((e) => e.message).join("; ") };
    if (!payload.product) return { ok: false, error: "Shopify did not confirm the change" };

    // What Shopify says it saved is what goes in the log.
    const confirmed =
      row.field === "productType"
        ? payload.product.productType
        : row.field === "status"
          ? payload.product.status
          : payload.product.tags.join(", ");
    return { ok: true, confirmed };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

function entryFor(seq: number, row: ProductBatchRow, outcome: Outcome | undefined): NewLogEntry {
  const base = {
    seq,
    productId: row.productId,
    productTitle: row.productTitle,
    variantId: null,
    variantTitle: null,
    field: row.field,
    oldValue: row.oldValue,
  };
  if (row.status === "unchanged") return { ...base, newValue: row.newValue, status: "skipped", error: "Already like this" };
  if (row.status === "invalid") return { ...base, newValue: null, status: "skipped", error: row.reason };
  if (!outcome) return { ...base, newValue: row.newValue, status: "failed", error: "No result recorded" };
  if (outcome.ok) return { ...base, newValue: outcome.confirmed, status: "ok", error: null };
  return { ...base, newValue: row.newValue, status: "failed", error: outcome.error };
}

export async function applyProductBatch(input: unknown): Promise<ApplyResult> {
  // Server actions are public endpoints, so the admin check is repeated here
  // (getVerifiedAdminUser asks Supabase Auth directly).
  const admin = await getVerifiedAdminUser();
  if (!admin) {
    return {
      ok: false,
      error:
        "You are not signed in as admin (the session may have expired). Reload the page and sign in again. Nothing was changed.",
    };
  }

  const request = parseRequest(input);
  if (!request) return { ok: false, error: "The request was not valid. Nothing was changed." };

  let catalog;
  try {
    catalog = await getAdminCatalog();
  } catch {
    return { ok: false, error: "Could not read the products from Shopify. Nothing was changed." };
  }

  const wanted = new Set(request.productIds);
  const found = catalog.products.filter((p) => wanted.has(p.id));
  const foundIds = new Set(found.map((p) => p.id));
  const missingIds = request.productIds.filter((id) => !foundIds.has(id));
  const field = fieldForKind(request.operation.kind);

  const preview = previewProductBatch(found, request.operation);
  if (preview.operationError) return { ok: false, error: preview.operationError };
  if (preview.counts.change === 0) return { ok: false, error: "Nothing would change, so nothing was applied." };

  // Log first: if this fails, Shopify has not been touched.
  let runId: string;
  try {
    runId = await startRun({
      operation: request.operation.kind === "category" ? "category" : "product_update",
      params: {
        kind: request.operation.kind,
        value: request.operation.value.trim(),
        fields: [field],
        productIds: request.productIds,
      },
      actor: { id: admin.id, email: admin.email },
      totalItems: preview.rows.length + missingIds.length,
    });
  } catch (error) {
    const detail = error instanceof Error ? ` (${error.message})` : "";
    return { ok: false, error: `Could not write to the log, so nothing was changed in Shopify.${detail}` };
  }

  const counts = { ok: 0, failed: 0, skipped: 0 };
  let logProblems = 0;
  let seq = 0;

  async function record(entries: NewLogEntry[]) {
    for (const entry of entries) counts[entry.status]++;
    try {
      await addEntries(runId, entries);
    } catch (error) {
      logProblems += entries.length;
      console.error("[product-batch] could not save log entries", error);
    }
  }

  await record(
    missingIds.map((id) => ({
      seq: ++seq,
      productId: id,
      productTitle: null,
      variantId: null,
      variantTitle: null,
      field,
      oldValue: null,
      newValue: null,
      status: "skipped" as const,
      error: "Product not found in Shopify",
    })),
  );

  // Products that will not change are logged straight away; the rest are updated a few at a time,
  // and each group is logged as soon as it is done.
  await record(preview.rows.filter((row) => row.status !== "change").map((row) => entryFor(++seq, row, undefined)));

  const changing = preview.rows.filter((row) => row.status === "change");
  for (let start = 0; start < changing.length; start += PARALLEL_UPDATES) {
    const group = changing.slice(start, start + PARALLEL_UPDATES);
    const outcomes = await Promise.all(group.map((row) => updateOne(row)));
    await record(group.map((row, index) => entryFor(++seq, row, outcomes[index])));
  }

  const status: RunResultStatus = counts.failed === 0 ? "completed" : counts.ok === 0 ? "failed" : "partial";
  const notes: string[] = [];
  if (missingIds.length > 0) notes.push(`${missingIds.length} product(s) not found`);
  if (logProblems > 0) notes.push(`${logProblems} log entries could not be saved`);

  try {
    await finishRun(runId, {
      status,
      okCount: counts.ok,
      failedCount: counts.failed,
      skippedCount: counts.skipped,
      note: notes.length > 0 ? notes.join("; ") : null,
    });
  } catch (error) {
    logProblems += 1;
    console.error("[product-batch] could not finish log run", error);
  }

  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/store");

  return { ok: true, runId, status, counts, logProblems };
}
