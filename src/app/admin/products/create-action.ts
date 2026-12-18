"use server";

// Same safety order as the other actions: the run is written to the log before Shopify is changed.
// The product is created as a Draft and only gets its chosen status after the price is set,
// so it can never be live at 0.00.

import { revalidatePath } from "next/cache";
import { getVerifiedAdminUser } from "@/lib/auth";
import { addEntries, finishRun, startRun, type NewLogEntry, type RunResultStatus } from "@/lib/batch-log";
import { normalisePrice, plannedFields, validateNewProduct, type NewProductField } from "@/lib/product-create";
import { isProductStatus, type ProductFields, type ProductStatus } from "@/lib/product-edit";
import { shopifyWithRetry } from "@/lib/shopify-retry";

export type CreateProductResult =
  | {
      ok: true;
      runId: string;
      productId: string;
      /** "completed" when everything was set, "partial" when the product exists but a step failed. */
      status: RunResultStatus;
      /** What could not be set, in plain words. Empty when everything worked. */
      warnings: string[];
      /** Log entries that could not be saved (the product exists anyway). */
      logProblems: number;
    }
  /** runId is set when the failure was logged, so the form can link to it. */
  | { ok: false; error: string; runId?: string };

function parseRequest(input: unknown): { fields: ProductFields; price: string } | null {
  if (typeof input !== "object" || input === null) return null;
  const { fields, price } = input as Record<string, unknown>;
  if (typeof price !== "string" || price.length > 40) return null;
  if (typeof fields !== "object" || fields === null) return null;

  const { title, productType, tags, status } = fields as Record<string, unknown>;
  if (typeof title !== "string" || title.length > 1000) return null;
  if (typeof productType !== "string" || productType.length > 1000) return null;
  if (!Array.isArray(tags) || tags.length > 1000 || !tags.every((t) => typeof t === "string" && t.length <= 1000)) {
    return null;
  }
  if (!isProductStatus(status)) return null;

  return {
    price,
    fields: {
      title: title.trim(),
      productType: productType.trim(),
      tags: tags.map((t: string) => t.trim()).filter((t: string) => t !== ""),
      status,
    },
  };
}

const CREATE_PRODUCT = `
  mutation CreateProduct($product: ProductCreateInput!) {
    productCreate(product: $product) {
      product {
        id
        title
        productType
        tags
        status
        variants(first: 1) {
          nodes {
            id
          }
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

const SET_PRICE = `
  mutation SetNewProductPrice($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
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

const SET_STATUS = `
  mutation SetNewProductStatus($product: ProductUpdateInput!) {
    productUpdate(product: $product) {
      product {
        id
        status
      }
      userErrors {
        field
        message
      }
    }
  }
`;

type UserErrors = Array<{ field: string[] | null; message: string }>;

interface CreateResponse {
  productCreate: {
    product: {
      id: string;
      title: string;
      productType: string;
      tags: string[];
      status: string;
      variants: { nodes: Array<{ id: string }> };
    } | null;
    userErrors: UserErrors;
  } | null;
}

interface PriceResponse {
  productVariantsBulkUpdate: {
    productVariants: Array<{ id: string; price: string }> | null;
    userErrors: UserErrors;
  } | null;
}

interface StatusResponse {
  productUpdate: { product: { id: string; status: string } | null; userErrors: UserErrors } | null;
}

type Step<T> = { ok: true; value: T } | { ok: false; error: string };

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Unknown error");
const joinErrors = (errors: UserErrors) => errors.map((e) => e.message).join("; ");

interface Created {
  id: string;
  variantId: string | null;
  confirmed: Record<"title" | "productType" | "tags" | "status", string>;
}

async function createInShopify(fields: ProductFields): Promise<Step<Created>> {
  const product: Record<string, unknown> = { title: fields.title, status: "DRAFT" };
  if (fields.productType !== "") product.productType = fields.productType;
  if (fields.tags.length > 0) product.tags = fields.tags;

  try {
    const data = await shopifyWithRetry<CreateResponse>(CREATE_PRODUCT, { product });
    const payload = data.productCreate;
    if (!payload) return { ok: false, error: "Shopify returned no result" };
    if (payload.userErrors.length > 0) return { ok: false, error: joinErrors(payload.userErrors) };
    if (!payload.product) return { ok: false, error: "Shopify did not confirm the new product" };
    const created = payload.product;
    return {
      ok: true,
      value: {
        id: created.id,
        variantId: created.variants.nodes[0]?.id ?? null,
        confirmed: {
          title: created.title,
          productType: created.productType,
          tags: created.tags.join(", "),
          status: created.status,
        },
      },
    };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

async function setPrice(productId: string, variantId: string | null, price: string): Promise<Step<string>> {
  if (!variantId) return { ok: false, error: "Shopify returned no variant for the new product" };
  try {
    const data = await shopifyWithRetry<PriceResponse>(SET_PRICE, {
      productId,
      variants: [{ id: variantId, price }],
    });
    const payload = data.productVariantsBulkUpdate;
    if (!payload) return { ok: false, error: "Shopify returned no result" };
    if (payload.userErrors.length > 0) return { ok: false, error: joinErrors(payload.userErrors) };
    const confirmed = payload.productVariants?.find((v) => v.id === variantId);
    if (!confirmed) return { ok: false, error: "Shopify did not confirm the price" };
    return { ok: true, value: confirmed.price };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

async function setStatus(productId: string, status: ProductStatus): Promise<Step<string>> {
  try {
    const data = await shopifyWithRetry<StatusResponse>(SET_STATUS, { product: { id: productId, status } });
    const payload = data.productUpdate;
    if (!payload) return { ok: false, error: "Shopify returned no result" };
    if (payload.userErrors.length > 0) return { ok: false, error: joinErrors(payload.userErrors) };
    if (!payload.product) return { ok: false, error: "Shopify did not confirm the status" };
    return { ok: true, value: payload.product.status };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

export async function createProduct(input: unknown): Promise<CreateProductResult> {
  // Server actions are public endpoints, so the admin check is repeated here
  // (getVerifiedAdminUser asks Supabase Auth directly).
  const admin = await getVerifiedAdminUser();
  if (!admin) {
    return {
      ok: false,
      error:
        "You are not signed in as admin (the session may have expired). Reload the page and sign in again. Nothing was created.",
    };
  }

  const request = parseRequest(input);
  if (!request) return { ok: false, error: "The request was not valid. Nothing was created." };
  const problem = validateNewProduct(request.fields, request.price);
  if (problem) return { ok: false, error: problem };

  const { fields } = request;
  const price = normalisePrice(request.price) as string;
  const planned = plannedFields(fields, price);

  // Log first: if this fails, Shopify has not been touched.
  let runId: string;
  try {
    runId = await startRun({
      operation: "product_create",
      params: {
        title: fields.title,
        price,
        productType: fields.productType,
        tags: fields.tags,
        status: fields.status,
      },
      actor: { id: admin.id, email: admin.email },
      totalItems: planned.length,
    });
  } catch (error) {
    const detail = error instanceof Error ? ` (${error.message})` : "";
    return { ok: false, error: `Could not write to the log, so nothing was created.${detail}` };
  }

  const created = await createInShopify(fields);
  const priceStep = created.ok ? await setPrice(created.value.id, created.value.variantId, price) : null;
  const statusStep =
    created.ok && priceStep?.ok && fields.status !== "DRAFT" ? await setStatus(created.value.id, fields.status) : null;

  const outcomeOf = (field: NewProductField): { status: "ok" | "failed" | "skipped"; value: string; error: string | null } => {
    const wanted = planned.find((p) => p.field === field)?.value ?? "";
    if (!created.ok) return { status: "failed", value: wanted, error: created.error };
    if (field === "price") {
      return priceStep?.ok
        ? { status: "ok", value: priceStep.value, error: null }
        : { status: "failed", value: wanted, error: priceStep?.ok === false ? priceStep.error : null };
    }
    if (field === "status") {
      if (fields.status === "DRAFT") return { status: "ok", value: created.value.confirmed.status, error: null };
      if (statusStep === null) return { status: "skipped", value: wanted, error: "Not set because the price could not be set" };
      return statusStep.ok
        ? { status: "ok", value: statusStep.value, error: null }
        : { status: "failed", value: wanted, error: statusStep.error };
    }
    return { status: "ok", value: created.value.confirmed[field], error: null };
  };

  const entries: NewLogEntry[] = planned.map((item, index) => {
    const outcome = outcomeOf(item.field);
    return {
      seq: index + 1,
      productId: created.ok ? created.value.id : "not created",
      productTitle: fields.title,
      variantId: null,
      variantTitle: null,
      field: item.field,
      oldValue: null,
      newValue: outcome.value,
      status: outcome.status,
      error: outcome.error,
    };
  });

  const okCount = entries.filter((e) => e.status === "ok").length;
  const failedCount = entries.filter((e) => e.status === "failed").length;
  const skippedCount = entries.filter((e) => e.status === "skipped").length;
  const status: RunResultStatus = okCount === 0 ? "failed" : failedCount + skippedCount === 0 ? "completed" : "partial";

  let logProblems = 0;
  try {
    await addEntries(runId, entries);
  } catch (error) {
    logProblems += entries.length;
    console.error("[product] could not save log entries", error);
  }

  try {
    await finishRun(runId, {
      status,
      okCount,
      failedCount,
      skippedCount,
      note: logProblems > 0 ? `${logProblems} log entries could not be saved` : null,
    });
  } catch (error) {
    logProblems += 1;
    console.error("[product] could not finish log run", error);
  }

  if (!created.ok) {
    return { ok: false, error: `Shopify did not create the product: ${created.error}`, runId };
  }

  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/store");

  const warnings: string[] = [];
  if (priceStep && !priceStep.ok) {
    warnings.push(
      `The price could not be set (${priceStep.error}). The product exists as a Draft with price 0.00; set the price and status from its edit page and the Admin Control Panel.`,
    );
  }
  if (statusStep && !statusStep.ok) {
    warnings.push(
      `The status could not be set (${statusStep.error}). The product exists as a Draft; change its status on its edit page.`,
    );
  }

  return { ok: true, runId, productId: created.value.id, status, warnings, logProblems };
}
