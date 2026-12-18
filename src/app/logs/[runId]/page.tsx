import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getRun, listEntries, type LogEntryRow, type RunSummary } from "@/lib/batch-log";
import {
  ENTRY_STATUS_STYLES,
  RUN_STATUS_STYLES,
  capitalise,
  describeRun,
  formatDuration,
  formatTime,
  operationLabel,
  runStatusLabel,
} from "@/lib/log-format";

export const metadata: Metadata = {
  title: "Run details",
  robots: { index: false, follow: false },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILTERS = ["all", "ok", "failed", "skipped"] as const;
type Filter = (typeof FILTERS)[number];

export default async function RunDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ runId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  // Wait for a real request, so the build never calls the database.
  await connection();

  const { runId } = await params;

  // Admins only (checked before anything else, so strangers learn nothing).
  await requireAdmin(UUID.test(runId) ? `/logs/${runId}` : "/logs");
  if (!UUID.test(runId)) notFound();

  const { status } = await searchParams;
  const filter: Filter = FILTERS.find((f) => f === status) ?? "all";

  let run: RunSummary | null = null;
  let entries: LogEntryRow[] = [];
  let truncated = false;
  let errorMessage: string | null = null;
  try {
    run = await getRun(runId);
    if (run) ({ entries, truncated } = await listEntries(runId));
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : "Unknown error";
  }

  if (!errorMessage && !run) notFound();

  if (errorMessage || !run) {
    return (
      <main className="mx-auto max-w-6xl px-6 py-14">
        <div role="alert" className="rounded-card border border-crimson-700 bg-crimson-950 px-6 py-8">
          <p className="font-display text-2xl text-ink">Could not read the log</p>
          <p className="mt-2 text-sm text-ink-muted">Try again, or check the Supabase values in .env.local.</p>
          {process.env.NODE_ENV === "development" && errorMessage ? (
            <pre className="mt-4 overflow-x-auto whitespace-pre-wrap text-xs text-crimson-300">
              {errorMessage}
            </pre>
          ) : null}
        </div>
      </main>
    );
  }

  const label = runStatusLabel(run.status, run.createdAt);
  const duration = formatDuration(run.createdAt, run.finishedAt);
  const countOf = (f: Filter) => (f === "all" ? entries.length : entries.filter((e) => e.status === f).length);
  const shown = filter === "all" ? entries : entries.filter((e) => e.status === filter);

  return (
    <main className="mx-auto max-w-6xl px-6 py-14">
      <Link href="/logs" className="text-sm text-ink-muted underline-offset-4 hover:text-crimson-300 hover:underline">
        ← All runs
      </Link>

      <header className="mt-6 mb-8">
        <p className="eyebrow">Run</p>
        <h1 className="mt-3 font-display text-5xl font-semibold tracking-tight text-ink">
          {operationLabel(run.operation)}
        </h1>
        <p className="mt-3 text-ink-muted">{describeRun(run.operation, run.params)}</p>
      </header>

      <section aria-label="Run summary" className="mb-10 rounded-card border border-line bg-surface p-6">
        <dl className="grid gap-x-8 gap-y-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs uppercase tracking-wider text-ink-dim">Result</dt>
            <dd className="mt-1.5">
              <span
                className={`inline-block rounded-full border px-2 py-0.5 text-xs ${
                  RUN_STATUS_STYLES[label] ?? RUN_STATUS_STYLES.running
                }`}
              >
                {capitalise(label)}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-ink-dim">Started</dt>
            <dd className="mt-1.5 text-ink">{formatTime(run.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-ink-dim">Finished</dt>
            <dd className="mt-1.5 text-ink">
              {run.finishedAt ? formatTime(run.finishedAt) : "—"}
              {duration ? <span className="text-ink-dim"> ({duration})</span> : null}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-ink-dim">By</dt>
            <dd className="mt-1.5 text-ink">{run.actorEmail ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-ink-dim">Changed</dt>
            <dd className="mt-1.5 tabular-nums text-ink">{run.okCount}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-ink-dim">Failed</dt>
            <dd className={`mt-1.5 tabular-nums ${run.failedCount > 0 ? "text-crimson-300" : "text-ink"}`}>
              {run.failedCount}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-ink-dim">Skipped</dt>
            <dd className="mt-1.5 tabular-nums text-ink">{run.skippedCount}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-ink-dim">Items in run</dt>
            <dd className="mt-1.5 tabular-nums text-ink">{run.totalItems}</dd>
          </div>
        </dl>
        {run.note ? <p className="mt-5 text-sm text-gold-400">Note: {run.note}</p> : null}
        <p className="mt-5 break-all text-xs text-ink-dim">Run id {run.id}</p>
      </section>

      <nav aria-label="Filter entries" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={f === "all" ? `/logs/${run.id}` : `/logs/${run.id}?status=${f}`}
            aria-current={filter === f ? "page" : undefined}
            className={`chip ${filter === f ? "border-crimson-500 text-ink" : ""}`}
          >
            {capitalise(f)} ({countOf(f)})
          </Link>
        ))}
      </nav>

      {entries.length === 0 ? (
        <div className="rounded-card border border-dashed border-line-strong px-6 py-12 text-center">
          <p className="font-display text-2xl text-ink">No entries saved for this run</p>
          <p className="mt-2 text-sm text-ink-muted">
            {run.status === "running" || label === "interrupted"
              ? "The run did not finish, so it may have stopped before anything was logged."
              : "Nothing was logged for this run."}
          </p>
        </div>
      ) : shown.length === 0 ? (
        <p className="text-sm text-ink-muted">No entries with this result.</p>
      ) : (
        <div className="overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <caption className="sr-only">Every item this run touched</caption>
            <thead>
              <tr className="text-xs uppercase tracking-wider text-ink-dim">
                <th scope="col" className="px-4 py-3 text-right font-medium">#</th>
                <th scope="col" className="px-4 py-3 font-medium">Product</th>
                <th scope="col" className="px-4 py-3 font-medium">Field</th>
                <th scope="col" className="px-4 py-3 font-medium">Change</th>
                <th scope="col" className="px-4 py-3 font-medium">Result</th>
                <th scope="col" className="px-4 py-3 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((entry) => (
                <tr key={entry.id} className="border-t border-line align-top">
                  <td className="px-4 py-3 text-right tabular-nums text-ink-dim">{entry.seq}</td>
                  <td className="px-4 py-3">
                    <p className="text-ink">{entry.productTitle ?? entry.productId}</p>
                    {entry.variantTitle && entry.variantTitle !== "Default Title" ? (
                      <p className="text-xs text-ink-dim">{entry.variantTitle}</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{entry.field}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                    <span className="text-ink-muted">{entry.oldValue ?? "—"}</span>
                    <span className="px-2 text-ink-dim" aria-label="to">→</span>
                    <span className="text-ink">{entry.newValue ?? "—"}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-xs ${
                        ENTRY_STATUS_STYLES[entry.status] ?? ENTRY_STATUS_STYLES.skipped
                      }`}
                    >
                      {capitalise(entry.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-muted">
                    {entry.error ? (
                      <span className={entry.status === "failed" ? "text-crimson-300" : undefined}>
                        {entry.error}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {truncated ? (
        <p className="mt-4 text-xs text-gold-400">Showing the first {entries.length} entries only.</p>
      ) : null}
    </main>
  );
}
