import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PublicUser, Role } from "./users";

/**
 * The access session: what a user holds after the password was verified at reception. It is a
 * signed, httpOnly cookie made by the server ({ user, expiry } + HMAC-SHA256), so the browser can
 * neither read it from scripts nor make or change one. It is separate from the IOsense session
 * cookie and does not touch it.
 *
 * With Security Mode ON, only a valid access session of an Admin opens the floors and the data
 * APIs (checked in proxy.ts on every request).
 */
export const ACCESS_COOKIE = "bms_access";
export const ACCESS_MAX_AGE_SECONDS = 60 * 60 * 8;

let cached: Buffer | null = null;
/** The signing key: ACCESS_SECRET from the environment, or a random one kept in config/.access-secret. */
function secret(): Buffer {
  if (cached) return cached;
  if (process.env.ACCESS_SECRET) return (cached = Buffer.from(process.env.ACCESS_SECRET));
  const target = path.join(process.cwd(), "config", ".access-secret");
  if (existsSync(/* turbopackIgnore: true */ target)) return (cached = Buffer.from(readFileSync(/* turbopackIgnore: true */ target, "utf8").trim(), "hex"));
  const made = randomBytes(32);
  try {
    mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
    writeFileSync(/* turbopackIgnore: true */ target, made.toString("hex"), { mode: 0o600, flag: "wx" });
  } catch {
    // Another process wrote it first: use that one.
    if (existsSync(/* turbopackIgnore: true */ target)) return (cached = Buffer.from(readFileSync(/* turbopackIgnore: true */ target, "utf8").trim(), "hex"));
  }
  return (cached = made);
}

const sign = (body: string) => createHmac("sha256", secret()).update(body).digest("base64url");

/** A signed value: the data and when it runs out, with our signature. `kind` keeps one sort of token from being used as another. */
export function signToken<T extends object>(kind: string, data: T, seconds: number): string {
  const body = Buffer.from(JSON.stringify({ ...data, kind, exp: Date.now() + seconds * 1000 })).toString("base64url");
  return `${body}.${sign(body)}`;
}

/** The data of a signed value, when its signature is ours, it is of this kind and it has not run out. */
export function readToken<T extends object>(kind: string, raw: string | undefined): T | null {
  if (!raw) return null;
  const [body, signature, extra] = raw.split(".");
  if (!body || !signature || extra !== undefined) return null;
  try {
    const expected = Buffer.from(sign(body));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T & { exp: number; kind: string };
    if (parsed.kind !== kind || typeof parsed.exp !== "number" || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const makeAccessToken = (user: PublicUser): string => signToken("access", user, ACCESS_MAX_AGE_SECONDS);

/** The user of a cookie value, when its signature is ours and it has not run out. */
export function readAccessToken(raw: string | undefined): PublicUser | null {
  const parsed = readToken<PublicUser>("access", raw);
  if (!parsed) return null;
  const { userId, role, displayName, badge, host } = parsed;
  return { userId, role: role as Role, displayName, ...(badge ? { badge } : {}), ...(host ? { host } : {}) };
}

/**
 * What each role may do while Security Mode is ON. One place, used by the route guard, the page
 * and the browser.
 * - Admin: every floor, the monitoring data, and the other pages (main dashboard, UPS pages).
 * - Employer: every floor and the monitoring data of the 3D page; not the other pages.
 * - Visitor: Floor 5 only, as a place to walk into; no monitoring data at all.
 */
export { VISITOR_FLOOR } from "./permissions";
/** May read the monitoring data (the data APIs). */
export const readsData = (user: PublicUser | null): boolean => user?.role === "admin" || user?.role === "employer";
/** May open the pages other than the 3D page. */
export const opensPages = (user: PublicUser | null): boolean => user?.role === "admin";

export function accessCookieOptions() {
  return {
    httpOnly: true,
    sameSite: (process.env.SESSION_SAME_SITE || "lax") as "lax" | "strict" | "none",
    secure: process.env.SESSION_SAME_SITE === "none" || process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ACCESS_MAX_AGE_SECONDS,
  };
}
