import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/auth/config";
import { redirectTo } from "@/auth/redirect";
import { safeNextPath } from "@/auth/safeNext";
import { encodeSession, sessionCookieOptions } from "@/auth/session";
import { makeOrgCookie, ORG_COOKIE, ORG_COOKIE_MAX_AGE_SECONDS, readSharedSession, saveSharedSession } from "@/auth/sharedSession";
import { noteMasterAccount, noteSeenUser } from "@/security/subUsers";
import { IOUSER_COOKIE, IOUSER_MAX_AGE_SECONDS, makeIoUserToken } from "@/security/viewer";
import { accountIdentity, type AccountIdentity } from "@/services/iosense/account";
import { validateSSOToken } from "@/services/iosense/sso";

/**
 * SSO callback. Exchanges the one-time IOsense SSO token for a JWT on the server,
 * stores it in an httpOnly cookie, then redirects to a clean URL (the navigation page by default).
 *   GET /api/auth/sso?token=…&next=/path   (portal launch, forwarded by proxy.ts)
 *
 * Locked to the account (2026-12-10): right after the exchange IOsense is asked who owns the token
 * (getUserDetails) and whether that user has a master account above it (getMasterUserList).
 * - The master account is the master user of its organisation in this application, and the only
 *   sign-in whose session the server keeps for the organisation.
 * - A sub-user is a sub-user here only when the master user has set them up, and only while IOsense
 *   names that master account as theirs. Their browser reads with their own IOsense session, so
 *   IOsense still decides which devices they see.
 * The user id comes from the token's own profile: the SSO answer names the master account even
 * when a sub-user signs in, so it is used for a master account only.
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
    let identity: AccountIdentity | null = null;
    try {
      identity = await accountIdentity(session.token);
    } catch (e) {
      console.error("[auth] could not read the IOsense profile:", (e as Error)?.message);
    }
    const role = identity?.role ?? "unknown";
    // Kept on the server too, under its organisation, so the application stays signed in when it is opened again.
    // Only the master account's session is kept: a sub-user's would show everybody that sub-user's devices.
    // When IOsense does not say, it is kept only if the organisation has none yet (as before this rule).
    if (role === "master" || (role === "unknown" && !readSharedSession(session.organisation))) saveSharedSession(session);
    const response = redirectTo(next, 303);
    response.cookies.set(SESSION_COOKIE, encodeSession(session), sessionCookieOptions());
    // This browser's organisation, signed: it picks that organisation's saved session later, and no other.
    response.cookies.set(ORG_COOKIE, makeOrgCookie(session.organisation), { ...sessionCookieOptions(), maxAge: ORG_COOKIE_MAX_AGE_SECONDS });
    // Who signed in, signed by the server (security/viewer.ts).
    const email = identity?.email ?? "";
    const name = identity?.name ?? "";
    const userId = identity?.userId || (role === "master" ? (session.userId ?? "") : "");
    if (userId || email) {
      if (role === "master") noteMasterAccount(session.organisation, { userId, email, name });
      else noteSeenUser(session.organisation, { userId, email, name });
      const masters = (identity?.masters ?? []).map((m) => m.userId).filter(Boolean);
      response.cookies.set(IOUSER_COOKIE, makeIoUserToken({ userId, email, organisation: session.organisation, role, name, masters }), { ...sessionCookieOptions(), maxAge: IOUSER_MAX_AGE_SECONDS });
    } else {
      response.cookies.set(IOUSER_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
    }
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
