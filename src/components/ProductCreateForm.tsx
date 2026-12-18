"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { createProduct, type CreateProductResult } from "@/app/admin/products/create-action";
import { NEW_PRODUCT_LABELS, plannedFields, validateNewProduct } from "@/lib/product-create";
import { PRODUCT_STATUSES, STATUS_LABELS, parseTags, type ProductFields, type ProductStatus } from "@/lib/product-edit";

interface ProductCreateFormProps {
  /** Categories already used in the store (suggestions). */
  knownCategories: string[];
}

export function ProductCreateForm({ knownCategories }: ProductCreateFormProps) {
  const [title, setTitle] = useState("");
  const [productType, setProductType] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [priceText, setPriceText] = useState("");
  const [status, setStatus] = useState<ProductStatus>("DRAFT");
  const [result, setResult] = useState<CreateProductResult | null>(null);
  const [isPending, startTransition] = useTransition();

  const fields: ProductFields = useMemo(
    () => ({ title, productType, tags: parseTags(tagsText), status }),
    [title, productType, tagsText, status],
  );
  const problem = useMemo(() => validateNewProduct(fields, priceText), [fields, priceText]);
  const planned = useMemo(() => plannedFields(fields, priceText), [fields, priceText]);
  const created = result?.ok === true;
  const canCreate = problem === null && !isPending && !created;

  function edited() {
    if (!created) setResult(null);
  }

  function reset() {
    setTitle("");
    setProductType("");
    setTagsText("");
    setPriceText("");
    setStatus("DRAFT");
    setResult(null);
  }

  function create() {
    startTransition(async () => {
      try {
        setResult(await createProduct({ fields, price: priceText }));
      } catch {
        setResult({
          ok: false,
          error: "Something went wrong talking to the server. Check the log before trying again.",
        });
      }
    });
  }

  const locked = isPending || created;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (canCreate) create();
      }}
      className="space-y-6 rounded-card border border-line bg-surface p-6"
      aria-busy={isPending}
    >
      <div>
        <label htmlFor="new-title" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
          Title
        </label>
        <input
          id="new-title"
          className="field"
          type="text"
          autoComplete="off"
          placeholder="e.g. Time-Lost Aztec Pack"
          value={title}
          disabled={locked}
          onChange={(e) => {
            edited();
            setTitle(e.target.value);
          }}
        />
      </div>

      <div>
        <label htmlFor="new-category" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
          Category
        </label>
        <input
          id="new-category"
          className="field"
          type="text"
          list="known-categories"
          autoComplete="off"
          placeholder="Pick one or type a new one"
          value={productType}
          disabled={locked}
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
        <label htmlFor="new-tags" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
          Tags
        </label>
        <input
          id="new-tags"
          className="field"
          type="text"
          autoComplete="off"
          placeholder="e.g. Aztec, Legendary"
          value={tagsText}
          disabled={locked}
          onChange={(e) => {
            edited();
            setTagsText(e.target.value);
          }}
        />
        <p className="mt-1.5 text-xs text-ink-dim">Separate tags with commas. The theme (Greek, Nordic, …) is a tag.</p>
        {fields.tags.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Tags after saving">
            {fields.tags.map((tag) => (
              <li key={tag} className="chip">
                {tag}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div>
        <label htmlFor="new-price" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
          Price
        </label>
        <input
          id="new-price"
          className="field"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="e.g. 69.99"
          value={priceText}
          disabled={locked}
          onChange={(e) => {
            edited();
            setPriceText(e.target.value);
          }}
        />
        <p className="mt-1.5 text-xs text-ink-dim">In the store&apos;s currency. A comma or a dot both work.</p>
      </div>

      <div>
        <label htmlFor="new-status" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
          Status
        </label>
        <select
          id="new-status"
          className="field"
          value={status}
          disabled={locked}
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
        {status === "ACTIVE" ? (
          <p className="mt-1.5 text-xs text-gold-400">The product will be shown in the store right away.</p>
        ) : null}
      </div>

      <div aria-live="polite">
        {title.trim() === "" && priceText.trim() === "" ? (
          <p className="text-sm text-ink-dim">Fill in a title and a price to create the product.</p>
        ) : problem ? (
          <p className="text-sm text-crimson-300">{problem}</p>
        ) : (
          <div>
            <p className="mb-2 text-sm text-ink-muted">This will be created in Shopify:</p>
            <ul className="space-y-1 text-sm">
              {planned.map((item) => (
                <li key={item.field} className="text-ink-muted">
                  <span className="text-ink">{NEW_PRODUCT_LABELS[item.field]}</span>:{" "}
                  <span className="text-ink">
                    {item.field === "status" ? STATUS_LABELS[item.value as ProductStatus] : item.value}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-ink-dim">
              Stock is not tracked yet, and pictures can be added in the Shopify admin for now.
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="btn btn-primary" disabled={!canCreate}>
          {isPending ? "Creating…" : "Create product in Shopify"}
        </button>
        <Link href="/admin" className="btn btn-ghost">
          Back
        </Link>
      </div>

      <div role="status" aria-live="polite">
        {result === null ? null : result.ok ? (
          <div className="rounded-card border border-line-strong bg-night px-5 py-4">
            <p className="font-display text-2xl text-ink">
              {result.status === "completed" ? "Product created in Shopify" : "Product created, but not everything was set"}
            </p>
            {result.warnings.map((warning) => (
              <p key={warning} className="mt-2 text-sm text-crimson-300">
                {warning}
              </p>
            ))}
            {result.logProblems > 0 ? (
              <p className="mt-2 text-sm text-crimson-300">
                {result.logProblems} log {result.logProblems === 1 ? "entry" : "entries"} could not be saved. Check
                the batch_log_entries table in Supabase.
              </p>
            ) : null}
            <p className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <Link
                href={`/admin/products/${result.productId.split("/").pop()}`}
                className="text-crimson-300 underline underline-offset-4 hover:text-crimson-200"
              >
                Edit this product
              </Link>
              <Link
                href={`/logs/${result.runId}`}
                className="text-crimson-300 underline underline-offset-4 hover:text-crimson-200"
              >
                See exactly what happened in the log
              </Link>
              <button
                type="button"
                onClick={reset}
                className="text-crimson-300 underline underline-offset-4 hover:text-crimson-200"
              >
                Add another product
              </button>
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
