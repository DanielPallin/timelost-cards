import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { hardenCookieOptions, hasAuthCookie } from "@/lib/supabase-cookies";

// Runs before every page request. Two jobs:
//   1. Keep the admin's login session fresh (Supabase tokens are short-lived).
//      This is the ONLY place that refreshes it; pages just read it.
//   2. A quick, optimistic redirect: visitors with no session at all are sent
//      from /admin and /logs to /login. This is a convenience, NOT the security:
//      every admin page and action checks the admin role again on its own
//      (see src/lib/auth.ts).

const PROTECTED = /^\/(admin|logs)(\/|$)/;

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = hasAuthCookie(request.cookies.getAll());

  // Server actions are POSTs to the page's own URL. Redirecting them would
  // break the page, so they are left to check the login themselves.
  const isServerAction = request.headers.has("next-action");

  if (!hasSession) {
    if (PROTECTED.test(pathname) && !isServerAction) {
      const login = new URL("/login", request.url);
      login.searchParams.set("next", pathname + search);
      return NextResponse.redirect(login);
    }
    return NextResponse.next(); // ordinary visitor: nothing to do
  }

  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) return response;

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, hardenCookieOptions(options))
        );
        // Pages that set login cookies must never be cached by a CDN.
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Do not put any code between createServerClient and getClaims. This call
  // refreshes an expired token and writes the new cookies (through setAll).
  try {
    await supabase.auth.getClaims();
  } catch (error) {
    console.error("[proxy] could not refresh the session", error);
  }

  return response;
}

export const config = {
  // Everything except static files and images.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)"],
};
