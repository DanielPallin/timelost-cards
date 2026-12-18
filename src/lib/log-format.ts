// Pure helpers for showing the log (no database, no React).

const TIME_FORMAT = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Stockholm",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** "2026-12-15 14:30:12" in Swedish time. */
export function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : TIME_FORMAT.format(date);
}

/** "3.2 s", "1 min 5 s" or null when the run has not finished. */
export function formatDuration(startIso: string, endIso: string | null): string | null {
  if (!endIso) return null;
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  if (Number.isNaN(ms) || ms < 0) return null;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes} min ${seconds} s`;
}

export function operationLabel(operation: string): string {
  switch (operation) {
    case "price":
      return "Price change";
    case "inventory":
      return "Stock change";
    case "category":
      return "Category move";
    case "product_update":
      return "Product edit";
    case "product_create":
      return "Product created";
    case "product_delete":
      return "Product deleted";
    default:
      return operation;
  }
}

function signed(value: string): string {
  const trimmed = value.trim();
  return /^[+-]/.test(trimmed) ? trimmed : `+${trimmed}`;
}

function pictureActionLabel(action: unknown): string | null {
  if (action === "add_url") return "Added a picture from a web address";
  if (action === "upload") return "Uploaded a picture";
  if (action === "remove") return "Removed a picture";
  return null;
}

function batchKindLabel(kind: unknown, value: unknown): string | null {
  const text = typeof value === "string" ? (value.length > 60 ? `${value.slice(0, 59)}…` : value) : "";
  if (kind === "category") return `Moved to "${text}"`;
  if (kind === "tags_add") return `Added tag "${text}"`;
  if (kind === "tags_remove") return `Removed tag "${text}"`;
  if (kind === "status") return `Set status to ${text}`;
  return null;
}

/** One line saying what the admin asked for, e.g. "+10%, rounded to whole · 12 products". */
export function describeRun(operation: string, params: Record<string, unknown>): string {
  const parts: string[] = [];

  if (operation === "price") {
    const mode = params.mode;
    const value = typeof params.value === "string" ? params.value : String(params.value ?? "");
    if (mode === "percent") parts.push(`${signed(value)}%`);
    else if (mode === "amount") parts.push(`${signed(value)} per price`);
    else if (mode === "set") parts.push(`Set to ${value}`);
    else parts.push(JSON.stringify(params).slice(0, 80));
    if (params.rounding === "whole") parts[0] += ", rounded to whole";
  } else if (operation === "category" || (operation === "product_update" && typeof params.kind === "string")) {
    parts.push(batchKindLabel(params.kind, params.value) ?? JSON.stringify(params).slice(0, 80));
  } else if (operation === "product_update") {
    const fields = Array.isArray(params.fields) ? params.fields.map(String) : [];
    const picture = pictureActionLabel(params.action);
    if (picture) parts.push(picture);
    else parts.push(fields.length > 0 ? `Edited ${fields.join(", ")}` : "Edited product");
  } else if (operation === "product_create") {
    const title = typeof params.title === "string" ? params.title : "";
    const price = typeof params.price === "string" ? ` at ${params.price}` : "";
    parts.push(title ? `Created "${title.length > 60 ? `${title.slice(0, 59)}…` : title}"${price}` : "Created product");
  } else if (operation === "product_delete") {
    const title = typeof params.title === "string" ? params.title : "";
    parts.push(title ? `Deleted "${title.length > 60 ? `${title.slice(0, 59)}…` : title}"` : "Deleted product");
  } else if (operation === "inventory") {
    const value = typeof params.value === "string" ? params.value : String(params.value ?? "");
    if (params.mode === "set") parts.push(`Set stock to ${value}`);
    else if (params.mode === "add") parts.push(`${signed(value)} stock`);
    else parts.push(JSON.stringify(params).slice(0, 80));
  } else {
    parts.push(JSON.stringify(params).slice(0, 80));
  }

  if (Array.isArray(params.productIds)) {
    const n = params.productIds.length;
    parts.push(`${n} ${n === 1 ? "product" : "products"}`);
  }
  return parts.join(" · ");
}

const INTERRUPTED_AFTER_MS = 10 * 60_000;

/** A run still "running" after 10 minutes almost certainly crashed. Reads the clock. */
export function runStatusLabel(status: string, createdAtIso: string): string {
  if (status === "running" && Date.now() - new Date(createdAtIso).getTime() > INTERRUPTED_AFTER_MS) {
    return "interrupted";
  }
  return status;
}

export const RUN_STATUS_STYLES: Record<string, string> = {
  completed: "border-rarity-uncommon/50 text-rarity-uncommon",
  partial: "border-gold-500/60 text-gold-400",
  failed: "border-crimson-600 text-crimson-300",
  running: "border-line-strong text-ink-muted",
  interrupted: "border-crimson-600 text-crimson-300",
};

export const ENTRY_STATUS_STYLES: Record<string, string> = {
  ok: "border-rarity-uncommon/50 text-rarity-uncommon",
  failed: "border-crimson-600 text-crimson-300",
  skipped: "border-line-strong text-ink-dim",
};

export function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
