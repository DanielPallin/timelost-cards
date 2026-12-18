import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { LoginForm } from "@/components/LoginForm";
import { getAdminUser, safeNextPath } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Admin sign in",
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await connection();

  const { next } = await searchParams;
  const target = safeNextPath(Array.isArray(next) ? next[0] : next);

  // Already signed in: no need to see the form again.
  if (await getAdminUser()) redirect(target);

  return (
    <main className="mx-auto flex max-w-md flex-col px-6 py-20">
      <p className="eyebrow">Admin</p>
      <h1 className="mt-3 font-display text-5xl font-semibold tracking-tight text-ink">Sign in</h1>
      <p className="mt-4 text-ink-muted">
        The control panel and the activity log are for the store admin only.
      </p>

      <div className="mt-10 rounded-card border border-line bg-surface p-6">
        <LoginForm next={target} />
      </div>

      <p className="mt-8 text-sm text-ink-dim">
        <Link href="/" className="underline underline-offset-4 hover:text-ink">
          Back to the store
        </Link>
      </p>
    </main>
  );
}
