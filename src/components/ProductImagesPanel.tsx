"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import {
  addImageFromUrl,
  removeImage,
  uploadImage,
  type ImageActionResult,
} from "@/app/admin/products/image-actions";
import type { AdminProductImage } from "@/lib/admin-products";
import { formatFileSize, MAX_ALT_LENGTH, MAX_UPLOAD_BYTES } from "@/lib/product-images";

interface ProductImagesPanelProps {
  productId: string;
  /** Null when Shopify could not be asked for the pictures. */
  images: AdminProductImage[] | null;
}

const STATUS_NOTES: Record<string, string> = {
  UPLOADED: "Waiting for Shopify",
  PROCESSING: "Shopify is preparing it",
  FAILED: "Shopify could not use this file",
};

export function ProductImagesPanel({ productId, images }: ProductImagesPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [result, setResult] = useState<ImageActionResult | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [urlAlt, setUrlAlt] = useState("");
  const [fileAlt, setFileAlt] = useState("");
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const resultBox = useRef<HTMLDivElement>(null);

  function run(task: () => Promise<ImageActionResult>, onSuccess?: () => void) {
    setResult(null);
    setConfirmingId(null);
    startTransition(async () => {
      try {
        const outcome = await task();
        setResult(outcome);
        // The message sits under both forms, so bring it into view after a change made higher up.
        requestAnimationFrame(() => resultBox.current?.scrollIntoView({ block: "nearest" }));
        if (outcome.ok) {
          onSuccess?.();
          router.refresh();
        }
      } catch {
        setResult({
          ok: false,
          error: "Something went wrong talking to the server. Check the log before trying again.",
        });
      }
    });
  }

  function addByUrl() {
    run(
      () => addImageFromUrl({ productId, url, alt: urlAlt }),
      () => {
        setUrl("");
        setUrlAlt("");
      },
    );
  }

  function upload() {
    const file = fileInput.current?.files?.[0];
    if (!file) {
      setFileProblem("Choose a picture first.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setFileProblem(
        `That file is ${formatFileSize(file.size)}. The limit is ${formatFileSize(MAX_UPLOAD_BYTES)}. Shrink it, or add it by web address.`,
      );
      return;
    }
    setFileProblem(null);

    const form = new FormData();
    form.set("productId", productId);
    form.set("alt", fileAlt);
    form.set("file", file);
    run(
      () => uploadImage(form),
      () => {
        setFileAlt("");
        if (fileInput.current) fileInput.current.value = "";
      },
    );
  }

  return (
    <section aria-labelledby="pictures-heading" className="mt-10 space-y-6 rounded-card border border-line bg-surface p-6">
      <div>
        <h2 id="pictures-heading" className="font-display text-2xl text-ink">
          Pictures
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          The first picture is the one shown on the store cards. New pictures are added at the end, so to change the
          main picture, remove the old one and the next one takes its place.
        </p>
      </div>

      {images === null ? (
        <p role="alert" className="text-sm text-crimson-300">
          Could not load the pictures from Shopify. Reload the page to try again.
        </p>
      ) : images.length === 0 ? (
        <p className="text-sm text-ink-dim">This product has no pictures yet.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2" aria-label="Current pictures">
          {images.map((image, index) => (
            <li key={image.id} className="flex gap-4 rounded-card border border-line bg-night p-3">
              <div className="relative h-24 w-20 shrink-0 overflow-hidden rounded-md border border-line bg-surface">
                {image.url ? (
                  <Image src={image.url} alt="" fill sizes="80px" className="object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center px-1 text-center text-[0.65rem] text-ink-dim">
                    {image.type === "IMAGE" ? "Preparing…" : "No preview"}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-wider text-ink-dim">
                  {index === 0 ? "Main picture" : `Picture ${index + 1}`}
                </p>
                <p className="mt-1 break-words text-sm text-ink-muted">{image.alt || "(no description)"}</p>
                {STATUS_NOTES[image.status] ? (
                  <p className={`mt-1 text-xs ${image.status === "FAILED" ? "text-crimson-300" : "text-gold-400"}`}>
                    {STATUS_NOTES[image.status]}
                  </p>
                ) : null}

                {image.type !== "IMAGE" ? (
                  <p className="mt-2 text-xs text-ink-dim">Not a picture. Manage it in the Shopify admin.</p>
                ) : confirmingId === image.id ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={isPending}
                      onClick={() => run(() => removeImage({ productId, mediaId: image.id }))}
                    >
                      {isPending ? "Removing…" : "Yes, remove"}
                    </button>
                    <button type="button" className="btn btn-ghost" disabled={isPending} onClick={() => setConfirmingId(null)}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="mt-2 text-sm text-crimson-300 underline underline-offset-4 hover:text-crimson-200 disabled:opacity-50"
                    disabled={isPending}
                    onClick={() => {
                      setResult(null);
                      setConfirmingId(image.id);
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!isPending && url.trim() !== "") addByUrl();
        }}
        className="space-y-3 border-t border-line pt-6"
        aria-busy={isPending}
      >
        <h3 className="text-xs uppercase tracking-wider text-ink-dim">Add by web address</h3>
        <div>
          <label htmlFor="picture-url" className="mb-1.5 block text-sm text-ink-muted">
            Picture address
          </label>
          <input
            id="picture-url"
            className="field"
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://example.com/picture.jpg"
            value={url}
            disabled={isPending}
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="picture-url-alt" className="mb-1.5 block text-sm text-ink-muted">
            Description (optional)
          </label>
          <input
            id="picture-url-alt"
            className="field"
            type="text"
            maxLength={MAX_ALT_LENGTH}
            autoComplete="off"
            placeholder="What the picture shows, for screen readers"
            value={urlAlt}
            disabled={isPending}
            onChange={(e) => setUrlAlt(e.target.value)}
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={isPending || url.trim() === ""}>
          {isPending ? "Working…" : "Add picture"}
        </button>
      </form>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!isPending) upload();
        }}
        className="space-y-3 border-t border-line pt-6"
        aria-busy={isPending}
      >
        <h3 className="text-xs uppercase tracking-wider text-ink-dim">Upload a file</h3>
        <div>
          <label htmlFor="picture-file" className="mb-1.5 block text-sm text-ink-muted">
            Picture file (JPEG, PNG, WebP or GIF, at most {formatFileSize(MAX_UPLOAD_BYTES)})
          </label>
          <input
            id="picture-file"
            ref={fileInput}
            className="field"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            disabled={isPending}
            onChange={() => setFileProblem(null)}
          />
          {fileProblem ? <p className="mt-1.5 text-sm text-crimson-300">{fileProblem}</p> : null}
        </div>
        <div>
          <label htmlFor="picture-file-alt" className="mb-1.5 block text-sm text-ink-muted">
            Description (optional)
          </label>
          <input
            id="picture-file-alt"
            className="field"
            type="text"
            maxLength={MAX_ALT_LENGTH}
            autoComplete="off"
            placeholder="What the picture shows, for screen readers"
            value={fileAlt}
            disabled={isPending}
            onChange={(e) => setFileAlt(e.target.value)}
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={isPending}>
          {isPending ? "Uploading…" : "Upload picture"}
        </button>
      </form>

      <div ref={resultBox} role="status" aria-live="polite">
        {result === null ? null : result.ok ? (
          <div className="rounded-card border border-line-strong bg-night px-5 py-4">
            <p className="font-display text-2xl text-ink">Done</p>
            <p className="mt-1 text-sm text-ink-muted">{result.summary}</p>
            {result.logProblems > 0 ? (
              <p className="mt-2 text-sm text-crimson-300">
                {result.logProblems} log {result.logProblems === 1 ? "entry" : "entries"} could not be saved. Check the
                batch_log_entries table in Supabase.
              </p>
            ) : null}
            <p className="mt-3 text-sm">
              <Link
                href={`/logs/${result.runId}`}
                className="text-crimson-300 underline underline-offset-4 hover:text-crimson-200"
              >
                See exactly what happened in the log
              </Link>
            </p>
          </div>
        ) : (
          <div>
            <p className="text-sm text-crimson-300">{result.error}</p>
            {result.runId ? (
              <p className="mt-2 text-sm">
                <Link
                  href={`/logs/${result.runId}`}
                  className="text-crimson-300 underline underline-offset-4 hover:text-crimson-200"
                >
                  See the log entry
                </Link>
              </p>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
