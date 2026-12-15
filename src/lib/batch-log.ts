// src/lib/batch-log.ts
// SERVER ONLY. Writes the Batch Admin log to Supabase (tables batch_runs and
// batch_log_entries, see supabase/schema.sql). Uses the secret key, which is
// the only way to write: the browser can never touch the log.

import { getSupabaseAdmin } from "@/lib/supabase-admin";

export type BatchOperation = "price" | "inventory" | "category";
export type RunResultStatus = "completed" | "partial" | "failed";
export type EntryStatus = "ok" | "failed" | "skipped";

export interface LogActor {
  id: string | null;
  email: string | null;
}

export interface NewLogEntry {
  seq: number;
  productId: string;
  productTitle: string | null;
  variantId: string | null;
  variantTitle: string | null;
  field: string; // "price", later "inventory", "productType", ...
  oldValue: string | null;
  newValue: string | null;
  status: EntryStatus;
  error: string | null;
}

const MAX_TEXT = 500;

function clip(text: string | null): string | null {
  if (text === null) return null;
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text;
}

/** Creates the run row (status "running") and returns its id. Throws on failure. */
export async function startRun(args: {
  operation: BatchOperation;
  params: Record<string, unknown>;
  actor: LogActor;
  totalItems: number;
}): Promise<string> {
  const { data, error } = await getSupabaseAdmin()
    .from("batch_runs")
    .insert({
      operation: args.operation,
      params: args.params,
      actor_id: args.actor.id,
      actor_email: args.actor.email,
      status: "running",
      total_items: args.totalItems,
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(`Could not create the log run: ${error?.message ?? "no data returned"}`);
  }
  return data.id as string;
}

/** Adds entries to a run. Throws on failure so the caller can count log problems. */
export async function addEntries(runId: string, entries: NewLogEntry[]): Promise<void> {
  if (entries.length === 0) return;

  const { error } = await getSupabaseAdmin()
    .from("batch_log_entries")
    .insert(
      entries.map((e) => ({
        run_id: runId,
        seq: e.seq,
        product_id: e.productId,
        product_title: e.productTitle,
        variant_id: e.variantId,
        variant_title: e.variantTitle,
        field: e.field,
        old_value: e.oldValue,
        new_value: e.newValue,
        status: e.status,
        error: clip(e.error),
      })),
    );

  if (error) {
    throw new Error(`Could not write log entries: ${error.message}`);
  }
}

/** Closes the run with its totals. Throws on failure. */
export async function finishRun(
  runId: string,
  result: {
    status: RunResultStatus;
    okCount: number;
    failedCount: number;
    skippedCount: number;
    note: string | null;
  },
): Promise<void> {
  const { error } = await getSupabaseAdmin()
    .from("batch_runs")
    .update({
      status: result.status,
      finished_at: new Date().toISOString(),
      ok_count: result.okCount,
      failed_count: result.failedCount,
      skipped_count: result.skippedCount,
      note: clip(result.note),
    })
    .eq("id", runId);

  if (error) {
    throw new Error(`Could not finish the log run: ${error.message}`);
  }
}
