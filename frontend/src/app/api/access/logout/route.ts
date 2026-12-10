import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/auth/config";
import { sessionCookieOptions } from "@/auth/session";
import { ACCESS_COOKIE, accessCookieOptions } from "@/security/access";
import { IOUSER_COOKIE, SUB_COOKIE } from "@/security/viewer";

/** Sign out: ends who this browser signed in as and its own IOsense session, so the next sign-in starts afresh with a new SSO token. */
export async function POST() {
  const response = NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(ACCESS_COOKIE, "", { ...accessCookieOptions(), maxAge: 0 });
  // A sub-user's app-account session ends with it.
  response.cookies.set(SUB_COOKIE, "", { ...accessCookieOptions(), maxAge: 0 });
  // A master account or a sub-user known by their IOsense SSO sign-in: that identity ends too (the next one comes from a fresh SSO token).
  response.cookies.set(IOUSER_COOKIE, "", { ...accessCookieOptions(), maxAge: 0 });
  // This browser's own IOsense session goes too. The session the server keeps for the organisation stays, and opens nothing without a sign-in.
  response.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
  return response;
}
