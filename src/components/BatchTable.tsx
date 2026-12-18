"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { applyPriceChange, type ApplyResult } from "@/app/admin/actions";
import { ProductBatchPanel } from "@/components/ProductBatchPanel";
import { StockPanel } from "@/components/StockPanel";
import type { AdminProduct } from "@/lib/admin-products";
import {
  parseHundredths,
  previewPriceChange,
  type PriceMode,
  type PriceRounding,
} from "@/lib/price-ops";

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: "border-rarity-uncommon/50 text-rarity-uncommon",
  DRAFT: "border-gold-500/60 text-gold-400",
  ARCHIVED: "border-line-strong text-ink-dim",
};

const VALUE_PLACEHOLDER: Record<PriceMode, string> = {
  percent: "e.g. 10 or -5",
  amount: "e.g. 20 or -15",
  set: "e.g. 149",
};

const VALUE_HINT: Record<PriceMode, string> = {
  percent: "Use a minus sign to lower prices, for example -10 takes 10% off.",
  amount: "Use a minus sign to lower prices, for example -15 takes 15 off.",
  set: "Every selected variant gets exactly this price.",
};

function formatMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat("en", { style: "currency", currency }).format(amount);
}

function priceLabel(product: AdminProduct, currency: string): string {
  const prices = product.variants.map((v) => Number(v.price)).filter((n) => !Number.isNaN(n));
  if (prices.length === 0) return "—";
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max
    ? formatMoney(min, currency)
    : `${formatMoney(min, currency)} – ${formatMoney(max, currency)}`;
}

function stockLabel(product: AdminProduct): string {
  const tracked = product.variants.filter((v) => v.tracked);
  if (tracked.length === 0) return "Not tracked";
  const total = tracked.reduce((sum, v) => sum + (v.inventoryQuantity ?? 0), 0);
  return String(total);
}

function differenceLabel(oldPrice: string, newPrice: string | null, currency: string): string {
  if (newPrice === null) return "—";
  const before = parseHundredths(oldPrice, false);
  const after = parseHundredths(newPrice, false);
  if (before === null || after === null) return "—";
  const diff = after - before;
  if (diff === 0) return "±0";
  const sign = diff > 0 ? "+" : "−";
  return `${sign}${formatMoney(Math.abs(diff) / 100, currency)}`;
}

interface BatchTableProps {
  products: AdminProduct[];
  currencyCode: string;
}

export function BatchTable({ products, currencyCode }: BatchTableProps) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [mode, setMode] = useState<PriceMode>("percent");
  const [value, setValue] = useState("");
  const [rounding, setRounding] = useState<PriceRounding>("cents");
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [selectionChanges, setSelectionChanges] = useState(0);
  const [isPending, startTransition] = useTransition();

  const allSelected = products.length > 0 && selected.size === products.length;
  const someSelected = selected.size > 0 && !allSelected;

  const selectedProducts = useMemo(
    () => products.filter((p) => selected.has(p.id)),
    [products, selected],
  );

  const preview = useMemo(
    () => previewPriceChange(selectedProducts, { mode, value, rounding }),
    [selectedProducts, mode, value, rounding],
  );

  const changingProducts = useMemo(
    () => new Set(preview.rows.filter((r) => r.status === "change").map((r) => r.productId)).size,
    [preview],
  );
  const canApply =
    selected.size > 0 && !preview.operationError && preview.counts.change > 0 && !isPending;

  // Any edit cancels a pending confirmation and hides the last result.
  function touch() {
    setConfirming(false);
    setResult(null);
  }

  // Same, for the stock panel below, whenever the selection is changed by hand.
  function selectionChanged() {
    touch();
    setSelectionChanges((n) => n + 1);
  }

  function apply() {
    startTransition(async () => {
      try {
        const response = await applyPriceChange({
          productIds: [...selected],
          operation: { mode, value, rounding },
        });
        setResult(response);
        if (response.ok) {
          // Start clean so the same change cannot be applied twice by accident.
          setSelected(new Set());
          setValue("");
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

  function toggleOne(id: string) {
    selectionChanged();
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    selectionChanged();
    setSelected(allSelected ? new Set() : new Set(products.map((p) => p.id)));
  }

  return (
    <>
      <div className="relative overflow-x-auto rounded-card border border-line bg-surface">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <caption className="sr-only">All products in the store. Tick the ones to change.</caption>
          <thead>
            <tr className="text-xs uppercase tracking-wider text-ink-dim">
              <th scope="col" className="px-4 py-3 font-medium">
                <label className="flex cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-4 accent-crimson-500"
                    checked={allSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someSelected;
                    }}
                    onChange={toggleAll}
                    aria-label="Select all products"
                  />
                  Product
                </label>
              </th>
              <th scope="col" className="px-4 py-3 font-medium">Status</th>
              <th scope="col" className="px-4 py-3 font-medium">Category</th>
              <th scope="col" className="px-4 py-3 font-medium">Tags</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Price</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Stock</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                <span className="sr-only">Edit</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => {
              const isSelected = selected.has(product.id);
              return (
                <tr
                  key={product.id}
                  className={`border-t border-line align-top ${
                    isSelected ? "bg-crimson-950/70" : "hover:bg-raised/60"
                  }`}
                >
                  <td className="px-4 py-3">
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 accent-crimson-500"
                        checked={isSelected}
                        onChange={() => toggleOne(product.id)}
                        aria-label={`Select ${product.title}`}
                      />
                      <span>
                        <span className="block font-medium text-ink">{product.title}</span>
                        <span className="block text-xs text-ink-dim">{product.handle}</span>
                      </span>
                    </label>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-xs ${
                        STATUS_STYLES[product.status] ?? STATUS_STYLES.ARCHIVED
                      }`}
                    >
                      {product.status.charAt(0) + product.status.slice(1).toLowerCase()}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-ink-muted">
                    {product.productType || <span className="text-ink-dim">Not set</span>}
                  </td>
                  <td className="px-4 py-3">
                    {product.tags.length === 0 ? (
                      <span className="text-ink-dim">—</span>
                    ) : (
                      <ul className="flex flex-wrap gap-1.5">
                        {product.tags.map((tag) => (
                          <li key={tag} className="chip">
                            {tag}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink">
                    {priceLabel(product, currencyCode)}
                    {product.variants.length > 1 || product.hasMoreVariants ? (
                      <p className="text-xs text-ink-dim">
                        {product.hasMoreVariants ? "10+" : product.variants.length} variants
                      </p>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink-muted">
                    {stockLabel(product)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <Link
                      href={`/admin/products/${product.id.split("/").pop()}`}
                      className="text-crimson-300 underline-offset-4 hover:text-crimson-200 hover:underline"
                      aria-label={`Edit ${product.title}`}
                    >
                      Edit
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section
        aria-labelledby="price-heading"
        className="mt-10 rounded-card border border-line bg-surface p-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="price-heading" className="font-display text-3xl font-semibold text-ink">
            Change prices
          </h2>
          <div className="flex items-center gap-4 text-sm">
            <p className="text-ink-muted" aria-live="polite">
              {selected.size === 0
                ? "No products selected"
                : `${selected.size} of ${products.length} selected`}
            </p>
            {selected.size > 0 ? (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={isPending}
                onClick={() => {
                  selectionChanged();
                  setSelected(new Set());
                }}
              >
                Clear selection
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <label htmlFor="price-mode" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
              How
            </label>
            <select
              id="price-mode"
              className="field"
              value={mode}
              disabled={isPending}
              onChange={(e) => {
                touch();
                setMode(e.target.value as PriceMode);
              }}
            >
              <option value="percent">Change by percent (%)</option>
              <option value="amount">Change by amount ({currencyCode})</option>
              <option value="set">Set exact price ({currencyCode})</option>
            </select>
          </div>
          <div>
            <label htmlFor="price-value" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
              Value
            </label>
            <input
              id="price-value"
              className="field"
              type="text"
              inputMode="decimal"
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
          <label className="flex cursor-pointer items-center gap-2 pb-2.5 text-sm text-ink-muted">
            <input
              type="checkbox"
              className="size-4 accent-crimson-500"
              checked={rounding === "whole"}
              disabled={isPending}
              onChange={(e) => {
                touch();
                setRounding(e.target.checked ? "whole" : "cents");
              }}
            />
            Round to whole {currencyCode}
          </label>
        </div>
        <p className="mt-2 text-xs text-ink-dim">{VALUE_HINT[mode]}</p>

        <div className="mt-8" aria-live="polite">
          {selected.size === 0 ? (
            <p className="text-sm text-ink-dim">Tick the products you want to change in the table above.</p>
          ) : preview.operationError ? (
            <p className="text-sm text-crimson-300">
              {value.trim() === "" ? "Enter a value to see the preview." : preview.operationError}
            </p>
          ) : (
            <>
              <p className="mb-3 text-sm text-ink-muted">
                <span className="text-ink">{preview.counts.change}</span>{" "}
                {preview.counts.change === 1 ? "price" : "prices"} will change
                {" · "}
                <span className="text-ink">{preview.counts.unchanged}</span> unchanged
                {" · "}
                <span className={preview.counts.invalid > 0 ? "text-crimson-300" : "text-ink"}>
                  {preview.counts.invalid}
                </span>{" "}
                can&apos;t be changed
              </p>
              <div className="relative overflow-x-auto rounded-card border border-line">
                <table className="w-full min-w-[36rem] text-left text-sm">
                  <caption className="sr-only">Preview of the price change</caption>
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
                          {formatMoney(Number(row.oldPrice), currencyCode)}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-ink">
                          {row.newPrice === null ? "—" : formatMoney(Number(row.newPrice), currencyCode)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-ink-muted">
                          {differenceLabel(row.oldPrice, row.newPrice, currencyCode)}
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
                This changes {preview.counts.change} {preview.counts.change === 1 ? "price" : "prices"} on{" "}
                {changingProducts} {changingProducts === 1 ? "product" : "products"} in your live Shopify store.
              </p>
              <button type="button" className="btn btn-primary" disabled={isPending} onClick={apply}>
                {isPending ? "Applying…" : "Yes, apply now"}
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
                Apply to Shopify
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
                  ? "All changes applied"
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

      <StockPanel
        products={selectedProducts}
        totalCount={products.length}
        onApplied={() => setSelected(new Set())}
        resetSignal={selectionChanges}
      />

      <ProductBatchPanel
        products={selectedProducts}
        allProducts={products}
        totalCount={products.length}
        onApplied={() => setSelected(new Set())}
        resetSignal={selectionChanges}
      />
    </>
  );
}
