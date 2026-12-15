"use server";

// Server action behind the "Apply to Shopify" button.
//
// Order of work (this order is the point):
//   1. check the request, 2. read FRESH data from Shopify, 3. recalculate the
//   prices here on the server (the browser's preview is never trusted),
//   4. write the run to the log, 5. change Shopify one product at a time and
//   log every variant right after, 6. close the run with its totals.
// If the log cannot be written in step 4, nothing is changed in Shopify.

import { revalidatePath } from "next/cache";
import { getAdminCatalog } from "@/lib/admin-products";
import {
  addEntries,
  finishRun,
  startRun,
  type NewLogEntry,
  type RunResultStatus,
} from "@/lib/batch-log";
import { previewPriceChange, type PriceOperation, type PricePreviewRow } from "@/lib/price-ops";
import { shopifyAdminFetch } from "@/lib/shopify-admin";

export type ApplyResult =
  | {
      ok: true;
      runId: string;
      status: RunResultStatus;
      counts: { ok: number; failed: number; skipped: number };
      /** Log entries that could not be saved (the Shopify change still happened). */
      logProblems: number;
    }
  | { ok: false; error: string };

const MAX_PRODUCTS_PER_RUN = 100;
const PRODUCT_GID = /^gid:\/\/shopify\/Product\/\d+$/;

// TEMPORARY until Supabase login exists (Thursday): nobody is signed in, so the
// log records this placeholder as the actor.
const DEV_ACTOR = { id: null, email: "dev (no login yet)" };

/** TEMPORARY guard, same idea as in page.tsx. Replace both with a real admin check. */
function adminAccessError(): string | null {
  if (process.env.VERCEL) return "Batch Admin is switched off on the deployed site until login is added.";
  return null;
}

/** Server actions can be called by anyone, so the input is checked from scratch. */
function parseRequest(input: unknown): { productIds: string[]; operation: PriceOperation } | null {
  if (typeof input !== "object" || input === null) return null;
  const { productIds, operation } = input as Record<string, unknown>;

  if (!Array.isArray(productIds) || productIds.length === 0 || productIds.length > MAX_PRODUCTS_PER_RUN) {
    return null;
  }
  if (!productIds.every((id) => typeof id === "string" && PRODUCT_GID.test(id))) return null;

  if (typeof operation !== "object" || operation === null) return null;
  const { mode, value, rounding } = operation as Record<string, unknown>;
  if (mode !== "set" && mode !== "percent" && mode !== "amount") return null;
  if (rounding !== "cents" && rounding !== "whole") return null;
  if (typeof value !== "string" || value.length > 20) return null;

  return { productIds: [...new Set(productIds as string[])], operation: { mode, value, rounding } };
}

// ---------------------------------------------------------------------------
// Shopify: change the prices of several variants of ONE product
// ---------------------------------------------------------------------------

const UPDATE_PRICES = `
  mutation UpdateVariantPrices($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
    productVariantsBulkUpdate(productId: $productId, variants: $variants) {
      productVariants {
        id
        price
      }
      userErrors {
        field
        message
      }
    }
  }
`;

interface BulkUpdateResponse {
  productVariantsBulkUpdate: {
    productVariants: Array<{ id: string; price: string }> | null;
    userErrors: Array<{ field: string[] | null; message: string }>;
  } | null;
}

type VariantResult = { ok: true; price: string } | { ok: false; error: string };

/** Retries only when Shopify says "throttled" (then nothing was changed). */
async function shopifyWithRetry<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await shopifyAdminFetch<T>(query, variables);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (attempt >= 3 || !/throttled/i.test(message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
}

/**
 * One call per product. Shopify applies all variants of a call or none of them
 * (allowPartialUpdates defaults to false), so a user error fails them all.
 */
async function updateVariantPrices(
  productId: string,
  changes: Array<{ id: string; price: string }>,
): Promise<Map<string, VariantResult>> {
  const results = new Map<string, VariantResult>();
  const failAll = (message: string) => {
    for (const change of changes) results.set(change.id, { ok: false, error: message });
    return results;
  };

  try {
    const data = await shopifyWithRetry<BulkUpdateResponse>(UPDATE_PRICES, {
      productId,
      variants: changes,
    });
    const payload = data.productVariantsBulkUpdate;
    if (!payload) return failAll("Shopify returned no result");
    if (payload.userErrors.length > 0) {
      return failAll(payload.userErrors.map((e) => e.message).join("; "));
    }

    const confirmed = new Map((payload.productVariants ?? []).map((v) => [v.id, v.price]));
    for (const change of changes) {
      const price = confirmed.get(change.id);
      results.set(
        change.id,
        price === undefined
          ? { ok: false, error: "Shopify did not confirm this variant" }
          : { ok: true, price },
      );
    }
    return results;
  } catch (error) {
    return failAll(error instanceof Error ? error.message : "Unknown error");
  }
}

// ---------------------------------------------------------------------------
// Log entries
// ---------------------------------------------------------------------------

function entryForRow(seq: number, row: PricePreviewRow, outcome: VariantResult | undefined): NewLogEntry {
  const base = {
    seq,
    productId: row.productId,
    productTitle: row.productTitle,
    variantId: row.variantId,
    variantTitle: row.variantTitle,
    field: "price",
    oldValue: row.oldPrice,
  };

  if (row.status === "unchanged") {
    return { ...base, newValue: row.newPrice, status: "skipped", error: "Price already correct" };
  }
  if (row.status === "invalid") {
    return { ...base, newValue: null, status: "skipped", error: row.reason };
  }
  if (!outcome) {
    return { ...base, newValue: row.newPrice, status: "failed", error: "No result recorded" };
  }
  if (outcome.ok) {
    return { ...base, newValue: outcome.price, status: "ok", error: null };
  }
  return { ...base, newValue: row.newPrice, status: "failed", error: outcome.error };
}

// ---------------------------------------------------------------------------
// The action
// ---------------------------------------------------------------------------

export async function applyPriceChange(input: unknown): Promise<ApplyResult> {
  const accessError = adminAccessError();
  if (accessError) return { ok: false, error: accessError };

  const request = parseRequest(input);
  if (!request) return { ok: false, error: "The request was not valid. Nothing was changed." };

  // 2. Fresh data from Shopify.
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
  // Products with more than 10 variants are only partly loaded: skip them rather than guess.
  const unsupported = found.filter((p) => p.hasMoreVariants);
  const supported = found.filter((p) => !p.hasMoreVariants);

  // 3. Recalculate on the server.
  const preview = previewPriceChange(supported, request.operation);
  if (preview.operationError) return { ok: false, error: preview.operationError };
  if (preview.counts.change === 0) {
    return { ok: false, error: "No prices would change, so nothing was applied." };
  }

  // 4. Log first. If this fails we have not touched Shopify.
  const totalItems = preview.rows.length + unsupported.length + missingIds.length;
  let runId: string;
  try {
    runId = await startRun({
      operation: "price",
      params: { ...request.operation, productIds: request.productIds },
      actor: DEV_ACTOR,
      totalItems,
    });
  } catch (error) {
    const detail = error instanceof Error ? ` (${error.message})` : "";
    return { ok: false, error: `Could not write to the log, so nothing was changed in Shopify.${detail}` };
  }

  // 5. Change Shopify one product at a time, logging right after each.
  const counts = { ok: 0, failed: 0, skipped: 0 };
  let logProblems = 0;
  let seq = 0;

  async function record(entries: NewLogEntry[]) {
    for (const entry of entries) counts[entry.status]++;
    try {
      await addEntries(runId, entries);
    } catch (error) {
      logProblems += entries.length;
      console.error("[batch] could not save log entries", error);
    }
  }

  await record(
    missingIds.map((id) => ({
      seq: ++seq,
      productId: id,
      productTitle: null,
      variantId: null,
      variantTitle: null,
      field: "price",
      oldValue: null,
      newValue: null,
      status: "skipped" as const,
      error: "Product not found in Shopify",
    })),
  );
  await record(
    unsupported.map((p) => ({
      seq: ++seq,
      productId: p.id,
      productTitle: p.title,
      variantId: null,
      variantTitle: null,
      field: "price",
      oldValue: null,
      newValue: null,
      status: "skipped" as const,
      error: "More than 10 variants, not supported yet",
    })),
  );

  const rowsByProduct = new Map<string, PricePreviewRow[]>();
  for (const row of preview.rows) {
    const list = rowsByProduct.get(row.productId) ?? [];
    list.push(row);
    rowsByProduct.set(row.productId, list);
  }

  for (const [productId, rows] of rowsByProduct) {
    const changes = rows.flatMap((r) =>
      r.status === "change" && r.newPrice !== null ? [{ id: r.variantId, price: r.newPrice }] : [],
    );
    const outcomes =
      changes.length > 0
        ? await updateVariantPrices(productId, changes)
        : new Map<string, VariantResult>();

    await record(rows.map((row) => entryForRow(++seq, row, outcomes.get(row.variantId))));
  }

  // 6. Close the run.
  const status: RunResultStatus =
    counts.failed === 0 ? "completed" : counts.ok === 0 ? "failed" : "partial";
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
    console.error("[batch] could not finish log run", error);
  }

  revalidatePath("/admin/batch");
  revalidatePath("/");

  return { ok: true, runId, status, counts, logProblems };
}
