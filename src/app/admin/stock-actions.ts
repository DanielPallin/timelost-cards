"use server";

// Server action behind the "Apply stock change" button. Same order of work as
// the price action (actions.ts), on purpose:
//   1. check who is asking and what, 2. read FRESH data from Shopify,
//   3. recalculate here (the browser's preview is never trusted),
//   4. write the run to the log, 5. change Shopify one product at a time and
//   log every variant right after, 6. close the run with its totals.
// If the log cannot be written in step 4, nothing is changed in Shopify.

import { revalidatePath } from "next/cache";
import { getAdminCatalog } from "@/lib/admin-products";
import { getVerifiedAdminUser } from "@/lib/auth";
import {
  addEntries,
  finishRun,
  startRun,
  type NewLogEntry,
  type RunResultStatus,
} from "@/lib/batch-log";
import { shopifyWithRetry } from "@/lib/shopify-retry";
import { previewStockChange, type StockOperation, type StockPreviewRow } from "@/lib/stock-ops";
import type { ApplyResult } from "@/app/admin/actions";

const MAX_PRODUCTS_PER_RUN = 100;
const PRODUCT_GID = /^gid:\/\/shopify\/Product\/\d+$/;

/** Server actions can be called by anyone, so the input is checked from scratch. */
function parseRequest(input: unknown): { productIds: string[]; operation: StockOperation } | null {
  if (typeof input !== "object" || input === null) return null;
  const { productIds, operation } = input as Record<string, unknown>;

  if (!Array.isArray(productIds) || productIds.length === 0 || productIds.length > MAX_PRODUCTS_PER_RUN) {
    return null;
  }
  if (!productIds.every((id) => typeof id === "string" && PRODUCT_GID.test(id))) return null;

  if (typeof operation !== "object" || operation === null) return null;
  const { mode, value } = operation as Record<string, unknown>;
  if (mode !== "set" && mode !== "add") return null;
  if (typeof value !== "string" || value.length > 12) return null;

  return { productIds: [...new Set(productIds as string[])], operation: { mode, value } };
}

// ---------------------------------------------------------------------------
// Shopify: set the stock of several variants of ONE product
// ---------------------------------------------------------------------------

// Shopify (API 2026-04 and later) requires two safety features on this mutation:
//  - changeFromQuantity: "I think the stock is N now". If someone sold a card in
//    the meantime Shopify refuses (CHANGE_FROM_QUANTITY_STALE) instead of
//    overwriting the sale.
//  - an idempotency key: sending the same request twice (a retry) can never
//    change the stock twice.
const SET_STOCK = `
  mutation SetStock($input: InventorySetQuantitiesInput!, $idempotencyKey: String!)
  @idempotent(key: $idempotencyKey) {
    inventorySetQuantities(input: $input) {
      inventoryAdjustmentGroup {
        id
      }
      userErrors {
        code
        field
        message
      }
    }
  }
`;

interface SetStockResponse {
  inventorySetQuantities: {
    inventoryAdjustmentGroup: { id: string } | null;
    userErrors: Array<{ code: string | null; field: string[] | null; message: string }>;
  } | null;
}

type VariantResult = { ok: true; quantity: number } | { ok: false; error: string };

/**
 * One call per product. Shopify applies every quantity in a call or none of
 * them, so one user error fails all variants of that product.
 */
async function setStock(
  runId: string,
  changes: Array<{ variantId: string; inventoryItemId: string; locationId: string; from: number; to: number }>,
): Promise<Map<string, VariantResult>> {
  const results = new Map<string, VariantResult>();
  const failAll = (message: string) => {
    for (const change of changes) results.set(change.variantId, { ok: false, error: message });
    return results;
  };

  try {
    const data = await shopifyWithRetry<SetStockResponse>(SET_STOCK, {
      input: {
        name: "available",
        reason: "correction",
        // Shows up in Shopify's inventory history, so a change can be traced back to the log.
        referenceDocumentUri: `timelost-cards://batch-run/${runId}`,
        quantities: changes.map((c) => ({
          inventoryItemId: c.inventoryItemId,
          locationId: c.locationId,
          quantity: c.to,
          changeFromQuantity: c.from,
        })),
      },
      // The same key is used again if the call is retried after "throttled".
      idempotencyKey: crypto.randomUUID(),
    });

    const payload = data.inventorySetQuantities;
    if (!payload) return failAll("Shopify returned no result");
    if (payload.userErrors.length > 0) {
      if (payload.userErrors.some((e) => e.code === "CHANGE_FROM_QUANTITY_STALE")) {
        return failAll("The stock changed in Shopify while this ran (a sale?). Nothing was changed here, try again.");
      }
      return failAll(payload.userErrors.map((e) => e.message).join("; "));
    }
    if (!payload.inventoryAdjustmentGroup) return failAll("Shopify did not confirm the change");

    for (const change of changes) results.set(change.variantId, { ok: true, quantity: change.to });
    return results;
  } catch (error) {
    return failAll(error instanceof Error ? error.message : "Unknown error");
  }
}

// ---------------------------------------------------------------------------
// Log entries
// ---------------------------------------------------------------------------

function entryForRow(seq: number, row: StockPreviewRow, outcome: VariantResult | undefined): NewLogEntry {
  const base = {
    seq,
    productId: row.productId,
    productTitle: row.productTitle,
    variantId: row.variantId,
    variantTitle: row.variantTitle,
    field: "inventory",
    oldValue: row.oldQuantity === null ? null : String(row.oldQuantity),
  };
  const planned = row.newQuantity === null ? null : String(row.newQuantity);

  if (row.status === "unchanged") {
    return { ...base, newValue: planned, status: "skipped", error: "Stock already correct" };
  }
  if (row.status === "invalid") {
    return { ...base, newValue: null, status: "skipped", error: row.reason };
  }
  if (!outcome) {
    return { ...base, newValue: planned, status: "failed", error: "No result recorded" };
  }
  if (outcome.ok) {
    return { ...base, newValue: String(outcome.quantity), status: "ok", error: null };
  }
  return { ...base, newValue: planned, status: "failed", error: outcome.error };
}

// ---------------------------------------------------------------------------
// The action
// ---------------------------------------------------------------------------

export async function applyStockChange(input: unknown): Promise<ApplyResult> {
  // Server actions are public endpoints: the admin check happens here, every
  // time, and asks Supabase Auth directly.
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
  const preview = previewStockChange(supported, request.operation);
  if (preview.operationError) return { ok: false, error: preview.operationError };
  if (preview.counts.change === 0) {
    return { ok: false, error: "No stock would change, so nothing was applied." };
  }

  // 4. Log first. If this fails we have not touched Shopify.
  const totalItems = preview.rows.length + unsupported.length + missingIds.length;
  let runId: string;
  try {
    runId = await startRun({
      operation: "inventory",
      params: { ...request.operation, productIds: request.productIds },
      actor: { id: admin.id, email: admin.email },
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
      field: "inventory",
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
      field: "inventory",
      oldValue: null,
      newValue: null,
      status: "skipped" as const,
      error: "More than 10 variants, not supported yet",
    })),
  );

  const rowsByProduct = new Map<string, StockPreviewRow[]>();
  for (const row of preview.rows) {
    const list = rowsByProduct.get(row.productId) ?? [];
    list.push(row);
    rowsByProduct.set(row.productId, list);
  }

  for (const [, rows] of rowsByProduct) {
    const changes = rows.flatMap((r) =>
      r.status === "change" &&
      r.inventoryItemId !== null &&
      r.locationId !== null &&
      r.oldQuantity !== null &&
      r.newQuantity !== null
        ? [
            {
              variantId: r.variantId,
              inventoryItemId: r.inventoryItemId,
              locationId: r.locationId,
              from: r.oldQuantity,
              to: r.newQuantity,
            },
          ]
        : [],
    );
    const outcomes = changes.length > 0 ? await setStock(runId, changes) : new Map<string, VariantResult>();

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

  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/store");

  return { ok: true, runId, status, counts, logProblems };
}
