import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "./config";
import { cookiePolicy } from "@/security/embedding";
import { bindToken, siteOfOrganisation } from "./iosenseSite";
import { ORG_COOKIE, readOrgCookie, readSharedSession } from "./sharedSession";
import { readToken } from "@/security/access";
import { IOUSER_COOKIE, type IoUser } from "@/security/viewer";

export interface Session {
  /** IOsense JWT, stored without the "Bearer " prefix. */
  token: string;
  userId?: string;
  /** The key the organisation is kept under: IOsense's id, with its site's API host for a site other than the default (auth/iosenseSiteRules.ts). */
  organisation?: string;
}

/** Options shared by every write of the session cookie: kept inside the IOsense portal's frame too (security/embedding.ts). */
export function sessionCookieOptions() {
  return { ...cookiePolicy(), maxAge: SESSION_MAX_AGE_SECONDS };
}

export function encodeSession(session: Session): string {
  return JSON.stringify(session);
}

export function decodeSession(raw: string | undefined): Session | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as Session).token === "string" &&
      (parsed as Session).token.length > 0
    ) {
      const session = parsed as Session;
      // Its token goes to the IOsense site of its organisation, and only there.
      bindToken(session.token, siteOfOrganisation(session.organisation));
      return session;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Read the current session: the browser's own httpOnly cookie, or else the session the server
 * keeps for this browser's organisation (auth/sharedSession.ts). Null when there is neither.
 * A sub-user is held to the organisation they signed in to (their signed cookie): a session cookie
 * changed in the browser to name another one gives nothing.
 */
export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value) ?? readSharedSession(readOrgCookie(store.get(ORG_COOKIE)?.value));
  const who = readToken<IoUser>("iouser", store.get(IOUSER_COOKIE)?.value);
  if (session?.organisation && who && who.role !== "master" && who.organisation !== session.organisation) return null;
  return session;
}
