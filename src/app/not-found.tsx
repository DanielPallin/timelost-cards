import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-3xl flex-col items-center justify-center px-6 py-24 text-center">
      <p className="eyebrow">Error 404</p>
      <h1 className="mt-4 font-display text-5xl font-semibold tracking-tight text-ink sm:text-6xl">Lost to time</h1>
      <p className="mt-5 max-w-md text-ink-muted">
        This page is not in the vault. It may have been moved, sold out of existence, or never written down at all.
      </p>
      <div className="mt-10 flex flex-wrap justify-center gap-4">
        <Link href="/store" className="btn btn-primary">
          Browse the store
        </Link>
        <Link href="/" className="btn btn-ghost">
          Back home
        </Link>
      </div>
    </main>
  );
}
