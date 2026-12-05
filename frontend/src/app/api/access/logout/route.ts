import { NextResponse } from "next/server";
import { ACCESS_COOKIE, accessCookieOptions } from "@/security/access";

/** Ends the access session made at reception. The IOsense session is left as it is. */
export async function POST() {
  const response = NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(ACCESS_COOKIE, "", { ...accessCookieOptions(), maxAge: 0 });
  return response;
}
