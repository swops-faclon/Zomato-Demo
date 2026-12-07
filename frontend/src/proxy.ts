import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, opensPages, readAccessToken, readsData } from "@/security/access";
import { ORG_COOKIE, readOrgCookie, readSharedSession } from "@/auth/sharedSession";
import { isSecurityModeOn, RESTRICTED_MESSAGE } from "@/security/mode";

// Kept in sync with SESSION_COOKIE in auth/config.ts (that module is server-only).
/**
 * Redirect to a path on the origin the browser actually used. request.url may carry
 * the bind host (0.0.0.0) or a proxy-internal one, so the Host headers win.
 */
function redirectTo(request: NextRequest, path: string) {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0].trim() ||
    request.nextUrl.protocol.replace(":", "");
  const origin = host ? `${proto}://${host}` : request.nextUrl.origin;
  return NextResponse.redirect(new URL(path, origin));
}

const SESSION_COOKIE = "iosense_session";

/**
 * 1. Any page opened with ?token=<sso> (how the IOsense portal launches the app)
 *    is forwarded to the SSO callback, which signs in and strips the token.
 * 2. The home page is only the layout image and needs no session.
 * 3. Optimistic guard for every other page: no session cookie → /login. The real
 *    check happens next to the data (auth/dal.ts and each IOsense call).
 *
 * Security Mode (security/mode.ts), checked first on every request:
 * - ON: every data API answers 403 and every monitoring page goes to the building overview
 *   (/test), so no floor reading leaves the server, whatever the browser asks for. Sign-in
 *   (/api/auth, /login) keeps working, and signing in does not open the floors.
 *   The exception is a user verified at reception (security/access.ts). An Admin's access
 *   session opens everything as with Security Mode OFF; an Employer's opens the data APIs but
 *   not the other pages; a Visitor's opens neither (Floor 5 of the 3D page only, without data).
 *   Choosing a role is not enough; only the signed cookie set after the check counts.
 * - OFF: nothing below changes.
 */
export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  // Signed in: this browser has a session cookie, or the server keeps a session for its organisation.
  const hasSession = request.cookies.has(SESSION_COOKIE) || readSharedSession(readOrgCookie(request.cookies.get(ORG_COOKIE)?.value)) !== null;
  // Security Mode ON: what this browser may have depends on the access session made at reception
  // (security/access.ts): the data APIs for an Admin or an Employer, the other pages for an Admin only.
  const on = isSecurityModeOn();
  const access = on ? readAccessToken(request.cookies.get(ACCESS_COOKIE)?.value) : null;
  const secured = on && !opensPages(access);

  if (pathname.startsWith("/api/")) {
    if (on && !readsData(access) && !pathname.startsWith("/api/auth/") && !pathname.startsWith("/api/access/") && pathname !== "/api/security-mode") {
      return NextResponse.json(
        { success: false, error: RESTRICTED_MESSAGE, restricted: true },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.next();
  }

  const ssoToken = searchParams.get("token");
  if (ssoToken) {
    const rest = new URLSearchParams(searchParams);
    rest.delete("token");
    const next =
      pathname === "/login"
        ? rest.get("next") || "/"
        : pathname + (rest.size ? `?${rest}` : "");
    const callback = new URLSearchParams({ token: ssoToken, next });
    return redirectTo(request, `/api/auth/sso?${callback}`);
  }

  if (pathname === "/login") {
    // Keep the page reachable when it carries an error (e.g. expired session).
    // With Security Mode ON the Login button opens this page, signed in or not.
    if (hasSession && !searchParams.has("error") && !secured) {
      return redirectTo(request, "/");
    }
    return NextResponse.next();
  }

  // Security Mode ON: the building overview is the only page; every other one leads to it.
  if (secured && pathname !== "/test") {
    return redirectTo(request, "/test");
  }

  if (pathname === "/") {
    return NextResponse.next();
  }

  if (!hasSession) {
    const next = pathname + request.nextUrl.search;
    return redirectTo(request, next === "/" ? "/login" : `/login?${new URLSearchParams({ next })}`);
  }
  return NextResponse.next();
}

export const config = {
  // Pages and API routes: skip Next internals and static files.
  // Every API path is named on its own, so one with a dot in it is checked too.
  matcher: ["/api/:path*", "/((?!_next/|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)"],
};
