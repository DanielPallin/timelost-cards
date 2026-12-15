import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// SERVER ONLY. This client uses the SECRET key, which bypasses Row Level Security.
// Never import this file from a Client Component, and never put the secret key in a
// variable that starts with NEXT_PUBLIC_ (those are sent to the browser).

let client: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (client) return client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secretKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local"
    );
  }

  client = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return client;
}
