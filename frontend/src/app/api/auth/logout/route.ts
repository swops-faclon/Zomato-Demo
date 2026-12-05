import type { NextRequest } from "next/server";
import { redirectTo } from "@/auth/redirect";
import { SESSION_COOKIE } from "@/auth/config";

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

/** GET ?reason=expired: used when IOsense rejects the stored token. */
export async function GET(request: NextRequest) {
  return signOut(request.nextUrl.searchParams.get("reason"));
}
