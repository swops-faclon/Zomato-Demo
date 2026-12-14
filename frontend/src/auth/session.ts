import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "./config";
import { bindToken, siteOfOrganisation } from "./iosenseSite";
import { ORG_COOKIE, readOrgCookie, readSharedSession } from "./sharedSession";

export interface Session {
  /** IOsense JWT, stored without the "Bearer " prefix. */
  token: string;
  userId?: string;
  /** The key the organisation is kept under: IOsense's id, with its site's API host for a site other than the default (auth/iosenseSiteRules.ts). */
  organisation?: string;
}

/** Options shared by every write of the session cookie. */
export function sessionCookieOptions() {
  return {
    httpOnly: true,
    // "none" lets the session work when the app is embedded in the IOsense portal (iframe).
    sameSite: (process.env.SESSION_SAME_SITE || "lax") as "lax" | "strict" | "none",
    secure:
      process.env.SESSION_SAME_SITE === "none" ||
      process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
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
 */
export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  return decodeSession(store.get(SESSION_COOKIE)?.value) ?? readSharedSession(readOrgCookie(store.get(ORG_COOKIE)?.value));
}
