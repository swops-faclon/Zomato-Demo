import { NextResponse } from "next/server";
import { ACCESS_COOKIE, accessCookieOptions, makeAccessToken } from "@/security/access";
import { INVALID_LOGIN_MESSAGE } from "@/security/message";
import { verifyUser } from "@/security/users";

// Wrong tries of one address in the last minute: after five, it waits.
const WINDOW_MS = 60_000;
const MAX_FAILS = 5;
const fails = new Map<string, number[]>();

/**
 * Reception's password check: { role, userId, password } against the account registry on the
 * server. Right: the signed access cookie is set. Wrong: 401 and nothing else. The password is
 * never logged and never sent back.
 */
export async function POST(request: Request) {
  const who = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const now = Date.now();
  const recent = (fails.get(who) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_FAILS) {
    return NextResponse.json({ success: false, error: "Too many attempts. Please wait a minute and try again." }, { status: 429, headers: { "Cache-Control": "no-store" } });
  }
  let body: { role?: unknown; userId?: unknown; password?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    // Not JSON: refused below like any wrong entry.
  }
  const { role, userId, password } = body;
  const user = typeof role === "string" && typeof userId === "string" && typeof password === "string" && password.length <= 200 ? verifyUser(role, userId.trim(), password) : null;
  if (!user) {
    recent.push(now);
    fails.set(who, recent);
    return NextResponse.json({ success: false, error: INVALID_LOGIN_MESSAGE }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  fails.delete(who);
  const response = NextResponse.json({ success: true, user }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(ACCESS_COOKIE, makeAccessToken(user), accessCookieOptions());
  return response;
}
