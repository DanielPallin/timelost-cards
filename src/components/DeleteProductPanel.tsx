"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteProduct, type DeleteProductResult } from "@/app/admin/products/delete-action";
import { deleteConfirmationMatches } from "@/lib/product-edit";

interface DeleteProductPanelProps {
  productId: string;
  /** The title Shopify has right now. The admin has to type it to confirm. */
  title: string;
}

export function DeleteProductPanel({ productId, title }: DeleteProductPanelProps) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<DeleteProductResult | null>(null);
  const [isPending, startTransition] = useTransition();

  const canDelete = deleteConfirmationMatches(title, typed) && !isPending && result?.ok !== true;

  function remove() {
    startTransition(async () => {
      try {
        const outcome = await deleteProduct({ id: productId, typedTitle: typed });
        setResult(outcome);
        if (outcome.ok) router.replace(`/admin?deleted=${outcome.runId}`);
      } catch {
        setResult({
          ok: false,
          error: "Something went wrong talking to the server. Check the log before trying again.",
        });
      }
    });
  }

  return (
    <section
      aria-labelledby="delete-heading"
      className="mt-10 space-y-4 rounded-card border border-crimson-800 bg-crimson-950/40 p-6"
    >
      <h2 id="delete-heading" className="font-display text-2xl text-ink">
        Delete product
      </h2>
      <p className="text-sm text-ink-muted">
        This permanently deletes <span className="text-ink">{title}</span> from Shopify, with its variants and stock.
        It cannot be undone. If you may need it again, set the status to <span className="text-ink">Archived</span> above
        instead.
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (canDelete) remove();
        }}
        className="space-y-4"
        aria-busy={isPending}
      >
        <div>
          <label htmlFor="delete-confirm" className="mb-1.5 block text-xs uppercase tracking-wider text-ink-dim">
            Type the product title to confirm
          </label>
          <input
            id="delete-confirm"
            className="field"
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder={title}
            value={typed}
            disabled={isPending || result?.ok === true}
            onChange={(e) => {
              setResult(null);
              setTyped(e.target.value);
            }}
          />
        </div>

        <button type="submit" className="btn btn-primary" disabled={!canDelete}>
          {isPending ? "Deleting…" : "Delete permanently"}
        </button>
      </form>

      <div role="status" aria-live="polite">
        {result === null ? null : result.ok ? (
          <p className="text-sm text-ink-muted">Deleted. Going back to the Admin Control Panel…</p>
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
