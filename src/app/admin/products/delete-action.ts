"use server";

// Deleting is permanent, so the typed title is checked here as well as in the browser,
// and the run is written to the log before Shopify is touched.

import { revalidatePath } from "next/cache";
import { getAdminProduct } from "@/lib/admin-products";
import { getVerifiedAdminUser } from "@/lib/auth";
import { addEntries, finishRun, startRun, type NewLogEntry, type RunResultStatus } from "@/lib/batch-log";
import { deleteConfirmationMatches, isProductStatus } from "@/lib/product-edit";
import { shopifyWithRetry } from "@/lib/shopify-retry";

export type DeleteProductResult =
  | {
      ok: true;
      runId: string;
      /** Log entries that could not be saved (the product is deleted anyway). */
      logProblems: number;
    }
  /** runId is set when the failure was logged, so the panel can link to it. */
  | { ok: false; error: string; runId?: string };

const PRODUCT_GID = /^gid:\/\/shopify\/Product\/\d+$/;

function parseRequest(input: unknown): { id: string; typedTitle: string } | null {
  if (typeof input !== "object" || input === null) return null;
  const { id, typedTitle } = input as Record<string, unknown>;
  if (typeof id !== "string" || !PRODUCT_GID.test(id)) return null;
  if (typeof typedTitle !== "string" || typedTitle.length > 1000) return null;
  return { id, typedTitle };
}

const DELETE_PRODUCT = `
  mutation DeleteProduct($input: ProductDeleteInput!) {
    productDelete(input: $input) {
      deletedProductId
      userErrors {
        field
        message
      }
    }
  }
`;

interface DeleteProductResponse {
  productDelete: {
    deletedProductId: string | null;
    userErrors: Array<{ field: string[] | null; message: string }>;
  } | null;
}

type Outcome = { ok: true } | { ok: false; error: string };

async function deleteInShopify(id: string): Promise<Outcome> {
  try {
    const data = await shopifyWithRetry<DeleteProductResponse>(DELETE_PRODUCT, { input: { id } });
    const payload = data.productDelete;
    if (!payload) return { ok: false, error: "Shopify returned no result" };
    if (payload.userErrors.length > 0) {
      return { ok: false, error: payload.userErrors.map((e) => e.message).join("; ") };
    }
    if (payload.deletedProductId !== id) return { ok: false, error: "Shopify did not confirm the deletion" };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

export async function deleteProduct(input: unknown): Promise<DeleteProductResult> {
  // Server actions are public endpoints, so the admin check is repeated here
  // (getVerifiedAdminUser asks Supabase Auth directly).
  const admin = await getVerifiedAdminUser();
  if (!admin) {
    return {
      ok: false,
      error:
        "You are not signed in as admin (the session may have expired). Reload the page and sign in again. Nothing was deleted.",
    };
  }

  const request = parseRequest(input);
  if (!request) return { ok: false, error: "The request was not valid. Nothing was deleted." };

  let current;
  try {
    current = await getAdminProduct(request.id);
  } catch {
    return { ok: false, error: "Could not read the product from Shopify. Nothing was deleted." };
  }
  if (!current) return { ok: false, error: "This product no longer exists in Shopify. Nothing was deleted." };

  if (!deleteConfirmationMatches(current.title, request.typedTitle)) {
    return { ok: false, error: "The title you typed does not match this product. Nothing was deleted." };
  }

  // Log first: if this fails, Shopify has not been touched. The params keep a copy of what was deleted.
  let runId: string;
  try {
    runId = await startRun({
      operation: "product_delete",
      params: {
        productIds: [request.id],
        title: current.title,
        handle: current.handle,
        productType: current.productType,
        tags: current.tags,
        status: isProductStatus(current.status) ? current.status : null,
      },
      actor: { id: admin.id, email: admin.email },
      totalItems: 1,
    });
  } catch (error) {
    const detail = error instanceof Error ? ` (${error.message})` : "";
    return { ok: false, error: `Could not write to the log, so nothing was deleted.${detail}` };
  }

  const outcome = await deleteInShopify(request.id);

  const entry: NewLogEntry = {
    seq: 1,
    productId: request.id,
    productTitle: current.title,
    variantId: null,
    variantTitle: null,
    field: "product",
    oldValue: current.title,
    newValue: "(deleted)",
    status: outcome.ok ? "ok" : "failed",
    error: outcome.ok ? null : outcome.error,
  };

  let logProblems = 0;
  try {
    await addEntries(runId, [entry]);
  } catch (error) {
    logProblems += 1;
    console.error("[product] could not save log entries", error);
  }

  const status: RunResultStatus = outcome.ok ? "completed" : "failed";
  try {
    await finishRun(runId, {
      status,
      okCount: outcome.ok ? 1 : 0,
      failedCount: outcome.ok ? 0 : 1,
      skippedCount: 0,
      note: logProblems > 0 ? `${logProblems} log entries could not be saved` : null,
    });
  } catch (error) {
    logProblems += 1;
    console.error("[product] could not finish log run", error);
  }

  if (!outcome.ok) {
    return { ok: false, error: `Shopify did not delete the product: ${outcome.error}`, runId };
  }

  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/store");

  return { ok: true, runId, logProblems };
}
