import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { listRuns, type RunSummary } from "@/lib/batch-log";
import {
  RUN_STATUS_STYLES,
  capitalise,
  describeRun,
  formatDuration,
  formatTime,
  operationLabel,
  runStatusLabel,
} from "@/lib/log-format";

export const metadata: Metadata = { title: "Activity log" };

const RUN_LIMIT = 100;

export default async function LogsPage() {
  // Wait for a real request, so the build never calls the database.
  await connection();

  // TEMPORARY: no login yet, so the log must not be reachable on the deployed
  // site. Replace with the real admin check together with /admin/batch.
  if (process.env.VERCEL) notFound();

  let runs: RunSummary[] = [];
  let errorMessage: string | null = null;
  try {
    runs = await listRuns(RUN_LIMIT);
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : "Unknown error";
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-14">
      <header className="mb-10">
        <p className="eyebrow">Admin</p>
        <h1 className="mt-3 font-display text-5xl font-semibold tracking-tight text-ink">
          Activity log
        </h1>
        <p className="mt-4 max-w-2xl text-ink-muted">
          Everything the Batch Admin tool has done, newest first. Open a run to see every product
          and variant it touched, with the old and new value and any error.
        </p>
      </header>

      {errorMessage ? (
        <div role="alert" className="rounded-card border border-crimson-700 bg-crimson-950 px-6 py-8">
          <p className="font-display text-2xl text-ink">Could not read the log</p>
          <p className="mt-2 text-sm text-ink-muted">
            Check the Supabase values in .env.local and that supabase/schema.sql has been run.
          </p>
          {process.env.NODE_ENV === "development" ? (
            <pre className="mt-4 overflow-x-auto whitespace-pre-wrap text-xs text-crimson-300">
              {errorMessage}
            </pre>
          ) : null}
        </div>
      ) : runs.length === 0 ? (
        <div className="rounded-card border border-dashed border-line-strong px-6 py-16 text-center">
          <p className="font-display text-2xl text-ink">Nothing logged yet</p>
          <p className="mt-2 text-sm text-ink-muted">
            Apply a change in{" "}
            <Link href="/admin/batch" className="text-crimson-300 underline underline-offset-4">
              Batch Admin
            </Link>{" "}
            and it shows up here.
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-card border border-line bg-surface">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <caption className="sr-only">Batch Admin runs, newest first</caption>
              <thead>
                <tr className="text-xs uppercase tracking-wider text-ink-dim">
                  <th scope="col" className="px-4 py-3 font-medium">When</th>
                  <th scope="col" className="px-4 py-3 font-medium">What</th>
                  <th scope="col" className="px-4 py-3 font-medium">By</th>
                  <th scope="col" className="px-4 py-3 font-medium">Result</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Changed</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Failed</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Skipped</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => {
                  const label = runStatusLabel(run.status, run.createdAt);
                  const duration = formatDuration(run.createdAt, run.finishedAt);
                  return (
                    <tr key={run.id} className="border-t border-line align-top hover:bg-raised/60">
                      <td className="whitespace-nowrap px-4 py-3">
                        <Link
                          href={`/logs/${run.id}`}
                          className="text-ink underline-offset-4 hover:text-crimson-300 hover:underline"
                        >
                          {formatTime(run.createdAt)}
                        </Link>
                        {duration ? <p className="text-xs text-ink-dim">took {duration}</p> : null}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-ink">{operationLabel(run.operation)}</p>
                        <p className="text-xs text-ink-dim">{describeRun(run.operation, run.params)}</p>
                      </td>
                      <td className="px-4 py-3 text-ink-muted">{run.actorEmail ?? "—"}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-xs ${
                            RUN_STATUS_STYLES[label] ?? RUN_STATUS_STYLES.running
                          }`}
                        >
                          {capitalise(label)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink">{run.okCount}</td>
                      <td
                        className={`px-4 py-3 text-right tabular-nums ${
                          run.failedCount > 0 ? "text-crimson-300" : "text-ink-muted"
                        }`}
                      >
                        {run.failedCount}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink-muted">
                        {run.skippedCount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-xs text-ink-dim">
            {runs.length >= RUN_LIMIT
              ? `Showing the latest ${RUN_LIMIT} runs.`
              : `${runs.length} ${runs.length === 1 ? "run" : "runs"} in total.`}{" "}
            Times are Swedish time.
          </p>
        </>
      )}
    </main>
  );
}
