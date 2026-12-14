import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readToken, signToken } from "@/security/access";
import { bindToken, siteOfOrganisation } from "./iosenseSite";
import type { Session } from "./session";

/**
 * The IOsense sessions kept on the server, one for each organisation, so the application stays
 * signed in when it is opened again (the owner's choice of 2026-12-07) without ever showing one
 * organisation the data of another.
 *
 * - A session is written when an SSO sign-in succeeds, under the organisation IOsense names for
 *   that user. The browser also gets a signed, httpOnly cookie that names its organisation and
 *   nothing else (ORG_COOKIE); the browser can neither read nor make one.
 * - A request whose browser has no session cookie of its own gets the saved session of the
 *   organisation named by its ORG_COOKIE. A browser's own session cookie always comes first.
 * - A browser with no ORG_COOKIE gets a saved session only while a single organisation has signed
 *   in on this server: then there is nothing to mix. As soon as two organisations are saved,
 *   such a browser gets none and has to sign in: no organisation is used as a default.
 * - The file stays on the server (data/iosense-session.json, out of git, readable by the server
 *   user only). No API returns it.
 * - A session is removed when IOsense no longer accepts its token; the next SSO sign-in of that
 *   organisation writes a new one.
 * - Security Mode is not affected: with Security Mode ON the data stays closed as before.
 * - IOSENSE_SESSION_FILE names another file; the value "off" turns this off (the tests do).
 */
export const ORG_COOKIE = "iosense_org";
export const ORG_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

const file = () => process.env.IOSENSE_SESSION_FILE || path.join(process.cwd(), "data", "iosense-session.json");
const off = () => process.env.IOSENSE_SESSION_FILE === "off";

type Saved = Session & { savedAt?: string };

/** The value of the ORG_COOKIE for an organisation. */
export const makeOrgCookie = (organisation: string): string => signToken("org", { org: organisation }, ORG_COOKIE_MAX_AGE_SECONDS);

/** The organisation an ORG_COOKIE names, when the cookie is ours. */
export const readOrgCookie = (raw: string | undefined): string | null => readToken<{ org: string }>("org", raw)?.org || null;

const usable = (s: unknown): s is Saved => typeof s === "object" && s !== null && typeof (s as Saved).token === "string" && (s as Saved).token.length > 0;

/** Every saved session, by organisation. The earlier file held one session: it is read as that organisation's. */
function readAll(): Record<string, Saved> {
  if (off()) return {};
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return {};
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { sessions?: Record<string, unknown> } | Saved | null;
    if (!parsed) return {};
    if (usable(parsed)) return parsed.organisation ? { [parsed.organisation]: parsed } : {};
    const all: Record<string, Saved> = {};
    for (const [organisation, session] of Object.entries((parsed as { sessions?: Record<string, unknown> }).sessions ?? {})) {
      if (usable(session)) all[organisation] = session;
    }
    return all;
  } catch (e) {
    console.error("[auth] could not read the saved IOsense sessions:", (e as Error)?.message);
    return {};
  }
}

function writeAll(all: Record<string, Saved>): void {
  const target = file();
  if (Object.keys(all).length === 0) {
    rmSync(/* turbopackIgnore: true */ target, { force: true });
    return;
  }
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ sessions: all }), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
}

/**
 * The saved session for a browser without one of its own. `organisation` is what its ORG_COOKIE
 * names (null: it has none).
 */
export function readSharedSession(organisation: string | null): Session | null {
  const all = readAll();
  const names = Object.keys(all);
  const pick = organisation ? all[organisation] : names.length === 1 ? all[names[0]] : undefined;
  if (!pick) return null;
  // Its token goes to the IOsense site of its organisation, and only there.
  bindToken(pick.token, siteOfOrganisation(pick.organisation));
  return { token: pick.token, userId: pick.userId, organisation: pick.organisation };
}

export function saveSharedSession(session: Session): void {
  if (off() || !session.organisation) return;
  try {
    writeAll({ ...readAll(), [session.organisation]: { ...session, savedAt: new Date().toISOString() } });
  } catch (e) {
    console.error("[auth] could not save the IOsense session:", (e as Error)?.message);
  }
}

/** Removes the saved session that holds this token: the one IOsense refused. */
export function clearSharedSession(token: string | undefined): void {
  if (off() || !token) return;
  try {
    const all = readAll();
    const left = Object.fromEntries(Object.entries(all).filter(([, session]) => session.token !== token));
    if (Object.keys(left).length !== Object.keys(all).length) writeAll(left);
  } catch (e) {
    console.error("[auth] could not remove the saved IOsense session:", (e as Error)?.message);
  }
}
