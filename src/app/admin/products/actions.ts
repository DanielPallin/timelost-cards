"use server";

// Server action behind the "Save changes" button on the product edit page.
// Same order of work as the batch actions, on purpose:
//   1. check who is asking and what, 2. read the product FRESH from Shopify,
//   3. work out here what really changes (the browser's list is never trusted),
//   4. write the run to the log, 5. change Shopify, 6. log every field and close the run.
// If the log cannot be written in step 4, nothing is changed in Shopify.

import { revalidatePath } from "next/cache";
import { getAdminProduct } from "@/lib/admin-products";
import { getVerifiedAdminUser } from "@/lib/auth";
import { addEntries, finishRun, startRun, type NewLogEntry, type RunResultStatus } from "@/lib/batch-log";
import {
  diffFields,
  isProductStatus,
  validateFields,
  type FieldChange,
  type ProductFields,
} from "@/lib/product-edit";
import { shopifyWithRetry } from "@/lib/shopify-retry";

export type UpdateProductResult =
  | {
      ok: true;
      runId: string;
      status: RunResultStatus;
      changed: number;
      /** Log entries that could not be saved (the Shopify change still happened). */
      logProblems: number;
    }
  /** runId is set when the failure was logged, so the form can link to it. */
  | { ok: false; error: string; runId?: string };

const PRODUCT_GID = /^gid:\/\/shopify\/Product\/\d+$/;

function parseRequest(input: unknown): { id: string; fields: ProductFields } | null {
  if (typeof input !== "object" || input === null) return null;
  const { id, fields } = input as Record<string, unknown>;
  if (typeof id !== "string" || !PRODUCT_GID.test(id)) return null;
  if (typeof fields !== "object" || fields === null) return null;

  const { title, productType, tags, status } = fields as Record<string, unknown>;
  if (typeof title !== "string" || title.length > 1000) return null;
  if (typeof productType !== "string" || productType.length > 1000) return null;
  if (!Array.isArray(tags) || tags.length > 1000 || !tags.every((t) => typeof t === "string" && t.length <= 1000)) {
    return null;
  }
  if (!isProductStatus(status)) return null;

  return {
    id,
    fields: {
      title: title.trim(),
      productType: productType.trim(),
      tags: tags.map((t: string) => t.trim()).filter((t: string) => t !== ""),
      status,
    },
  };
}

const UPDATE_PRODUCT = `
  mutation UpdateProduct($product: ProductUpdateInput!) {
    productUpdate(product: $product) {
      product {
        id
        title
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
    product: { id: string; title: string; productType: string; tags: string[]; status: string } | null;
    userErrors: Array<{ field: string[] | null; message: string }>;
  } | null;
}

type Outcome = { ok: true; confirmed: Record<string, string> } | { ok: false; error: string };

/** Sends ONLY the changed fields. Shopify applies all of them or none. */
async function updateInShopify(id: string, next: ProductFields, changes: FieldChange[]): Promise<Outcome> {
  const product: Record<string, unknown> = { id };
  for (const change of changes) {
    if (change.field === "title") product.title = next.title;
    if (change.field === "productType") product.productType = next.productType;
    if (change.field === "tags") product.tags = next.tags;
    if (change.field === "status") product.status = next.status;
  }

  try {
    const data = await shopifyWithRetry<UpdateProductResponse>(UPDATE_PRODUCT, { product });
    const payload = data.productUpdate;
    if (!payload) return { ok: false, error: "Shopify returned no result" };
    if (payload.userErrors.length > 0) {
      return { ok: false, error: payload.userErrors.map((e) => e.message).join("; ") };
    }
    if (!payload.product) return { ok: false, error: "Shopify did not confirm the change" };

    // What Shopify says it saved is what goes in the log.
    return {
      ok: true,
      confirmed: {
        title: payload.product.title,
        productType: payload.product.productType,
        tags: payload.product.tags.join(", "),
        status: payload.product.status,
      },
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

export async function updateProduct(input: unknown): Promise<UpdateProductResult> {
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
  const problem = validateFields(request.fields);
  if (problem) return { ok: false, error: problem };

  // 2. Fresh data from Shopify.
  let current;
  try {
    current = await getAdminProduct(request.id);
  } catch {
    return { ok: false, error: "Could not read the product from Shopify. Nothing was changed." };
  }
  if (!current) return { ok: false, error: "This product no longer exists in Shopify. Nothing was changed." };
  if (!isProductStatus(current.status)) {
    return { ok: false, error: "Shopify returned an unknown status for this product. Nothing was changed." };
  }

  // 3. What really changes.
  const before: ProductFields = {
    title: current.title,
    productType: current.productType,
    tags: current.tags,
    status: current.status,
  };
  const changes = diffFields(before, request.fields);
  if (changes.length === 0) return { ok: false, error: "Nothing is different from what is in Shopify, so nothing was changed." };

  // 4. Log first. If this fails we have not touched Shopify.
  let runId: string;
  try {
    runId = await startRun({
      operation: "product_update",
      params: { productIds: [request.id], fields: changes.map((c) => c.field) },
      actor: { id: admin.id, email: admin.email },
      totalItems: changes.length,
    });
  } catch (error) {
    const detail = error instanceof Error ? ` (${error.message})` : "";
    return { ok: false, error: `Could not write to the log, so nothing was changed in Shopify.${detail}` };
  }

  // 5. Change Shopify.
  const outcome = await updateInShopify(request.id, request.fields, changes);

  // 6. Log every field, then close the run.
  const entries: NewLogEntry[] = changes.map((change, index) => ({
    seq: index + 1,
    productId: request.id,
    productTitle: current.title,
    variantId: null,
    variantTitle: null,
    field: change.field,
    oldValue: change.oldValue,
    newValue: outcome.ok ? (outcome.confirmed[change.field] ?? change.newValue) : change.newValue,
    status: outcome.ok ? "ok" : "failed",
    error: outcome.ok ? null : outcome.error,
  }));

  let logProblems = 0;
  try {
    await addEntries(runId, entries);
  } catch (error) {
    logProblems += entries.length;
    console.error("[product] could not save log entries", error);
  }

  const status: RunResultStatus = outcome.ok ? "completed" : "failed";
  try {
    await finishRun(runId, {
      status,
      okCount: outcome.ok ? changes.length : 0,
      failedCount: outcome.ok ? 0 : changes.length,
      skippedCount: 0,
      note: logProblems > 0 ? `${logProblems} log entries could not be saved` : null,
    });
  } catch (error) {
    logProblems += 1;
    console.error("[product] could not finish log run", error);
  }

  if (!outcome.ok) {
    return { ok: false, error: `Shopify did not save the change: ${outcome.error}`, runId };
  }

  revalidatePath("/admin");
  revalidatePath(`/admin/products/${request.id.split("/").pop()}`);
  revalidatePath("/");
  revalidatePath("/store");

  return { ok: true, runId, status, changed: changes.length, logProblems };
}
