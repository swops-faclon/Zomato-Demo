import { NextResponse } from "next/server";
import { ACCESS_COOKIE, accessCookieOptions, makeAccessToken } from "@/security/access";
import { INVALID_EMPLOYEE_MESSAGE, INVALID_LOGIN_MESSAGE } from "@/security/message";
import { verifyUser, type Identity } from "@/security/users";

// Wrong tries of one address in the last minute: after five, it waits.
const WINDOW_MS = 60_000;
const MAX_FAILS = 5;
const fails = new Map<string, number[]>();
const text = (v: unknown, max = 200): string | null => (typeof v === "string" && v.length <= max ? v : null);

/**
 * Reception's password check against the account registry on the server.
 * Admin: { role: "admin", userId, password }. Employer: { role: "employer", employeeName, badge, password }.
 * Right: the signed access cookie of that user and role is set. Wrong: 401 and nothing else.
 * The two roles are checked apart: an Admin's details never pass as an Employer's, or the other
 * way round. The password is never logged and never sent back.
 */
export async function POST(request: Request) {
  const who = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const now = Date.now();
  const recent = (fails.get(who) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_FAILS) {
    return NextResponse.json({ success: false, error: "Too many attempts. Please wait a minute and try again." }, { status: 429, headers: { "Cache-Control": "no-store" } });
  }
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    // Not JSON: refused below like any wrong entry.
  }
  const password = text(body.password);
  let identity: Identity | null = null;
  if (body.role === "admin") {
    const userId = text(body.userId);
    if (userId) identity = { role: "admin", userId: userId.trim() };
  } else if (body.role === "employer") {
    const employeeName = text(body.employeeName);
    const badge = text(body.badge, 40);
    if (employeeName && badge) identity = { role: "employer", employeeName: employeeName.trim(), badge: badge.trim() };
  }
  const user = identity && password ? verifyUser(identity, password) : null;
  if (!user) {
    recent.push(now);
    fails.set(who, recent);
    return NextResponse.json({ success: false, error: body.role === "employer" ? INVALID_EMPLOYEE_MESSAGE : INVALID_LOGIN_MESSAGE }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  fails.delete(who);
  const response = NextResponse.json({ success: true, user }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(ACCESS_COOKIE, makeAccessToken(user), accessCookieOptions());
  return response;
}
