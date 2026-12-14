import type { NextRequest } from "next/server";
import { redirectTo } from "@/auth/redirect";
import { SESSION_COOKIE } from "@/auth/config";
import { decodeSession, sessionCookieOptions } from "@/auth/session";
import { IOUSER_COOKIE } from "@/security/viewer";
import { clearSharedSession, ORG_COOKIE, readOrgCookie, readSharedSession } from "@/auth/sharedSession";

function signOut(reason?: string | null) {
  // An expired session goes back to the dashboard, which then shows the empty layout.
  const response = redirectTo(reason === "expired" ? "/" : "/login", 303);
  // Cleared with the attributes they were set with (security/embedding.ts).
  response.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
  // Who signed in with IOsense goes with the session.
  response.cookies.set(IOUSER_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
  return response;
}

/** POST: the Sign out button. */
export async function POST() {
  return signOut();
}

/** GET ?reason=expired: used when IOsense rejects the stored token. The session saved on the server goes too when it is the refused one. */
export async function GET(request: NextRequest) {
  const reason = request.nextUrl.searchParams.get("reason");
  if (reason === "expired") {
    // The refused token: the browser's own, or else the saved one of its organisation.
    const own = decodeSession(request.cookies.get(SESSION_COOKIE)?.value);
    clearSharedSession((own ?? readSharedSession(readOrgCookie(request.cookies.get(ORG_COOKIE)?.value)))?.token);
  }
  return signOut(reason);
}
