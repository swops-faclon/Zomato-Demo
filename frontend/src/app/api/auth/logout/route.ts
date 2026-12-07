import type { NextRequest } from "next/server";
import { redirectTo } from "@/auth/redirect";
import { SESSION_COOKIE } from "@/auth/config";
import { decodeSession } from "@/auth/session";
import { clearSharedSession } from "@/auth/sharedSession";

function signOut(reason?: string | null) {
  // An expired session goes back to the dashboard, which then shows the empty layout.
  const response = redirectTo(reason === "expired" ? "/" : "/login", 303);
  response.cookies.delete(SESSION_COOKIE);
  return response;
}

/** POST: the Sign out button. */
export async function POST() {
  return signOut();
}

/** GET ?reason=expired: used when IOsense rejects the stored token. The session saved on the server goes too when it is the refused one. */
export async function GET(request: NextRequest) {
  const reason = request.nextUrl.searchParams.get("reason");
  if (reason === "expired") clearSharedSession(decodeSession(request.cookies.get(SESSION_COOKIE)?.value)?.token);
  return signOut(reason);
}
