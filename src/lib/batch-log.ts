// src/lib/batch-log.ts
// SERVER ONLY. Writes the Batch Admin log to Supabase (tables batch_runs and
// batch_log_entries, see supabase/schema.sql). Uses the secret key, which is
// the only way to write: the browser can never touch the log.

import { getSupabaseAdmin } from "@/lib/supabase-admin";

export type BatchOperation =
  | "price"
  | "inventory"
  | "category"
  | "product_update"
  | "product_create"
  | "product_delete";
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
  field: string; // "price", "inventory", "title", "productType", "tags", "status", ...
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

// ---------------------------------------------------------------------------
// Reading the log (used by /logs and /logs/[runId])
// ---------------------------------------------------------------------------

export interface RunSummary {
  id: string;
  createdAt: string;
  finishedAt: string | null;
  actorEmail: string | null;
  operation: string;
  params: Record<string, unknown>;
  status: string;
  totalItems: number;
  okCount: number;
  failedCount: number;
  skippedCount: number;
  note: string | null;
}

export interface LogEntryRow {
  id: string;
  seq: number;
  createdAt: string;
  productId: string;
  productTitle: string | null;
  variantId: string | null;
  variantTitle: string | null;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  status: EntryStatus;
  error: string | null;
}

const RUN_COLUMNS =
  "id, created_at, finished_at, actor_email, operation, params, status, total_items, ok_count, failed_count, skipped_count, note";
const ENTRY_COLUMNS =
  "id, seq, created_at, product_id, product_title, variant_id, variant_title, field, old_value, new_value, status, error";

/* eslint-disable @typescript-eslint/no-explicit-any -- rows come from an untyped client */
function toRun(row: any): RunSummary {
  return {
    id: row.id,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
    actorEmail: row.actor_email,
    operation: row.operation,
    params: row.params && typeof row.params === "object" ? row.params : {},
    status: row.status,
    totalItems: row.total_items,
    okCount: row.ok_count,
    failedCount: row.failed_count,
    skippedCount: row.skipped_count,
    note: row.note,
  };
}

function toEntry(row: any): LogEntryRow {
  return {
    id: row.id,
    seq: row.seq,
    createdAt: row.created_at,
    productId: row.product_id,
    productTitle: row.product_title,
    variantId: row.variant_id,
    variantTitle: row.variant_title,
    field: row.field,
    oldValue: row.old_value,
    newValue: row.new_value,
    status: row.status,
    error: row.error,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Newest runs first. Throws if the database cannot be read. */
export async function listRuns(limit = 100): Promise<RunSummary[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("batch_runs")
    .select(RUN_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Could not read the log: ${error.message}`);
  return (data ?? []).map(toRun);
}

/** One run, or null if there is no run with that id. */
export async function getRun(id: string): Promise<RunSummary | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("batch_runs")
    .select(RUN_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(`Could not read the log: ${error.message}`);
  return data ? toRun(data) : null;
}

/** Entries of one run in the order they happened. `truncated` is true at the limit. */
export async function listEntries(
  runId: string,
  limit = 1000,
): Promise<{ entries: LogEntryRow[]; truncated: boolean }> {
  const { data, error } = await getSupabaseAdmin()
    .from("batch_log_entries")
    .select(ENTRY_COLUMNS)
    .eq("run_id", runId)
    .order("seq", { ascending: true })
    .limit(limit);

  if (error) throw new Error(`Could not read the log: ${error.message}`);
  const entries = (data ?? []).map(toEntry);
  return { entries, truncated: entries.length >= limit };
}
