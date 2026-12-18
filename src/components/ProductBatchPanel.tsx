"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import type { ApplyResult } from "@/app/admin/actions";
import { applyProductBatch } from "@/app/admin/products/batch-action";
import type { AdminProduct } from "@/lib/admin-products";
import { previewProductBatch, type ProductBatchKind } from "@/lib/product-batch-ops";
import { PRODUCT_STATUSES, STATUS_LABELS, type ProductStatus } from "@/lib/product-edit";

const KIND_LABELS: Record<ProductBatchKind, string> = {
  category: "Move to a category",
  tags_add: "Add a tag",
  tags_remove: "Remove a tag",
  status: "Set the status",
};

const VALUE_LABEL: Record<ProductBatchKind, string> = {
  category: "Category",
  tags_add: "Tag to add",
  tags_remove: "Tag to remove",
  status: "Status",
};

const VALUE_PLACEHOLDER: Record<ProductBatchKind, string> = {
  category: "Pick one or type a new one",
  tags_add: "e.g. Legendary (or several: Greek, Epic)",
  tags_remove: "e.g. Legendary",
  status: "",
};

const VALUE_HINT: Record<ProductBatchKind, string> = {
  category: "Shopify calls this the product type. A new name is created the moment a product uses it.",
  tags_add: "Products that already have the tag are skipped. Capital letters don't matter.",
  tags_remove: "Products without the tag are skipped. Capital letters don't matter.",
  status: "Only active products are shown in the store. Draft and archived products are hidden.",
};

const RESULT_HEADING: Record<ProductBatchKind, string> = {
  category: "Products moved",
  tags_add: "Tags added",
  tags_remove: "Tags removed",
  status: "Status updated",
};

interface ProductBatchPanelProps {
  /** The products ticked in the table above. */
  products: AdminProduct[];
  /** Every product, only used to suggest the categories that already exist. */
  allProducts: AdminProduct[];
  totalCount: number;
  /** Called after a successful run so the table can clear its selection. */
  onApplied: () => void;
  /** Changes whenever the admin changes the selection by hand. Then a pending confirmation or old result is dropped. */
  resetSignal: number;
}

export function ProductBatchPanel({ products, allProducts, totalCount, onApplied, resetSignal }: ProductBatchPanelProps) {
  const [kind, setKind] = useState<ProductBatchKind>("category");
  const [value, setValue] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<{ kind: ProductBatchKind; outcome: ApplyResult } | null>(null);
  const [isPending, startTransition] = useTransition();

  // A confirmation or result only belongs to the selection it was made for.
  const [seenSignal, setSeenSignal] = useState(resetSignal);
  if (seenSignal !== resetSignal) {
    setSeenSignal(resetSignal);
    setConfirming(false);
    setResult(null);
  }

  const knownCategories = useMemo(
    () =>
      [...new Set(allProducts.map((p) => p.productType.trim()).filter((type) => type !== ""))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [allProducts],
  );
  const preview = useMemo(() => previewProductBatch(products, { kind, value }), [products, kind, value]);
  const canApply = products.length > 0 && !preview.operationError && preview.counts.change > 0 && !isPending;

  function touch() {
    setConfirming(false);
    setResult(null);
  }

  function changeKind(next: ProductBatchKind) {
    touch();
    setKind(next);
    setValue(next === "status" ? "ACTIVE" : "");
  }

  function apply() {
    const sent = kind;
    startTransition(async () => {
      try {
        const outcome = await applyProductBatch({ productIds: products.map((p) => p.id), operation: { kind, value } });
        setResult({ kind: sent, outcome });
        if (outcome.ok) {
          setValue(sent === "status" ? "ACTIVE" : "");
          onApplied();
        }
      } catch {
        setResult({
          kind: sent,
          outcome: { ok: false, error: "Something went wrong talking to the server. Check the log before trying again." },
        });
      }
      setConfirming(false);
    });
  }

  const outcome = result?.outcome ?? null;

  return (
    <section aria-labelledby="organise-heading" className="mt-10 rounded-card border border-line bg-surface p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="organise-heading" className="font-display text-3xl font-semibold text-ink">
          Category, tags and status
        </h2>
        <p className="text-sm text-ink-muted" aria-live="polite">
          {products.length === 0 ? "No products selected" : `${products.length} of ${totalCount} selected`}
        </p>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 sm:items-end">
        <div>
          <label htmlFor="organise-kind" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
            What
          </label>
          <select
            id="organise-kind"
            className="field"
            value={kind}
            disabled={isPending}
            onChange={(e) => changeKind(e.target.value as ProductBatchKind)}
          >
            {(Object.keys(KIND_LABELS) as ProductBatchKind[]).map((option) => (
              <option key={option} value={option}>
                {KIND_LABELS[option]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="organise-value" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
            {VALUE_LABEL[kind]}
          </label>
          {kind === "status" ? (
            <select
              id="organise-value"
              className="field"
              value={value}
              disabled={isPending}
              onChange={(e) => {
                touch();
                setValue(e.target.value as ProductStatus);
              }}
            >
              {PRODUCT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          ) : (
            <>
              <input
                id="organise-value"
                className="field"
                type="text"
                maxLength={255}
                autoComplete="off"
                list={kind === "category" ? "organise-categories" : undefined}
                placeholder={VALUE_PLACEHOLDER[kind]}
                value={value}
                disabled={isPending}
                onChange={(e) => {
                  touch();
                  setValue(e.target.value);
                }}
              />
              {kind === "category" ? (
                <datalist id="organise-categories">
                  {knownCategories.map((category) => (
                    <option key={category} value={category} />
                  ))}
                </datalist>
              ) : null}
            </>
          )}
        </div>
      </div>
      <p className="mt-2 text-xs text-ink-dim">{VALUE_HINT[kind]}</p>

      <div className="mt-8" aria-live="polite">
        {products.length === 0 ? (
          <p className="text-sm text-ink-dim">Tick the products you want to change in the table above.</p>
        ) : preview.operationError ? (
          <p className="text-sm text-crimson-300">
            {value.trim() === "" ? "Enter a value to see the preview." : preview.operationError}
          </p>
        ) : (
          <>
            <p className="mb-3 text-sm text-ink-muted">
              <span className="text-ink">{preview.counts.change}</span>{" "}
              {preview.counts.change === 1 ? "product" : "products"} will change
              {" · "}
              <span className="text-ink">{preview.counts.unchanged}</span> unchanged
              {" · "}
              <span className={preview.counts.invalid > 0 ? "text-crimson-300" : "text-ink"}>{preview.counts.invalid}</span>{" "}
              can&apos;t be changed
            </p>
            <div className="overflow-x-auto rounded-card border border-line">
              <table className="w-full min-w-[36rem] text-left text-sm">
                <caption className="sr-only">Preview of the change</caption>
                <thead>
                  <tr className="text-xs uppercase tracking-wider text-ink-dim">
                    <th scope="col" className="px-4 py-3 font-medium">Product</th>
                    <th scope="col" className="px-4 py-3 font-medium">Now</th>
                    <th scope="col" className="px-4 py-3 font-medium">New</th>
                    <th scope="col" className="px-4 py-3 font-medium">Note</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row) => (
                    <tr key={row.productId} className="border-t border-line align-top">
                      <td className="px-4 py-2.5 text-ink">{row.productTitle}</td>
                      <td className="px-4 py-2.5 text-ink-muted">{row.oldValue || "(empty)"}</td>
                      <td className="px-4 py-2.5 text-ink">{row.newValue === null ? "—" : row.newValue || "(empty)"}</td>
                      <td className="px-4 py-2.5 text-xs">
                        {row.status === "invalid" ? (
                          <span className="text-crimson-300">{row.reason}</span>
                        ) : row.status === "unchanged" ? (
                          <span className="text-ink-dim">Unchanged, will be skipped</span>
                        ) : (
                          <span className="text-ink-dim">Will change</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-4" aria-busy={isPending}>
        {confirming ? (
          <>
            <p className="text-sm text-ink">
              This changes {preview.counts.change} {preview.counts.change === 1 ? "product" : "products"} in your live
              Shopify store.
            </p>
            <button type="button" className="btn btn-primary" disabled={isPending} onClick={apply}>
              {isPending ? "Applying…" : "Yes, change them now"}
            </button>
            <button type="button" className="btn btn-ghost" disabled={isPending} onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-primary" disabled={!canApply} onClick={() => setConfirming(true)}>
              Apply changes to Shopify
            </button>
            <p className="text-xs text-ink-dim">
              {canApply
                ? "You will be asked to confirm. Every change is written to the log."
                : "Select products and enter a value to enable this button."}
            </p>
          </>
        )}
      </div>

      <div role="status" aria-live="polite">
        {outcome === null || result === null ? null : outcome.ok ? (
          <div className="mt-6 rounded-card border border-line-strong bg-night px-5 py-4">
            <p className="font-display text-2xl text-ink">
              {outcome.status === "completed"
                ? RESULT_HEADING[result.kind]
                : outcome.status === "partial"
                  ? "Finished, but some changes failed"
                  : "No changes could be applied"}
            </p>
            <p className="mt-1 text-sm text-ink-muted">
              <span className="text-ink">{outcome.counts.ok}</span> changed
              {" · "}
              <span className={outcome.counts.failed > 0 ? "text-crimson-300" : "text-ink"}>{outcome.counts.failed}</span>{" "}
              failed
              {" · "}
              <span className="text-ink">{outcome.counts.skipped}</span> skipped
            </p>
            {outcome.logProblems > 0 ? (
              <p className="mt-2 text-sm text-crimson-300">
                {outcome.logProblems} log {outcome.logProblems === 1 ? "entry" : "entries"} could not be saved. Check the
                batch_log_entries table in Supabase.
              </p>
            ) : null}
            <p className="mt-3 text-sm">
              <Link
                href={`/logs/${outcome.runId}`}
                className="text-crimson-300 underline underline-offset-4 hover:text-crimson-200"
              >
                See exactly what happened in the log
              </Link>
            </p>
          </div>
        ) : (
          <p className="mt-6 text-sm text-crimson-300">{outcome.error}</p>
        )}
      </div>
    </section>
  );
}
