import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { hardenCookieOptions } from "@/lib/supabase-cookies";

// SERVER ONLY. A Supabase client that acts as the SIGNED-IN USER (it reads the
// session from the request cookies and uses the publishable key, so Row Level
// Security applies). Do not confuse it with supabase-admin.ts, which uses the
// secret key and bypasses RLS.
//
// Create a new one for every request; never keep it in a module-level variable.

export async function createSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local"
    );
  }

  const cookieStore = await cookies();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, hardenCookieOptions(options))
          );
        } catch {
          // Server Components cannot write cookies. That is fine: the proxy
          // (src/proxy.ts) has already refreshed the session for this request.
        }
      },
    },
  });
}
