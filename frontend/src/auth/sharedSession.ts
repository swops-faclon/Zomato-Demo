import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Session } from "./session";

/**
 * The IOsense session kept on the server, so the application stays signed in when it is opened
 * again: in another browser, after the browser's own cookie has ended, or after a restart.
 * The owner of the application chose this on 2026-12-07, knowing that with Security Mode OFF
 * anyone who has the address then sees the live data without a sign-in of their own.
 *
 * - It is written when an SSO sign-in succeeds, and used for any request whose browser carries
 *   no session cookie of its own. A browser's own cookie always comes first.
 * - It stays on the server (data/iosense-session.json, kept out of git, readable by the server
 *   user only). No API returns it and nothing in the browser can read or change it.
 * - It is removed when IOsense no longer accepts its token; the next SSO sign-in writes a new one.
 * - Security Mode is not affected: with Security Mode ON the data stays closed as before.
 * - IOSENSE_SESSION_FILE names another file; the value "off" turns this off (the tests do).
 */
const file = () => process.env.IOSENSE_SESSION_FILE || path.join(process.cwd(), "data", "iosense-session.json");
const off = () => process.env.IOSENSE_SESSION_FILE === "off";

export function readSharedSession(): Session | null {
  if (off()) return null;
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return null;
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as Partial<Session> | null;
    if (!parsed || typeof parsed.token !== "string" || !parsed.token) return null;
    return { token: parsed.token, userId: parsed.userId, organisation: parsed.organisation };
  } catch (e) {
    console.error("[auth] could not read the saved IOsense session:", (e as Error)?.message);
    return null;
  }
}

export function saveSharedSession(session: Session): void {
  if (off()) return;
  const target = file();
  try {
    mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
    const draft = `${target}.${process.pid}.tmp`;
    writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ ...session, savedAt: new Date().toISOString() }), { mode: 0o600 });
    renameSync(/* turbopackIgnore: true */ draft, target);
  } catch (e) {
    console.error("[auth] could not save the IOsense session:", (e as Error)?.message);
  }
}

/**
 * Removes the saved session when it is the one IOsense refused: `token` is the token of the
 * browser's own cookie, if it had one. A browser with an older cookie of its own does not remove
 * a newer saved session.
 */
export function clearSharedSession(token?: string): void {
  if (off()) return;
  try {
    const saved = readSharedSession();
    if (!saved || (token && token !== saved.token)) return;
    rmSync(/* turbopackIgnore: true */ file(), { force: true });
  } catch (e) {
    console.error("[auth] could not remove the saved IOsense session:", (e as Error)?.message);
  }
}
