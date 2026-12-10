import { NextResponse } from "next/server";
import { ACCESS_COOKIE, accessCookieOptions } from "@/security/access";
import { IOUSER_COOKIE, SUB_COOKIE } from "@/security/viewer";

/** Ends the access session made at reception, and who this browser signed in as. The IOsense data session is left as it is. */
export async function POST() {
  const response = NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(ACCESS_COOKIE, "", { ...accessCookieOptions(), maxAge: 0 });
  // A sub-user's app-account session ends with it.
  response.cookies.set(SUB_COOKIE, "", { ...accessCookieOptions(), maxAge: 0 });
  // A master account or a sub-user known by their IOsense SSO sign-in: that identity ends too (the next one comes from the portal).
  response.cookies.set(IOUSER_COOKIE, "", { ...accessCookieOptions(), maxAge: 0 });
  return response;
}
