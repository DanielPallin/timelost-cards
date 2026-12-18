"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import type { ApplyResult } from "@/app/admin/actions";
import { applyStockChange } from "@/app/admin/stock-actions";
import type { AdminProduct } from "@/lib/admin-products";
import { previewStockChange, type StockMode } from "@/lib/stock-ops";

const VALUE_PLACEHOLDER: Record<StockMode, string> = {
  set: "e.g. 100",
  add: "e.g. 20 or -5",
};

const VALUE_HINT: Record<StockMode, string> = {
  set: "Every selected variant gets exactly this many in stock.",
  add: "Use a minus sign to remove stock, for example -5 takes 5 away. Stock can't go below 0.",
};

function differenceLabel(oldQuantity: number | null, newQuantity: number | null): string {
  if (oldQuantity === null || newQuantity === null) return "—";
  const diff = newQuantity - oldQuantity;
  if (diff === 0) return "±0";
  return `${diff > 0 ? "+" : "−"}${Math.abs(diff)}`;
}

interface StockPanelProps {
  /** The products ticked in the table above. */
  products: AdminProduct[];
  totalCount: number;
  /** Called after a successful run so the table can clear its selection. */
  onApplied: () => void;
  /** Changes whenever the admin changes the selection by hand. Then a pending confirmation or old result is dropped. */
  resetSignal: number;
}

export function StockPanel({ products, totalCount, onApplied, resetSignal }: StockPanelProps) {
  const [mode, setMode] = useState<StockMode>("add");
  const [value, setValue] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [isPending, startTransition] = useTransition();

  // A confirmation or result only belongs to the selection it was made for.
  const [seenSignal, setSeenSignal] = useState(resetSignal);
  if (seenSignal !== resetSignal) {
    setSeenSignal(resetSignal);
    setConfirming(false);
    setResult(null);
  }

  const preview = useMemo(() => previewStockChange(products, { mode, value }), [products, mode, value]);
  const changingProducts = useMemo(
    () => new Set(preview.rows.filter((r) => r.status === "change").map((r) => r.productId)).size,
    [preview],
  );
  const canApply = products.length > 0 && !preview.operationError && preview.counts.change > 0 && !isPending;

  function touch() {
    setConfirming(false);
    setResult(null);
  }

  function apply() {
    startTransition(async () => {
      try {
        const response = await applyStockChange({
          productIds: products.map((p) => p.id),
          operation: { mode, value },
        });
        setResult(response);
        if (response.ok) {
          setValue("");
          onApplied();
        }
      } catch {
        setResult({
          ok: false,
          error: "Something went wrong talking to the server. Check the log before trying again.",
        });
      }
      setConfirming(false);
    });
  }

  return (
    <section
      aria-labelledby="stock-heading"
      className="mt-10 rounded-card border border-line bg-surface p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="stock-heading" className="font-display text-3xl font-semibold text-ink">
          Change stock
        </h2>
        <p className="text-sm text-ink-muted" aria-live="polite">
          {products.length === 0
            ? "No products selected"
            : `${products.length} of ${totalCount} selected`}
        </p>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 sm:items-end">
        <div>
          <label htmlFor="stock-mode" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
            How
          </label>
          <select
            id="stock-mode"
            className="field"
            value={mode}
            disabled={isPending}
            onChange={(e) => {
              touch();
              setMode(e.target.value as StockMode);
            }}
          >
            <option value="add">Add or remove (+ / −)</option>
            <option value="set">Set exact stock</option>
          </select>
        </div>
        <div>
          <label htmlFor="stock-value" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
            Value
          </label>
          <input
            id="stock-value"
            className="field"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder={VALUE_PLACEHOLDER[mode]}
            value={value}
            disabled={isPending}
            onChange={(e) => {
              touch();
              setValue(e.target.value);
            }}
          />
        </div>
      </div>
      <p className="mt-2 text-xs text-ink-dim">{VALUE_HINT[mode]}</p>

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
              {preview.counts.change === 1 ? "variant" : "variants"} will change
              {" · "}
              <span className="text-ink">{preview.counts.unchanged}</span> unchanged
              {" · "}
              <span className={preview.counts.invalid > 0 ? "text-crimson-300" : "text-ink"}>
                {preview.counts.invalid}
              </span>{" "}
              can&apos;t be changed
            </p>
            <div className="overflow-x-auto rounded-card border border-line">
              <table className="w-full min-w-[36rem] text-left text-sm">
                <caption className="sr-only">Preview of the stock change</caption>
                <thead>
                  <tr className="text-xs uppercase tracking-wider text-ink-dim">
                    <th scope="col" className="px-4 py-3 font-medium">Product</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Now</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">New</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Difference</th>
                    <th scope="col" className="px-4 py-3 font-medium">Note</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row) => (
                    <tr key={row.variantId} className="border-t border-line align-top">
                      <td className="px-4 py-2.5">
                        <span className="block text-ink">{row.productTitle}</span>
                        {row.variantTitle !== "Default Title" ? (
                          <span className="block text-xs text-ink-dim">{row.variantTitle}</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-ink-muted">
                        {row.oldQuantity ?? "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-ink">{row.newQuantity ?? "—"}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-ink-muted">
                        {differenceLabel(row.oldQuantity, row.newQuantity)}
                      </td>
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
              This changes the stock of {preview.counts.change}{" "}
              {preview.counts.change === 1 ? "variant" : "variants"} on {changingProducts}{" "}
              {changingProducts === 1 ? "product" : "products"} in your live Shopify store.
            </p>
            <button type="button" className="btn btn-primary" disabled={isPending} onClick={apply}>
              {isPending ? "Applying…" : "Yes, change stock now"}
            </button>
            <button type="button" className="btn btn-ghost" disabled={isPending} onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canApply}
              onClick={() => setConfirming(true)}
            >
              Change stock in Shopify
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
        {result === null ? null : result.ok ? (
          <div className="mt-6 rounded-card border border-line-strong bg-night px-5 py-4">
            <p className="font-display text-2xl text-ink">
              {result.status === "completed"
                ? "Stock updated"
                : result.status === "partial"
                  ? "Finished, but some changes failed"
                  : "No changes could be applied"}
            </p>
            <p className="mt-1 text-sm text-ink-muted">
              <span className="text-ink">{result.counts.ok}</span> changed
              {" · "}
              <span className={result.counts.failed > 0 ? "text-crimson-300" : "text-ink"}>
                {result.counts.failed}
              </span>{" "}
              failed
              {" · "}
              <span className="text-ink">{result.counts.skipped}</span> skipped
            </p>
            {result.logProblems > 0 ? (
              <p className="mt-2 text-sm text-crimson-300">
                {result.logProblems} log {result.logProblems === 1 ? "entry" : "entries"} could not be
                saved. Check the batch_log_entries table in Supabase.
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
          <p className="mt-6 text-sm text-crimson-300">{result.error}</p>
        )}
      </div>
    </section>
  );
}
