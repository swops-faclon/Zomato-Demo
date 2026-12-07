import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/auth/config";
import { redirectTo } from "@/auth/redirect";
import { safeNextPath } from "@/auth/safeNext";
import { encodeSession, sessionCookieOptions } from "@/auth/session";
import { makeOrgCookie, ORG_COOKIE, ORG_COOKIE_MAX_AGE_SECONDS, saveSharedSession } from "@/auth/sharedSession";
import { validateSSOToken } from "@/services/iosense/sso";

/**
 * SSO callback. Exchanges the one-time IOsense SSO token for a JWT on the server,
 * stores it in an httpOnly cookie, then redirects to a clean URL.
 *   GET /api/auth/sso?token=…&next=/path   (portal launch, forwarded by proxy.ts)
 */
async function signIn(token: string, next: string) {
  const loginParams = new URLSearchParams();
  if (next !== "/") loginParams.set("next", next);
  const loginWith = (error: string) => {
    loginParams.set("error", error);
    return redirectTo(`/login?${loginParams}`, 303);
  };

  if (!token) {
    return loginWith("Open this app from the IOsense portal to sign in.");
  }

  try {
    const session = await validateSSOToken(token);
    // The organisation is the one IOsense names for this user. Without it nothing is loaded: no other organisation stands in.
    if (!session.organisation) {
      return loginWith("IOsense did not name an organisation for this user, so no data can be loaded. Please contact your IOsense administrator.");
    }
    // Kept on the server too, under its organisation, so the application stays signed in when it is opened again.
    saveSharedSession(session);
    const response = redirectTo(next, 303);
    response.cookies.set(SESSION_COOKIE, encodeSession(session), sessionCookieOptions());
    // This browser's organisation, signed: it picks that organisation's saved session later, and no other.
    response.cookies.set(ORG_COOKIE, makeOrgCookie(session.organisation), { ...sessionCookieOptions(), maxAge: ORG_COOKIE_MAX_AGE_SECONDS });
    return response;
  } catch (e) {
    console.error("[auth] SSO sign-in failed:", (e as Error)?.message);
    return loginWith((e as Error)?.message || "SSO sign-in failed. Please try again.");
  }
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return signIn(
    (params.get("token") || "").trim(),
    safeNextPath(params.get("next")),
  );
}
