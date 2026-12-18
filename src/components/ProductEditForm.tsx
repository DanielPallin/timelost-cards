"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { updateProduct, type UpdateProductResult } from "@/app/admin/products/actions";
import {
  FIELD_LABELS,
  PRODUCT_STATUSES,
  STATUS_LABELS,
  diffFields,
  parseTags,
  tagsToText,
  validateFields,
  type ProductFields,
  type ProductStatus,
} from "@/lib/product-edit";

interface ProductEditFormProps {
  productId: string;
  handle: string;
  /** What Shopify has right now. */
  current: ProductFields;
  /** Categories already used in the store (suggestions). */
  knownCategories: string[];
  shopifyAdminUrl: string | null;
}

export function ProductEditForm({ productId, handle, current, knownCategories, shopifyAdminUrl }: ProductEditFormProps) {
  const [title, setTitle] = useState(current.title);
  const [productType, setProductType] = useState(current.productType);
  const [tagsText, setTagsText] = useState(tagsToText(current.tags));
  const [status, setStatus] = useState<ProductStatus>(current.status);
  const [result, setResult] = useState<UpdateProductResult | null>(null);
  const [isPending, startTransition] = useTransition();

  const next: ProductFields = useMemo(
    () => ({ title, productType, tags: parseTags(tagsText), status }),
    [title, productType, tagsText, status],
  );
  const changes = useMemo(() => diffFields(current, next), [current, next]);
  const problem = useMemo(() => validateFields(next), [next]);
  const canSave = changes.length > 0 && problem === null && !isPending;

  function edited() {
    setResult(null);
  }

  function save() {
    startTransition(async () => {
      try {
        setResult(await updateProduct({ id: productId, fields: next }));
      } catch {
        setResult({
          ok: false,
          error: "Something went wrong talking to the server. Check the log before trying again.",
        });
      }
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) save();
      }}
      className="space-y-6 rounded-card border border-line bg-surface p-6"
      aria-busy={isPending}
    >
      <p className="text-sm text-ink-dim">
        Web address: <span className="text-ink-muted">/products/{handle}</span>{" "}
        <span className="text-ink-dim">(it stays the same when you rename the product)</span>
        {shopifyAdminUrl ? (
          <>
            {" · "}
            <a
              href={shopifyAdminUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-crimson-300 underline underline-offset-4 hover:text-crimson-200"
            >
              Open in the Shopify admin
            </a>
          </>
        ) : null}
      </p>

      <div>
        <label htmlFor="edit-title" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
          Title
        </label>
        <input
          id="edit-title"
          className="field"
          type="text"
          maxLength={255}
          autoComplete="off"
          value={title}
          disabled={isPending}
          onChange={(e) => {
            edited();
            setTitle(e.target.value);
          }}
        />
      </div>

      <div>
        <label htmlFor="edit-category" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
          Category
        </label>
        <input
          id="edit-category"
          className="field"
          type="text"
          maxLength={255}
          autoComplete="off"
          list="known-categories"
          placeholder="Pick one or type a new one"
          value={productType}
          disabled={isPending}
          onChange={(e) => {
            edited();
            setProductType(e.target.value);
          }}
        />
        <datalist id="known-categories">
          {knownCategories.map((category) => (
            <option key={category} value={category} />
          ))}
        </datalist>
        <p className="mt-1.5 text-xs text-ink-dim">
          Shopify calls this the product type. A new name is created the moment a product uses it.
        </p>
      </div>

      <div>
        <label htmlFor="edit-tags" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
          Tags
        </label>
        <input
          id="edit-tags"
          className="field"
          type="text"
          autoComplete="off"
          placeholder="e.g. Greek, Legendary"
          value={tagsText}
          disabled={isPending}
          onChange={(e) => {
            edited();
            setTagsText(e.target.value);
          }}
        />
        <p className="mt-1.5 text-xs text-ink-dim">Separate tags with commas. The theme (Greek, Nordic, …) is a tag.</p>
        {next.tags.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Tags after saving">
            {next.tags.map((tag) => (
              <li key={tag} className="chip">
                {tag}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div>
        <label htmlFor="edit-status" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
          Status
        </label>
        <select
          id="edit-status"
          className="field"
          value={status}
          disabled={isPending}
          onChange={(e) => {
            edited();
            setStatus(e.target.value as ProductStatus);
          }}
        >
          {PRODUCT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {STATUS_LABELS[value]}
            </option>
          ))}
        </select>
        {status !== "ACTIVE" ? (
          <p className="mt-1.5 text-xs text-gold-400">Only active products are shown in the store.</p>
        ) : null}
      </div>

      <div aria-live="polite">
        {problem ? (
          <p className="text-sm text-crimson-300">{problem}</p>
        ) : changes.length === 0 ? (
          <p className="text-sm text-ink-dim">Nothing changed yet.</p>
        ) : (
          <div>
            <p className="mb-2 text-sm text-ink-muted">
              <span className="text-ink">{changes.length}</span> {changes.length === 1 ? "change" : "changes"} will be saved:
            </p>
            <ul className="space-y-1 text-sm">
              {changes.map((change) => (
                <li key={change.field} className="text-ink-muted">
                  <span className="text-ink">{FIELD_LABELS[change.field]}</span>:{" "}
                  <span className="text-ink-dim">{change.oldValue || "(empty)"}</span> →{" "}
                  <span className="text-ink">{change.newValue || "(empty)"}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="btn btn-primary" disabled={!canSave}>
          {isPending ? "Saving…" : "Save changes to Shopify"}
        </button>
        <Link href="/admin" className="btn btn-ghost">
          Back
        </Link>
      </div>

      <div role="status" aria-live="polite">
        {result === null ? null : result.ok ? (
          <div className="rounded-card border border-line-strong bg-night px-5 py-4">
            <p className="font-display text-2xl text-ink">Saved to Shopify</p>
            <p className="mt-1 text-sm text-ink-muted">
              <span className="text-ink">{result.changed}</span> {result.changed === 1 ? "field" : "fields"} changed.
            </p>
            {result.logProblems > 0 ? (
              <p className="mt-2 text-sm text-crimson-300">
                {result.logProblems} log {result.logProblems === 1 ? "entry" : "entries"} could not be saved. Check
                the batch_log_entries table in Supabase.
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
    </form>
  );
}
