import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, opensPages, readAccessToken, readsData } from "@/security/access";
import { ORG_COOKIE, readOrgCookie, readSharedSession } from "@/auth/sharedSession";
import { fromOwnPage, READS_ONLY } from "@/security/embedding";
import { isSecurityModeOn, RESTRICTED_MESSAGE } from "@/security/mode";
import { DENIED_MESSAGE } from "@/security/grants";
import { apiRule, can, opens, passes, viewerOf } from "@/security/viewer";
import { HOME_LOCATION } from "@/services/dashboard/locations";
import { isLocationId } from "@/services/dashboard/locationStore";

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
 *
 * Sign-in first (the rules of 2026-12-10), with Security Mode OFF: a browser nobody is signed in on
 * (no master user, no sub-user) gets the SSO token sign-in and nothing else. The locations page leads
 * to /signin, every other page to /signin?next=<that page>, so after the sign-in the person lands on
 * what they asked for; every data API answers 401. With Security Mode ON its own, stricter
 * rules stay as they are (reception on the 3D page).
 *
 * The master user and the sub-users (security/viewer.ts), in both settings of Security Mode:
 * - /api/admin/ is the master user's only: the Admin, verified with the Admin's password.
 * - A sub-user is held to the grants the master user gave: every data API is checked against the
 *   floor it reads or changes (view, edit, delete: each by itself, none implies another), so an address typed
 *   by hand gets nothing more than the pages show. The grants are read from the server's own file at every
 *   request: a change the master user saves holds from the next one on. A sub-user is an identified person, so
 *   Security Mode's own closing of the pages does not apply to them; their grants do. A suspended sub-user gets nothing.
 * This is the first of two locks: the floor's own handlers ask again, at the data (services/dashboard/floorScope.ts).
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

  const viewer = viewerOf((name) => request.cookies.get(name)?.value);
  const refused = (status: number, error: string) => NextResponse.json({ success: false, error, restricted: true }, { status, headers: { "Cache-Control": "no-store" } });

  if (pathname.startsWith("/api/")) {
    // No address of this application's APIs needs an encoded letter or an empty part. One written so could name
    // another floor to this check than to the API it reaches, so it is refused as it stands.
    if (pathname.includes("%") || pathname.includes("\\") || pathname.includes("//")) return refused(400, "This address is not one of this application's.");
    // A request that changes anything comes from this application's own pages only: its cookies go along with
    // other sites' requests too, so that the app works inside the IOsense portal (security/embedding.ts).
    // The SSO token box answers such a request itself, with the reason on the sign-in page.
    if (!READS_ONLY.has(request.method) && pathname !== "/api/auth/sso" && !fromOwnPage(request.headers)) {
      return refused(403, "Only this application's own pages can change anything here.");
    }
    const rule = apiRule(pathname, request.method);
    if (rule.rule === "master" && viewer?.kind !== "master" && (viewer !== null || pathname.startsWith("/api/admin/"))) {
      return refused(viewer === null ? 401 : 403, "Only the master user (Admin) can do this.");
    }
    if (viewer?.kind === "blocked" && rule.rule !== "open") return refused(403, "Your access is suspended. Ask the master user (Admin).");
    if (viewer?.kind === "sub") {
      return passes(viewer, rule) ? NextResponse.next() : refused(403, DENIED_MESSAGE);
    }
    // Nobody is signed in: no data, whatever the address.
    if (viewer === null && !on && rule.rule !== "open") {
      return NextResponse.json({ success: false, error: "Sign in to continue.", signIn: true }, { status: 401, headers: { "Cache-Control": "no-store" } });
    }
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
    // The IOsense portal that opened the app: named by the launch link (?portal=), else the page the
    // browser came from. The sign-in exchanges the token at that portal's IOsense site (api/auth/sso).
    let portal = rest.get("portal") || "";
    rest.delete("portal");
    if (!portal) {
      try {
        portal = new URL(request.headers.get("referer") || "").origin;
      } catch {
        portal = "";
      }
    }
    const next =
      pathname === "/login"
        ? rest.get("next") || "/"
        : pathname + (rest.size ? `?${rest}` : "");
    const callback = new URLSearchParams({ token: ssoToken, next });
    if (portal) callback.set("portal", portal.slice(0, 300));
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

  // A sub-user: the pages hold them to their grants (each page checks its own floor). The pages that are not a
  // floor's are checked here: the Administration page is the master user's, the UPS pages are the 5th floor's dashboard's.
  if (viewer?.kind === "sub" || viewer?.kind === "blocked") {
    if (pathname === "/admin" || (pathname.startsWith("/ups") && !(can(viewer, HOME_LOCATION, "5", "view") && opens(viewer, HOME_LOCATION, "dashboard")))) return redirectTo(request, "/?denied=1");
    return NextResponse.next();
  }

  // Nobody is signed in (Security Mode OFF): the SSO token sign-in is all there is.
  // Any other page is asked for again after the sign-in.
  if (viewer === null && !on && pathname !== "/admin" && pathname !== "/signin") {
    const next = pathname + request.nextUrl.search;
    return redirectTo(request, next === "/" ? "/signin" : `/signin?${new URLSearchParams({ next })}`);
  }

  // Security Mode ON: the building overview is the only page; every other one leads to it.
  // The Administration page stays reachable: it shows the Admin's sign-in and nothing else until the password is verified.
  if (secured && pathname !== "/test" && pathname !== "/admin" && pathname !== "/signin") {
    return redirectTo(request, "/test");
  }

  // The locations page and a location's dashboard page are drawn without a session (with no values); so is the Administration page's sign-in.
  if (pathname === "/" || pathname === "/admin" || pathname === "/signin" || isLocationId(pathname.slice(1))) {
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
