import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { LOCATIONS } from "@/services/dashboard/locations";
import { cleanGrant, type Access } from "./grants";

/**
 * The sub-users of an organisation: the people the master user (the Admin) gives access to.
 * Kept on the server (data/sub-users.json, out of git), apart for every organisation.
 *
 * A sub-user signs in one of two ways:
 * - "iosense": with their own IOsense login. They are known by the e-mail address (or user id) of
 *   that login; their password is IOsense's and is never seen here.
 * - "app": with a login name and a password made here. The password is kept as a salted scrypt
 *   hash only; it is never stored, logged or sent anywhere as text.
 * Nothing of this file reaches a browser except through the Admin's own pages, without any hash.
 */
export interface SubUser {
  id: string;
  kind: "app" | "iosense";
  name: string;
  /** app: the login, an e-mail address (kept in lower case; accounts made before 2026-12-10 may hold a plain name). */
  loginId?: string;
  /** iosense: the e-mail address of the IOsense login (kept in lower case). */
  email?: string;
  /** iosense: the user id IOsense gave at sign-in, when it is known. */
  iosenseUserId?: string;
  /** iosense: the IOsense master account the person is a sub-user of (picked from that account's list). They sign in only while IOsense still names it as their master. */
  masterUserId?: string;
  suspended: boolean;
  access: Access;
  createdAt: string;
}
interface Stored extends SubUser {
  password?: { algorithm: "scrypt"; salt: string; hash: string };
}
/** An IOsense login that signed in to this application: the master user can pick it as a sub-user. */
export interface SeenUser {
  userId: string;
  email: string;
  name: string;
  at: string;
}
/** The IOsense master account of the organisation: the last one that signed in with SSO. */
export interface MasterAccount {
  userId: string;
  email: string;
  name: string;
  at: string;
}
interface Org {
  users: Stored[];
  seen: SeenUser[];
  master?: MasterAccount;
}

export class SubUserError extends Error {}
export const SUB_USER_MAX = 100;
const SEEN_MAX = 50;
const ID = /^su[a-f0-9]{10}$/;

/** The tests point this at a file of their own. */
const file = () => process.env.SUBUSERS_FILE || path.join(process.cwd(), "data", "sub-users.json");

function readAll(): Record<string, Org> {
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return {};
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { organisations?: Record<string, Partial<Org>> } | null;
    const all: Record<string, Org> = {};
    for (const [organisation, org] of Object.entries(parsed?.organisations ?? {})) {
      all[organisation] = {
        users: (Array.isArray(org?.users) ? org.users : []).filter((u) => u && typeof u.id === "string" && ID.test(u.id) && (u.kind === "app" || u.kind === "iosense") && typeof u.name === "string"),
        seen: (Array.isArray(org?.seen) ? org.seen : []).filter((s) => s && typeof s.userId === "string" && typeof s.email === "string"),
        ...(org?.master && typeof org.master.userId === "string" && org.master.userId ? { master: org.master } : {}),
      };
    }
    return all;
  } catch (e) {
    console.error("[sub-users] could not read the sub-users:", (e as Error)?.message);
    return {};
  }
}

function write(organisation: string, change: (org: Org) => Org) {
  const target = file();
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  const all = readAll();
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ organisations: { ...all, [organisation]: change(all[organisation] ?? { users: [], seen: [] }) } }, null, 1), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
}

const open = ({ id, kind, name, loginId, email, iosenseUserId, masterUserId, suspended, access, createdAt }: Stored): SubUser => ({ id, kind, name, ...(loginId ? { loginId } : {}), ...(email ? { email } : {}), ...(iosenseUserId ? { iosenseUserId } : {}), ...(masterUserId ? { masterUserId } : {}), suspended: suspended === true, access: cleanAccess(access), createdAt });

/** Only known locations, and for each floor a clean grant. */
export function cleanAccess(raw: unknown): Access {
  const sent = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, { all?: unknown; floors?: unknown; dashboard?: unknown; threeD?: unknown }>;
  const access: Access = {};
  for (const location of LOCATIONS) {
    const place = sent[location.id];
    if (!place || typeof place !== "object") continue;
    const floors: Access[string]["floors"] = {};
    for (const [key, grant] of Object.entries((typeof place.floors === "object" && place.floors !== null ? place.floors : {}) as Record<string, unknown>)) {
      if (/^(4|5|fl[a-f0-9]{10})$/.test(key)) floors[key] = cleanGrant(grant);
    }
    // The two ways into the location. A setting from before these ticks has neither value: both are open, as then.
    access[location.id] = { all: cleanGrant(place.all), floors, dashboard: place.dashboard !== false, threeD: place.threeD !== false };
  }
  return access;
}

export const readSubUsers = (organisation: string | undefined): SubUser[] => (organisation ? (readAll()[organisation]?.users ?? []).map(open) : []);
export const readSeenUsers = (organisation: string | undefined): SeenUser[] => (organisation ? (readAll()[organisation]?.seen ?? []) : []);
export const readMasterAccount = (organisation: string | undefined): MasterAccount | null => (organisation ? (readAll()[organisation]?.master ?? null) : null);

/** A sub-user by id, in whatever organisation it is, with that organisation. */
export function findSubUser(id: unknown): { user: SubUser; organisation: string } | null {
  if (typeof id !== "string" || !ID.test(id)) return null;
  for (const [organisation, org] of Object.entries(readAll())) {
    const user = org.users.find((u) => u.id === id);
    if (user) return { user: open(user), organisation };
  }
  return null;
}

/** The sub-user an IOsense login is, in its own organisation: by e-mail address, or by the IOsense user id. */
export function findIosenseSubUser(organisation: string | undefined, who: { userId?: string; email?: string }): SubUser | null {
  if (!organisation) return null;
  const email = who.email?.trim().toLowerCase();
  const user = (readAll()[organisation]?.users ?? []).find((u) => u.kind === "iosense" && ((!!email && u.email === email) || (!!who.userId && u.iosenseUserId === who.userId)));
  return user ? open(user) : null;
}

const line = (raw: unknown, max: number) => (typeof raw === "string" ? raw.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max + 1) : "");
const hashOf = (password: string) => {
  const salt = randomBytes(16);
  return { algorithm: "scrypt" as const, salt: salt.toString("hex"), hash: scryptSync(password, salt, 64).toString("hex") };
};
function passwordOf(raw: unknown): string {
  if (typeof raw !== "string" || raw.length < 8) throw new SubUserError("Give a password of at least 8 characters.");
  // The rule of 2026-12-10: an upper-case letter, a number and a special character.
  if (!/[A-Z]/.test(raw) || !/[0-9]/.test(raw) || !/[^A-Za-z0-9\s]/.test(raw)) throw new SubUserError("The password needs an upper-case letter, a number and a special character (for example @, #, ! or $).");
  if (raw.length > 200) throw new SubUserError("The password is too long.");
  return raw;
}
const known = (organisation: string | undefined): string => {
  if (!organisation) throw new SubUserError("Your organisation is not known. Sign in to IOsense with a new SSO token, then manage the sub-users.");
  return organisation;
};

/** Adds a sub-user. An existing one is never overwritten: a login name or e-mail address in use is refused. */
export function addSubUser(organisation: string | undefined, sent: { kind?: unknown; name?: unknown; loginId?: unknown; email?: unknown; password?: unknown; access?: unknown }): SubUser {
  const org = known(organisation);
  const all = readAll();
  const users = all[org]?.users ?? [];
  if (users.length >= SUB_USER_MAX) throw new SubUserError(`An organisation can have at most ${SUB_USER_MAX} sub-users.`);
  const name = line(sent.name, 60);
  if (!name) throw new SubUserError("Give the sub-user a name.");
  if (name.length > 60) throw new SubUserError("A name can have at most 60 characters.");
  // An IOsense login is picked from the master account's own sub-users in IOsense (addIosenseSubUser), never typed here.
  if (sent.kind === "iosense") throw new SubUserError("Pick the person from the sub-users of your IOsense master account.");
  // The login name of an app account is the person's e-mail address (the rule of 2026-12-10).
  const loginId = line(sent.loginId, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(loginId)) throw new SubUserError("Give the person's e-mail address as the login, for example name@company.com.");
  // A login name is one person's in the whole application, so a sign-in finds one account only.
  if (Object.values(all).some((o) => o.users.some((u) => u.loginId === loginId))) throw new SubUserError("This e-mail address is in use as a login. Choose another one.");
  const user: Stored = { id: `su${randomBytes(5).toString("hex")}`, kind: "app", name, loginId, password: hashOf(passwordOf(sent.password)), suspended: false, access: cleanAccess(sent.access), createdAt: new Date().toISOString() };
  write(org, (old) => ({ ...old, users: [...old.users, user] }));
  return open(user);
}

/** Changes a sub-user: the name, the grants, suspended or not, and (app accounts) a new password. Nothing else. */
export function changeSubUser(organisation: string | undefined, id: unknown, sent: { name?: unknown; access?: unknown; suspended?: unknown; password?: unknown }): SubUser {
  const org = known(organisation);
  const user = (readAll()[org]?.users ?? []).find((u) => u.id === id);
  if (!user) throw new SubUserError("This sub-user is not in your list.");
  const next: Stored = { ...user };
  if (sent.name !== undefined) {
    const name = line(sent.name, 60);
    if (!name || name.length > 60) throw new SubUserError("Give the sub-user a name of at most 60 characters.");
    next.name = name;
  }
  if (sent.access !== undefined) next.access = cleanAccess(sent.access);
  if (sent.suspended !== undefined) next.suspended = sent.suspended === true;
  if (sent.password !== undefined) {
    if (user.kind !== "app") throw new SubUserError("This sub-user signs in with IOsense: the password is IOsense’s.");
    next.password = hashOf(passwordOf(sent.password));
  }
  write(org, (old) => ({ ...old, users: old.users.map((u) => (u.id === user.id ? next : u)) }));
  return open(next);
}

/**
 * Sets up a sub-user of the IOsense master account: `person` must come from that account's own
 * sub-user list in IOsense, read by the server with the master's token (never from a browser).
 * A person already set up (by IOsense user id or by e-mail address) is not added twice: the record
 * is tied to the master account and its IOsense user id, and its access is kept.
 */
export function addIosenseSubUser(organisation: string | undefined, person: { userId: string; email: string; name: string }, masterUserId: string): SubUser {
  const org = known(organisation);
  const email = person.email.trim().toLowerCase();
  if (!person.userId || !masterUserId) throw new SubUserError("IOsense did not name this person or the master account. Refresh the list and try again.");
  const users = readAll()[org]?.users ?? [];
  const same = users.find((u) => u.kind === "iosense" && ((!!email && u.email === email) || u.iosenseUserId === person.userId));
  if (same) {
    const next: Stored = { ...same, iosenseUserId: person.userId, masterUserId, ...(email ? { email } : {}) };
    write(org, (old) => ({ ...old, users: old.users.map((u) => (u.id === same.id ? next : u)) }));
    return open(next);
  }
  if (users.length >= SUB_USER_MAX) throw new SubUserError(`An organisation can have at most ${SUB_USER_MAX} sub-users.`);
  const name = line(person.name, 60) || line(email, 60) || "IOsense sub-user";
  const user: Stored = { id: `su${randomBytes(5).toString("hex")}`, kind: "iosense", name: name.slice(0, 60), ...(email ? { email } : {}), iosenseUserId: person.userId, masterUserId, suspended: false, access: {}, createdAt: new Date().toISOString() };
  write(org, (old) => ({ ...old, users: [...old.users, user] }));
  return open(user);
}

/** Notes the IOsense master account of an organisation, at its SSO sign-in. */
export function noteMasterAccount(organisation: string | undefined, who: { userId: string; email: string; name: string }) {
  if (!organisation || !who.userId) return;
  try {
    write(organisation, (old) => ({ ...old, master: { userId: who.userId, email: who.email.trim().toLowerCase(), name: who.name.slice(0, 80), at: new Date().toISOString() } }));
  } catch (e) {
    console.error("[sub-users] could not note the master account:", (e as Error)?.message);
  }
}

export function removeSubUser(organisation: string | undefined, id: unknown) {
  const org = known(organisation);
  if (!(readAll()[org]?.users ?? []).some((u) => u.id === id)) throw new SubUserError("This sub-user is not in your list.");
  write(org, (old) => ({ ...old, users: old.users.filter((u) => u.id !== id) }));
}

// Compared against when the login name is unknown, so an unknown name takes as long as a wrong password.
const DUMMY_SALT = Buffer.alloc(16, 9);
const DUMMY_HASH = scryptSync("not-a-password", DUMMY_SALT, 64);

/** The app-account sub-user, when the login name exists and the password is right; otherwise null. A suspended account does not sign in. */
export function verifySubUser(loginId: string, password: string): { user: SubUser; organisation: string } | null {
  const wanted = loginId.trim().toLowerCase();
  let found: { user: Stored; organisation: string } | null = null;
  for (const [organisation, org] of Object.entries(readAll())) {
    const user = org.users.find((u) => u.kind === "app" && u.loginId === wanted && u.password?.algorithm === "scrypt");
    if (user) found = { user, organisation };
  }
  try {
    const salt = found ? Buffer.from(found.user.password!.salt, "hex") : DUMMY_SALT;
    const expected = found ? Buffer.from(found.user.password!.hash, "hex") : DUMMY_HASH;
    const given = scryptSync(password, salt, expected.length || 64);
    const same = expected.length === given.length && timingSafeEqual(expected, given);
    return found && same && !found.user.suspended ? { user: open(found.user), organisation: found.organisation } : null;
  } catch {
    return null;
  }
}

/** Notes an IOsense login that signed in, so the master user can pick it; a sub-user known by e-mail gets its IOsense user id. */
export function noteSeenUser(organisation: string | undefined, who: { userId?: string; email?: string; name?: string }) {
  if (!organisation || !who.userId) return;
  const email = (who.email ?? "").trim().toLowerCase();
  try {
    write(organisation, (old) => ({
      ...old,
      users: old.users.map((u) => (u.kind === "iosense" && !!email && u.email === email && u.iosenseUserId !== who.userId ? { ...u, iosenseUserId: who.userId } : u)),
      seen: [{ userId: who.userId as string, email, name: (who.name ?? "").slice(0, 80), at: new Date().toISOString() }, ...old.seen.filter((s) => s.userId !== who.userId)].slice(0, SEEN_MAX),
    }));
  } catch (e) {
    console.error("[sub-users] could not note the IOsense login:", (e as Error)?.message);
  }
}
