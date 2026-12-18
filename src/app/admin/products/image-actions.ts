"use server";

// Picture changes follow the same order as every other admin action: check the admin, re-read the
// product from Shopify, write the run to the log, and only then change Shopify.

import { revalidatePath } from "next/cache";
import { getAdminProduct, getProductMedia } from "@/lib/admin-products";
import { getVerifiedAdminUser } from "@/lib/auth";
import { addEntries, finishRun, startRun, type LogActor, type RunResultStatus } from "@/lib/batch-log";
import {
  checkAltText,
  checkImageUrl,
  formatFileSize,
  MAX_UPLOAD_BYTES,
  safeFileName,
  sniffImageType,
  type ImageMimeType,
} from "@/lib/product-images";
import { shopifyWithRetry } from "@/lib/shopify-retry";

export type ImageActionResult =
  | {
      ok: true;
      runId: string;
      /** One sentence for the confirmation card. */
      summary: string;
      /** Log entries that could not be saved (the Shopify change still happened). */
      logProblems: number;
    }
  /** runId is set when the failure was logged, so the form can link to it. */
  | { ok: false; error: string; runId?: string };

const PRODUCT_GID = /^gid:\/\/shopify\/Product\/\d+$/;
const IMAGE_GID = /^gid:\/\/shopify\/MediaImage\/\d+$/;
const NOT_ADMIN =
  "You are not signed in as admin (the session may have expired). Reload the page and sign in again. Nothing was changed.";

type Outcome = { ok: true } | { ok: false; error: string };

interface ImageChange {
  action: "add_url" | "upload" | "remove";
  productId: string;
  productTitle: string;
  oldValue: string | null;
  newValue: string | null;
  perform: () => Promise<Outcome>;
  summary: string;
  failurePrefix: string;
}

/** Log first, then change Shopify, then record what happened. Used by all three picture actions. */
async function runLoggedChange(admin: LogActor, change: ImageChange): Promise<ImageActionResult> {
  let runId: string;
  try {
    runId = await startRun({
      operation: "product_update",
      params: { productIds: [change.productId], fields: ["image"], action: change.action },
      actor: { id: admin.id, email: admin.email },
      totalItems: 1,
    });
  } catch (error) {
    const detail = error instanceof Error ? ` (${error.message})` : "";
    return { ok: false, error: `Could not write to the log, so nothing was changed in Shopify.${detail}` };
  }

  const outcome = await change.perform();

  let logProblems = 0;
  try {
    await addEntries(runId, [
      {
        seq: 1,
        productId: change.productId,
        productTitle: change.productTitle,
        variantId: null,
        variantTitle: null,
        field: "image",
        oldValue: change.oldValue,
        newValue: change.newValue,
        status: outcome.ok ? "ok" : "failed",
        error: outcome.ok ? null : outcome.error,
      },
    ]);
  } catch (error) {
    logProblems += 1;
    console.error("[images] could not save log entry", error);
  }

  const status: RunResultStatus = outcome.ok ? "completed" : "failed";
  try {
    await finishRun(runId, {
      status,
      okCount: outcome.ok ? 1 : 0,
      failedCount: outcome.ok ? 0 : 1,
      skippedCount: 0,
      note: logProblems > 0 ? "1 log entry could not be saved" : null,
    });
  } catch (error) {
    logProblems += 1;
    console.error("[images] could not finish log run", error);
  }

  if (!outcome.ok) return { ok: false, error: `${change.failurePrefix}: ${outcome.error}`, runId };

  revalidatePath("/admin");
  revalidatePath(`/admin/products/${change.productId.split("/").pop()}`);
  revalidatePath("/");
  revalidatePath("/store");

  return { ok: true, runId, summary: change.summary, logProblems };
}

const ADD_IMAGE = `
  mutation AddProductImage($product: ProductUpdateInput!, $media: [CreateMediaInput!]) {
    productUpdate(product: $product, media: $media) {
      product {
        id
      }
      userErrors {
        field
        message
      }
    }
  }
`;

interface AddImageResponse {
  productUpdate: {
    product: { id: string } | null;
    userErrors: Array<{ field: string[] | null; message: string }>;
  } | null;
}

/** Shopify downloads the picture from `source` and adds it to the end of the product's pictures. */
async function attachImage(productId: string, source: string, alt: string): Promise<Outcome> {
  try {
    const data = await shopifyWithRetry<AddImageResponse>(ADD_IMAGE, {
      product: { id: productId },
      media: [{ originalSource: source, alt, mediaContentType: "IMAGE" }],
    });
    const payload = data.productUpdate;
    if (!payload) return { ok: false, error: "Shopify returned no result" };
    if (payload.userErrors.length > 0) return { ok: false, error: payload.userErrors.map((e) => e.message).join("; ") };
    if (!payload.product) return { ok: false, error: "Shopify did not confirm the change" };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

const STAGED_UPLOAD = `
  mutation StagedImageUpload($input: [StagedUploadInput!]!) {
    stagedUploadsCreate(input: $input) {
      stagedTargets {
        url
        resourceUrl
        parameters {
          name
          value
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

interface StagedUploadResponse {
  stagedUploadsCreate: {
    stagedTargets: Array<{
      url: string | null;
      resourceUrl: string | null;
      parameters: Array<{ name: string; value: string }>;
    }>;
    userErrors: Array<{ field: string[] | null; message: string }>;
  } | null;
}

/** Shopify's three-step upload: ask for a place to put the file, send the file there, then attach it. */
async function uploadAndAttach(
  productId: string,
  file: { name: string; type: ImageMimeType; bytes: Uint8Array },
  alt: string,
): Promise<Outcome> {
  try {
    const staged = await shopifyWithRetry<StagedUploadResponse>(STAGED_UPLOAD, {
      input: [{ filename: file.name, mimeType: file.type, httpMethod: "POST", resource: "IMAGE" }],
    });
    const payload = staged.stagedUploadsCreate;
    if (!payload) return { ok: false, error: "Shopify returned no upload address" };
    if (payload.userErrors.length > 0) return { ok: false, error: payload.userErrors.map((e) => e.message).join("; ") };
    const target = payload.stagedTargets[0];
    if (!target?.url || !target.resourceUrl || !target.url.startsWith("https://")) {
      return { ok: false, error: "Shopify did not give a usable upload address" };
    }

    // Shopify's upload form needs its own fields first and the file last.
    const form = new FormData();
    for (const parameter of target.parameters) form.append(parameter.name, parameter.value);
    form.append("file", new Blob([file.bytes as BlobPart], { type: file.type }), file.name);

    const response = await fetch(target.url, { method: "POST", body: form, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 200);
      return { ok: false, error: `The upload was refused (HTTP ${response.status}) ${detail}`.trim() };
    }

    return await attachImage(productId, target.resourceUrl, alt);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

const DELETE_IMAGE = `
  mutation RemoveProductImage($productId: ID!, $mediaIds: [ID!]!) {
    productDeleteMedia(productId: $productId, mediaIds: $mediaIds) {
      deletedMediaIds
      mediaUserErrors {
        field
        message
      }
    }
  }
`;

interface DeleteImageResponse {
  productDeleteMedia: {
    deletedMediaIds: string[] | null;
    mediaUserErrors: Array<{ field: string[] | null; message: string }>;
  } | null;
}

async function detachImage(productId: string, mediaId: string): Promise<Outcome> {
  try {
    const data = await shopifyWithRetry<DeleteImageResponse>(DELETE_IMAGE, { productId, mediaIds: [mediaId] });
    const payload = data.productDeleteMedia;
    if (!payload) return { ok: false, error: "Shopify returned no result" };
    if (payload.mediaUserErrors.length > 0) {
      return { ok: false, error: payload.mediaUserErrors.map((e) => e.message).join("; ") };
    }
    if (!payload.deletedMediaIds?.includes(mediaId)) return { ok: false, error: "Shopify did not confirm the removal" };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

/** Server actions are public endpoints, so every one repeats the admin check (asks Supabase Auth directly). */
async function checkAdmin(): Promise<LogActor | null> {
  const admin = await getVerifiedAdminUser();
  return admin ? { id: admin.id, email: admin.email } : null;
}

async function loadProduct(
  productId: string,
): Promise<{ ok: true; title: string } | { ok: false; error: string }> {
  try {
    const product = await getAdminProduct(productId);
    if (!product) return { ok: false, error: "This product no longer exists in Shopify. Nothing was changed." };
    return { ok: true, title: product.title };
  } catch {
    return { ok: false, error: "Could not read the product from Shopify. Nothing was changed." };
  }
}

function text(value: unknown, max: number): string | null {
  return typeof value === "string" && value.length <= max ? value : null;
}

/** Adds a picture that Shopify downloads from a web address. */
export async function addImageFromUrl(input: unknown): Promise<ImageActionResult> {
  const admin = await checkAdmin();
  if (!admin) return { ok: false, error: NOT_ADMIN };

  const record = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const productId = text(record.productId, 100);
  const rawUrl = text(record.url, 5000);
  const rawAlt = text(record.alt, 5000);
  if (!productId || !PRODUCT_GID.test(productId) || rawUrl === null || rawAlt === null) {
    return { ok: false, error: "The request was not valid. Nothing was changed." };
  }

  const url = checkImageUrl(rawUrl);
  if (!url.ok) return { ok: false, error: url.error };
  const alt = checkAltText(rawAlt);
  if (!alt.ok) return { ok: false, error: alt.error };

  const loaded = await loadProduct(productId);
  if (!loaded.ok) return { ok: false, error: loaded.error };

  return runLoggedChange(admin, {
    action: "add_url",
    productId,
    productTitle: loaded.title,
    oldValue: null,
    newValue: url.value,
    perform: () => attachImage(productId, url.value, alt.value),
    summary: "Shopify is downloading the picture. It shows up on the product within a few seconds.",
    failurePrefix: "Shopify did not add the picture",
  });
}

/** Adds a picture from a file chosen on the admin's computer. */
export async function uploadImage(formData: FormData): Promise<ImageActionResult> {
  const admin = await checkAdmin();
  if (!admin) return { ok: false, error: NOT_ADMIN };

  const productId = text(formData.get("productId"), 100);
  const rawAlt = text(formData.get("alt"), 5000) ?? "";
  const file = formData.get("file");
  if (!productId || !PRODUCT_GID.test(productId) || typeof file !== "object" || file === null || !("arrayBuffer" in file)) {
    return { ok: false, error: "The request was not valid. Nothing was changed." };
  }

  if (file.size === 0) return { ok: false, error: "The file is empty. Choose a picture first." };
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `The file is ${formatFileSize(file.size)}. Pictures can be at most ${formatFileSize(MAX_UPLOAD_BYTES)} here. Shrink it, or add it by web address instead.`,
    };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) return { ok: false, error: "That file is not a JPEG, PNG, WebP or GIF picture. Nothing was changed." };

  const alt = checkAltText(rawAlt);
  if (!alt.ok) return { ok: false, error: alt.error };

  const loaded = await loadProduct(productId);
  if (!loaded.ok) return { ok: false, error: loaded.error };

  const name = safeFileName(typeof file.name === "string" ? file.name : "", type);
  return runLoggedChange(admin, {
    action: "upload",
    productId,
    productTitle: loaded.title,
    oldValue: null,
    newValue: `Uploaded ${name} (${formatFileSize(bytes.length)})`,
    perform: () => uploadAndAttach(productId, { name, type, bytes }, alt.value),
    summary: "The picture was uploaded. Shopify is preparing it, so it can take a few seconds to show up.",
    failurePrefix: "The picture could not be uploaded",
  });
}

/** Removes one picture from a product. The product itself and its other pictures stay. */
export async function removeImage(input: unknown): Promise<ImageActionResult> {
  const admin = await checkAdmin();
  if (!admin) return { ok: false, error: NOT_ADMIN };

  const record = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const productId = text(record.productId, 100);
  const mediaId = text(record.mediaId, 100);
  if (!productId || !PRODUCT_GID.test(productId) || !mediaId || !IMAGE_GID.test(mediaId)) {
    return { ok: false, error: "The request was not valid. Nothing was changed." };
  }

  const loaded = await loadProduct(productId);
  if (!loaded.ok) return { ok: false, error: loaded.error };

  // Only pictures that really belong to this product can be removed through it.
  let images;
  try {
    images = await getProductMedia(productId);
  } catch {
    return { ok: false, error: "Could not read the pictures from Shopify. Nothing was changed." };
  }
  const image = images?.find((candidate) => candidate.id === mediaId);
  if (!image) return { ok: false, error: "This picture is no longer on the product. Reload the page. Nothing was changed." };

  return runLoggedChange(admin, {
    action: "remove",
    productId,
    productTitle: loaded.title,
    oldValue: image.url ?? image.id,
    newValue: null,
    perform: () => detachImage(productId, mediaId),
    summary: "The picture was removed from the product.",
    failurePrefix: "Shopify did not remove the picture",
  });
}
