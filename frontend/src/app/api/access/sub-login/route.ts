import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/auth/config";
import { sessionCookieOptions } from "@/auth/session";
import { makeOrgCookie, ORG_COOKIE, ORG_COOKIE_MAX_AGE_SECONDS } from "@/auth/sharedSession";
import { ACCESS_COOKIE, accessCookieOptions } from "@/security/access";
import { INVALID_LOGIN_MESSAGE } from "@/security/message";
import { verifySubUser } from "@/security/subUsers";
import { makeSubToken, SUB_COOKIE, SUB_MAX_AGE_SECONDS } from "@/security/viewer";

// Wrong tries of one address in the last minute: after five, it waits.
const WINDOW_MS = 60_000;
const MAX_FAILS = 5;
const fails = new Map<string, number[]>();
const text = (v: unknown, max = 200): string | null => (typeof v === "string" && v.length <= max ? v : null);
const noStore = { "Cache-Control": "no-store" };

/**
 * A sub-user's sign-in with an app account: { loginId, password }, checked on the server against
 * the salted hash. Right: the signed sub-user session is set, and the browser is tied to the
 * sub-user's own organisation (its saved IOsense session is the one the pages read with), never
 * another. Wrong, unknown or suspended: 401 and nothing else. The password is never logged or sent back.
 */
export async function POST(request: Request) {
  const who = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const now = Date.now();
  const recent = (fails.get(who) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_FAILS) return NextResponse.json({ success: false, error: "Too many attempts. Please wait a minute and try again." }, { status: 429, headers: noStore });
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    // Not JSON: refused below like any wrong entry.
  }
  const loginId = text(body.loginId, 120);
  const password = text(body.password);
  const found = loginId && password ? verifySubUser(loginId, password) : null;
  if (!found) {
    recent.push(now);
    fails.set(who, recent);
    return NextResponse.json({ success: false, error: INVALID_LOGIN_MESSAGE }, { status: 401, headers: noStore });
  }
  fails.delete(who);
  const response = NextResponse.json({ success: true, user: { name: found.user.name } }, { headers: noStore });
  response.cookies.set(SUB_COOKIE, makeSubToken(found.user.id), { ...accessCookieOptions(), maxAge: SUB_MAX_AGE_SECONDS });
  // One person, one role: an Admin session of this browser ends.
  response.cookies.set(ACCESS_COOKIE, "", { ...accessCookieOptions(), maxAge: 0 });
  // The pages read with the session the server keeps for the sub-user's own organisation.
  response.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
  response.cookies.set(ORG_COOKIE, makeOrgCookie(found.organisation), { ...sessionCookieOptions(), maxAge: ORG_COOKIE_MAX_AGE_SECONDS });
  return response;
}
