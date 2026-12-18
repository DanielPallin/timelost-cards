"use server";

import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export type LoginState = { error: string | null };

// One message for every failure (wrong password, unknown e-mail, not an admin),
// so nobody can use the form to find out which e-mails exist.
const LOGIN_FAILED = "Wrong e-mail or password.";
const SERVICE_DOWN = "Could not reach the login service. Try again in a moment.";

export async function signIn(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNextPath(formData.get("next"));

  if (!email || !password || email.length > 254 || password.length > 200) {
    return { error: LOGIN_FAILED };
  }

  let signedInAsAdmin = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      // Supabase is down or unreachable: say so, instead of blaming the password.
      const serviceProblem = error.name === "AuthRetryableFetchError" || (error.status ?? 0) >= 500;
      return { error: serviceProblem ? SERVICE_DOWN : LOGIN_FAILED };
    }
    if (!data.user) return { error: LOGIN_FAILED };

    // A valid account is not enough: it must have the admin role.
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", data.user.id)
      .maybeSingle();

    if (profile?.role === "admin") {
      signedInAsAdmin = true;
    } else {
      await supabase.auth.signOut({ scope: "local" });
    }
  } catch (error) {
    console.error("[login] sign-in failed", error);
    return { error: SERVICE_DOWN };
  }

  if (!signedInAsAdmin) return { error: LOGIN_FAILED };
  redirect(next); // outside try/catch: redirect() works by throwing
}

export async function signOut() {
  try {
    const supabase = await createSupabaseServerClient();
    // "local" ends this browser's session only.
    await supabase.auth.signOut({ scope: "local" });
  } catch (error) {
    console.error("[login] sign-out failed", error);
  }
  redirect("/");
}
