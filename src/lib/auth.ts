// SERVER ONLY. Who is signed in, and are they an admin?
//
// Two levels of checking, on purpose:
//   getAdminUser()          -> for showing pages. Reads the session cookie and
//                              verifies the token's signature (getClaims).
//   getVerifiedAdminUser()  -> for actions that change something (prices). Asks
//                              Supabase Auth directly (getUser), so a signed-out
//                              or deleted user is stopped at once, not when the
//                              token happens to expire.
// Both then read profiles.role. Being signed in is NOT enough: only role
// 'admin' passes.

import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { hasAuthCookie } from "@/lib/supabase-cookies";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export interface AdminUser {
  id: string;
  email: string;
}

type AuthState =
  | { kind: "admin"; user: AdminUser }
  | { kind: "not-admin" } // signed in, but the profile role is not 'admin'
  | { kind: "anonymous" }; // no valid session

async function readAuthState(verifyWithServer: boolean): Promise<AuthState> {
  // Visitors without a session cookie (almost everyone) cost nothing.
  const cookieStore = await cookies();
  if (!hasAuthCookie(cookieStore.getAll())) return { kind: "anonymous" };

  try {
    const supabase = await createSupabaseServerClient();

    let id: string | undefined;
    let email: string | undefined;
    if (verifyWithServer) {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) return { kind: "anonymous" };
      id = data.user.id;
      email = data.user.email;
    } else {
      const { data, error } = await supabase.auth.getClaims();
      if (error || !data) return { kind: "anonymous" };
      id = typeof data.claims.sub === "string" ? data.claims.sub : undefined;
      email = typeof data.claims.email === "string" ? data.claims.email : undefined;
    }
    if (!id) return { kind: "anonymous" };

    // Row Level Security lets a user read only their own profile row.
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", id)
      .maybeSingle();
    if (profileError) return { kind: "anonymous" };
    if (profile?.role !== "admin") return { kind: "not-admin" };

    return { kind: "admin", user: { id, email: email ?? "" } };
  } catch (error) {
    // Auth service down, bad env values, ... Treat as signed out.
    console.error("[auth] could not check the session", error);
    return { kind: "anonymous" };
  }
}

/** One check per request, shared by the layout and the page. */
const getAuthState = cache(() => readAuthState(false));

/** The signed-in admin, or null. */
export async function getAdminUser(): Promise<AdminUser | null> {
  const state = await getAuthState();
  return state.kind === "admin" ? state.user : null;
}

/** Like getAdminUser, but confirmed with Supabase Auth. Use before changing anything. */
export async function getVerifiedAdminUser(): Promise<AdminUser | null> {
  const state = await readAuthState(true);
  return state.kind === "admin" ? state.user : null;
}

/**
 * Call at the top of every admin page. Signed out -> login page (and back
 * here afterwards). Signed in but not an admin -> 404, so the page's existence
 * is not revealed.
 */
export async function requireAdmin(returnTo: string): Promise<AdminUser> {
  const state = await getAuthState();
  if (state.kind === "admin") return state.user;
  if (state.kind === "not-admin") notFound();
  redirect(`/login?next=${encodeURIComponent(returnTo)}`);
}

/**
 * Only local admin paths are allowed as a "go here after login" target, so the
 * login page can never be used to send someone to another website.
 */
export function safeNextPath(value: unknown): string {
  const fallback = "/admin";
  if (typeof value !== "string" || value.length > 300) return fallback;
  try {
    const url = new URL(value, "http://local.invalid");
    if (url.origin !== "http://local.invalid") return fallback;
    if (!/^\/(admin|logs)(\/|$)/.test(url.pathname)) return fallback;
    return url.pathname + url.search;
  } catch {
    return fallback;
  }
}
