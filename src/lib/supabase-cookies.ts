// Shared rules for the login (session) cookies. Used by the proxy and by the
// server-side Supabase client so both set them the same way.
//
// Supabase stores the session in cookies called "sb-<project>-auth-token"
// (long values are split into ".0", ".1", ...).

/** Sessions last 7 days. (Supabase's own default is more than a year.) */
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

/** True when the request carries a Supabase session cookie. */
export function hasAuthCookie(cookies: Array<{ name: string }>): boolean {
  return cookies.some((cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("-auth-token"));
}

type CookieOptions = {
  maxAge?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: boolean | "lax" | "strict" | "none";
  path?: string;
  domain?: string;
  expires?: Date;
};

/**
 * Makes the session cookie harder to steal:
 *  - httpOnly: JavaScript in the page cannot read it (the browser Supabase
 *    client is never used in this project, so nothing needs to).
 *  - secure: only sent over HTTPS in production.
 *  - sameSite lax: not sent on cross-site POSTs.
 */
export function hardenCookieOptions(options: CookieOptions): CookieOptions {
  const isRemoval = options.maxAge === 0;
  return {
    ...options,
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: isRemoval ? 0 : Math.min(options.maxAge ?? SESSION_MAX_AGE_SECONDS, SESSION_MAX_AGE_SECONDS),
  };
}
