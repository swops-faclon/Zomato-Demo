import { NextResponse, type NextRequest } from "next/server";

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
 */
export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const hasSession = request.cookies.has(SESSION_COOKIE);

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
    if (hasSession && !searchParams.has("error")) {
      return redirectTo(request, "/");
    }
    return NextResponse.next();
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
  // Pages only: skip API routes, Next internals and static files.
  matcher: ["/((?!api/|_next/|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)"],
};
