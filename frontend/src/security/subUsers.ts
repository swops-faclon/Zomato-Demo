import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { LOCATION_ID } from "@/services/dashboard/locations";
import { cleanGrant, type Access } from "./grants";

/**
 * The sub-users of an organisation: the people the master user (the Admin) gives access to.
 * Kept on the server (data/sub-users.json, out of git), apart for every organisation.
 *
 * A sub-user signs in with IOsense SSO only (the rule of 2026-12-10): "iosense", one of the master
 * account's own sub-users in IOsense, known by the IOsense user id and e-mail address. Their password
 * is IOsense's and is never seen here.
 * "app" records (a login name and a password made here) are from before that rule: they cannot sign
 * in any more, are only listed so the master user can remove them, and no new one is made.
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

/** Only well-formed location ids (the locations of an organisation change, so the ids are not checked against a list), and for each floor a clean grant. */
export function cleanAccess(raw: unknown): Access {
  const sent = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, { all?: unknown; floors?: unknown; dashboard?: unknown; threeD?: unknown }>;
  const access: Access = {};
  for (const id of Object.keys(sent).filter((key) => LOCATION_ID.test(key))) {
    const place = sent[id];
    if (!place || typeof place !== "object") continue;
    const floors: Access[string]["floors"] = {};
    for (const [key, grant] of Object.entries((typeof place.floors === "object" && place.floors !== null ? place.floors : {}) as Record<string, unknown>)) {
      if (/^(4|5|fl[a-f0-9]{10})$/.test(key)) floors[key] = cleanGrant(grant);
    }
    // The two ways into the location. A setting from before these ticks has neither value: both are open, as then.
    access[id] = { all: cleanGrant(place.all), floors, dashboard: place.dashboard !== false, threeD: place.threeD !== false };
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
const known = (organisation: string | undefined): string => {
  if (!organisation) throw new SubUserError("Your organisation is not known. Sign in to IOsense with a new SSO token, then manage the sub-users.");
  return organisation;
};

/** App accounts with a password are gone: sign-in is by IOsense SSO only. */
export const SSO_ONLY = "Sub-users sign in with IOsense SSO only. Set one up from the sub-users of your IOsense master account.";

/** Changes a sub-user: the name, the grants, suspended or not. Nothing else (there is no password here). */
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
  if (sent.password !== undefined) throw new SubUserError("Sub-users sign in with IOsense: the password is IOsense’s.");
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
