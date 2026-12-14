import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/auth/config";
import { bindToken, DEFAULT_SITE, knownSiteOf, rememberSite, SITE_PINNED } from "@/auth/iosenseSite";
import { launchPortal, organisationKey, siteCandidates, type IOsenseSite } from "@/auth/iosenseSiteRules";
import { redirectTo } from "@/auth/redirect";
import { safeNextPath } from "@/auth/safeNext";
import { encodeSession, sessionCookieOptions } from "@/auth/session";
import { makeOrgCookie, ORG_COOKIE, ORG_COOKIE_MAX_AGE_SECONDS, readOrgCookie, readSharedSession, saveSharedSession } from "@/auth/sharedSession";
import { noteMasterAccount, noteSeenUser } from "@/security/subUsers";
import { refreshRoster } from "@/security/iosenseSubUsers";
import { IOUSER_COOKIE, IOUSER_MAX_AGE_SECONDS, makeIoUserToken, viewerOf } from "@/security/viewer";
import { accountIdentity, type AccountIdentity } from "@/services/iosense/account";
import { validateSSOToken } from "@/services/iosense/sso";

/**
 * SSO sign-in. Exchanges the one-time IOsense SSO token for a JWT on the server, stores it in an
 * httpOnly cookie, then redirects to a clean URL (the navigation page by default).
 *   POST /api/auth/sso  form { token, next }  (the SSO token box of /signin, /login and /admin)
 *   GET  /api/auth/sso?token=…&next=/path     (an address opened with ?token=, forwarded by proxy.ts)
 *
 * Locked to the account (2026-12-10): right after the exchange IOsense is asked who owns the token
 * (getUserDetails) and whether that user has a master account above it (getMasterUserList).
 * - The master account is the master user of its organisation in this application, and the only
 *   sign-in whose session the server keeps for the organisation.
 * - A sub-user is signed in only when the master user has set them up, and only while IOsense names
 *   that master account as theirs. Their browser reads with their own IOsense session, so IOsense
 *   still decides which devices they see. Anybody else is refused with the reason, and gets nothing.
 * The user id comes from the token's own profile: the SSO answer names the master account even
 * when a sub-user signs in, so it is used for a master account only.
 *
 * Any IOsense site, no address set (2026-12-14, auth/iosenseSiteRules.ts): the token is exchanged at
 * the IOsense site of the portal that opened the application (?portal=, else the page the browser
 * came from); with no portal, at the site this browser signed in with before; else at the default
 * site. The organisation of a site other than the default is kept under that site too.
 */
interface SitesToTry {
  sites: IOsenseSite[];
  /** The portal the sign-in came from, when known. */
  portal: string | null;
}

/** The IOsense sites to try for a sign-in from this portal, by this browser (its organisation cookie). */
function sitesFor(portal: string | null, organisation: string | null): SitesToTry {
  if (portal) return { sites: siteCandidates(portal, DEFAULT_SITE, SITE_PINNED), portal };
  const known = SITE_PINNED ? null : knownSiteOf(organisation);
  return known ? { sites: [{ api: known.api, organisation: known.organisation }, DEFAULT_SITE], portal: known.portal } : { sites: [DEFAULT_SITE], portal: null };
}

/** This application's own host, as the browser used it. */
const ownHost = (request: NextRequest) => request.headers.get("x-forwarded-host") || request.headers.get("host");

async function signIn(token: string, next: string, back: "/login" | "/signin", { sites, portal }: SitesToTry) {
  const backParams = new URLSearchParams();
  if (next !== "/") backParams.set("next", next);
  // The next try is made at the same IOsense site.
  if (portal) backParams.set("portal", portal);
  const refuse = (error: string) => {
    backParams.set("error", error);
    return redirectTo(`${back}?${backParams}`, 303);
  };

  if (!token) return refuse("Paste the SSO token of your IOsense login.");

  try {
    const exchanged = await validateSSOToken(token, sites);
    // The organisation is the one IOsense names for this user. Without it nothing is loaded: no other organisation stands in.
    if (!exchanged.organisation) {
      return refuse("IOsense did not name an organisation for this user, so no data can be loaded. Please contact your IOsense administrator.");
    }
    // A site other than the default is written down now that IOsense there has accepted a sign-in, and the
    // organisation is kept under that site as well as IOsense's id: one site never stands in for another's.
    rememberSite(exchanged.site, portal ?? exchanged.site.organisation);
    bindToken(exchanged.token, exchanged.site);
    const session = { token: exchanged.token, userId: exchanged.userId, organisation: organisationKey(exchanged.organisation, exchanged.site, DEFAULT_SITE) };
    let identity: AccountIdentity | null = null;
    try {
      identity = await accountIdentity(session.token);
    } catch (e) {
      console.error("[auth] could not read the IOsense profile:", (e as Error)?.message);
    }
    const role = identity?.role ?? "unknown";
    const email = identity?.email ?? "";
    const name = identity?.name ?? "";
    const userId = identity?.userId || (role === "master" ? (session.userId ?? "") : "");
    const masters = (identity?.masters ?? []).map((m) => m.userId).filter(Boolean);
    // A sub-user's access follows their IOsense roles: who has which role is read again first (with the master account's kept session).
    if (role !== "master") await refreshRoster(session.organisation);
    // Who signed in, signed by the server (security/viewer.ts), and what the application makes of it.
    const who = userId || email ? makeIoUserToken({ userId, email, organisation: session.organisation, role, name, masters }) : "";
    const viewer = who ? viewerOf((cookie) => (cookie === IOUSER_COOKIE ? who : undefined)) : null;
    if (viewer === null) {
      return refuse(`${email || "This IOsense login"} is not the master account and not one of its sub-users with access here. Ask your IOsense master account to give your role access.`);
    }
    if (viewer.kind === "blocked") return refuse("Your access is suspended. Ask your IOsense master account.");

    // Kept on the server too, under its organisation, so the application stays signed in when it is opened again.
    // Only the master account's session is kept: a sub-user's would show everybody that sub-user's devices.
    // When IOsense does not say, it is kept only if the organisation has none yet.
    if (role === "master" || (role === "unknown" && !readSharedSession(session.organisation))) saveSharedSession(session);
    if (role === "master") noteMasterAccount(session.organisation, { userId, email, name });
    else noteSeenUser(session.organisation, { userId, email, name });

    const response = redirectTo(next, 303);
    response.cookies.set(SESSION_COOKIE, encodeSession(session), sessionCookieOptions());
    // This browser's organisation, signed: it picks that organisation's saved session later, and no other.
    response.cookies.set(ORG_COOKIE, makeOrgCookie(session.organisation), { ...sessionCookieOptions(), maxAge: ORG_COOKIE_MAX_AGE_SECONDS });
    response.cookies.set(IOUSER_COOKIE, who, { ...sessionCookieOptions(), maxAge: IOUSER_MAX_AGE_SECONDS });
    return response;
  } catch (e) {
    console.error("[auth] SSO sign-in failed:", (e as Error)?.message);
    return refuse((e as Error)?.message || "SSO sign-in failed. Please try again.");
  }
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const portal = launchPortal(params.get("portal"), request.headers.get("referer"), ownHost(request));
  const organisation = readOrgCookie(request.cookies.get(ORG_COOKIE)?.value);
  return signIn((params.get("token") || "").trim(), safeNextPath(params.get("next")), "/login", sitesFor(portal, organisation));
}

/**
 * The SSO token box. Only from a page of this application: a form on another site cannot sign a
 * browser in. The browser's own Sec-Fetch-Site says where the form was (a proxy in front does not
 * change it); a browser without it is judged by Origin. A call with neither is no browser's.
 */
export async function POST(request: NextRequest) {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  let ours = true;
  if (site) ours = site === "same-origin";
  else if (origin) {
    try {
      const from = new URL(origin).host;
      ours = from === request.headers.get("x-forwarded-host") || from === request.headers.get("host");
    } catch {
      ours = false;
    }
  }
  if (!ours) return redirectTo(`/signin?${new URLSearchParams({ error: "Sign in from this application's sign-in page." })}`, 303);
  const form = await request.formData().catch(() => null);
  const token = form?.get("token");
  const next = form?.get("next");
  // The portal the sign-in page was opened for (?portal=); the page itself is not a portal.
  const named = form?.get("portal");
  const portal = launchPortal(typeof named === "string" ? named.slice(0, 300) : null, null, ownHost(request));
  const organisation = readOrgCookie(request.cookies.get(ORG_COOKIE)?.value);
  return signIn(typeof token === "string" ? token.trim().slice(0, 512) : "", safeNextPath(typeof next === "string" ? next : null), "/signin", sitesFor(portal, organisation));
}
