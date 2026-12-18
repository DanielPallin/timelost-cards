import { timingSafeEqual } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

// Called once a day by the cron in vercel.json. (free supabase plan)
export const dynamic = "force-dynamic";

function isAuthorised(request: Request, secret: string): boolean {
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ ok: false, error: "CRON_SECRET is not set" }, { status: 503 });
  if (!isAuthorised(request, secret)) return new Response("Unauthorized", { status: 401 });

  const { error } = await getSupabaseAdmin().from("profiles").select("id", { count: "exact", head: true });
  if (error) return Response.json({ ok: false, error: "The database could not be read" }, { status: 500 });

  return Response.json({ ok: true, checkedAt: new Date().toISOString() });
}
