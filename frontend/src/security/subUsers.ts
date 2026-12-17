import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { LOCATION_ID } from "@/services/dashboard/locations";
import { cleanGrant, unionAccess, type Access } from "./grants";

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
  /** Where the person's access comes from: their IOsense role (the access set for that role), or their own ticks (`access`). */
  accessFrom: "role" | "custom";
  /** The person's own ticks, used when accessFrom is "custom". */
  access: Access;
  createdAt: string;
}
interface Stored extends Omit<SubUser, "accessFrom"> {
  accessFrom?: unknown;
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
/** One person of the master account's IOsense sub-user list, with the ids of their IOsense roles. */
export interface RosterPerson {
  userId: string;
  email: string;
  name: string;
  /** As IOsense gave it (active, inactive, suspended); missing in a reading saved before 2026-12-10. */
  status?: string;
  roleIds: string[];
}
/**
 * Who has which IOsense role, as last read from the master account's sub-user management (when the
 * Administration page reads it, and at a sub-user's sign-in). Access by role is checked against it.
 */
export interface Roster {
  at: string;
  masterUserId: string;
  roles: { id: string; name: string }[];
  people: RosterPerson[];
}
/** The access this application gives the people of one IOsense role, by role id. */
export type RoleAccess = Record<string, { name: string; access: Access }>;
interface Org {
  users: Stored[];
  seen: SeenUser[];
  master?: MasterAccount;
  roster?: Roster;
  roleAccess?: RoleAccess;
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
        ...(org?.roster && Array.isArray(org.roster.people) && Array.isArray(org.roster.roles) && typeof org.roster.masterUserId === "string" ? { roster: org.roster } : {}),
        ...(org?.roleAccess && typeof org.roleAccess === "object" ? { roleAccess: org.roleAccess } : {}),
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

/** A person saved before access by role came has their own ticks, when they were given any; otherwise their role's access. */
const accessFromOf = (accessFrom: unknown, access: Access): SubUser["accessFrom"] => (accessFrom === "role" || accessFrom === "custom" ? accessFrom : Object.keys(access).length ? "custom" : "role");
const open = ({ id, kind, name, loginId, email, iosenseUserId, masterUserId, suspended, accessFrom, access, createdAt }: Stored): SubUser => {
  const own = cleanAccess(access);
  return { id, kind, name, ...(loginId ? { loginId } : {}), ...(email ? { email } : {}), ...(iosenseUserId ? { iosenseUserId } : {}), ...(masterUserId ? { masterUserId } : {}), suspended: suspended === true, accessFrom: accessFromOf(accessFrom, own), access: own, createdAt };
};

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
    // The two ways into the location: its dashboards unless the tick was taken away, its 3D view only when it was ticked.
    access[id] = { all: cleanGrant(place.all), floors, dashboard: place.dashboard !== false, threeD: place.threeD === true };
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

const line = (raw: unknown, max: number) => (typeof raw === "string" ? raw.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max + 1) : "");
const known = (organisation: string | undefined): string => {
  if (!organisation) throw new SubUserError("Your organisation is not known. Sign in to IOsense with a new SSO token, then manage the sub-users.");
  return organisation;
};

/** App accounts with a password are gone: sign-in is by IOsense SSO only. */
export const SSO_ONLY = "Sub-users sign in with IOsense SSO only. Set one up from the sub-users of your IOsense master account.";

/** Changes a sub-user: the name, the grants, suspended or not. Nothing else (there is no password here). */
export function changeSubUser(organisation: string | undefined, id: unknown, sent: { name?: unknown; access?: unknown; accessFrom?: unknown; suspended?: unknown; password?: unknown }): SubUser {
  const org = known(organisation);
  const user = (readAll()[org]?.users ?? []).find((u) => u.id === id);
  if (!user) throw new SubUserError("This sub-user is not in your list.");
  const next: Stored = { ...user };
  if (sent.name !== undefined) {
    const name = line(sent.name, 60);
    if (!name || name.length > 60) throw new SubUserError("Give the sub-user a name of at most 60 characters.");
    next.name = name;
  }
  // Own ticks sent: the person's access is their own from now on. "role": back to the access of their IOsense role (the ticks are kept).
  if (sent.access !== undefined) {
    next.access = cleanAccess(sent.access);
    next.accessFrom = "custom";
  }
  if (sent.accessFrom !== undefined) {
    if (sent.accessFrom !== "role" && sent.accessFrom !== "custom") throw new SubUserError("Access comes from the IOsense role or is set for the person.");
    next.accessFrom = sent.accessFrom;
  }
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

/* Access by IOsense role. */

const ROLE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const lower = (v: string | undefined) => (v ?? "").trim().toLowerCase();

/** Saves who has which IOsense role, as just read from the master account's sub-user management. */
export function saveRoster(organisation: string | undefined, masterUserId: string, list: { users: { userId: string; email: string; name: string; status?: string; roleIds: string[] }[]; roles: { id: string; name: string }[] }) {
  if (!organisation || !masterUserId) return;
  const roster: Roster = {
    at: new Date().toISOString(),
    masterUserId,
    roles: list.roles.filter((r) => ROLE_ID.test(r.id)).map((r) => ({ id: r.id, name: r.name.slice(0, 80) })),
    people: list.users.filter((p) => p.userId || p.email).map((p) => ({ userId: p.userId, email: lower(p.email), name: p.name.slice(0, 80), status: (p.status ?? "").slice(0, 20), roleIds: p.roleIds.filter((id) => ROLE_ID.test(id)) })),
  };
  try {
    write(organisation, (old) => ({ ...old, roster }));
  } catch (e) {
    console.error("[sub-users] could not save the roles read from IOsense:", (e as Error)?.message);
  }
}

export const readRoster = (organisation: string | undefined): Roster | null => (organisation ? (readAll()[organisation]?.roster ?? null) : null);

/** The access set for each IOsense role, cleaned. */
export function readRoleAccess(organisation: string | undefined): RoleAccess {
  const saved = organisation ? (readAll()[organisation]?.roleAccess ?? {}) : {};
  const out: RoleAccess = {};
  for (const [id, role] of Object.entries(saved)) if (ROLE_ID.test(id) && role && typeof role === "object") out[id] = { name: typeof role.name === "string" ? role.name : id, access: cleanAccess(role.access) };
  return out;
}

/** Sets the access of the people of one IOsense role. The role must be one IOsense gave for the master account. */
export function setRoleAccess(organisation: string | undefined, roleId: unknown, access: unknown): { id: string; name: string; access: Access } {
  const org = known(organisation);
  const role = readRoster(org)?.roles.find((r) => r.id === roleId);
  if (!role) throw new SubUserError("This role is not one of your IOsense roles. Refresh the list and try again.");
  const clean = cleanAccess(access);
  write(org, (old) => ({ ...old, roleAccess: { ...(old.roleAccess ?? {}), [role.id]: { name: role.name, access: clean } } }));
  return { id: role.id, name: role.name, access: clean };
}

/**
 * Takes a location that is deleted out of every sub-user's and every role's access, so a new location that gets
 * the same address starts with nobody's access. Nothing else of anybody's access changes.
 */
export function forgetLocationAccess(organisation: string, location: string) {
  const org = readAll()[organisation];
  if (!org) return;
  const given = (access: unknown) => Object.hasOwn((access ?? {}) as Access, location);
  const roles = Object.entries(org.roleAccess ?? {});
  if (!org.users.some((u) => given(u.access)) && !roles.some(([, role]) => given(role?.access))) return;
  const without = (access: Access): Access => Object.fromEntries(Object.entries(access).filter(([id]) => id !== location));
  write(organisation, (old) => ({
    ...old,
    // Where the access comes from is written down with it: own ticks that end up empty must not become the role's access.
    users: old.users.map((u) => (given(u.access) ? { ...u, accessFrom: accessFromOf(u.accessFrom, cleanAccess(u.access)), access: without(u.access) } : u)),
    ...(old.roleAccess ? { roleAccess: Object.fromEntries(Object.entries(old.roleAccess).map(([id, role]) => [id, given(role?.access) ? { ...role, access: without(role.access) } : role])) } : {}),
  }));
}

const sameLogin = (who: { userId?: string; email?: string }) => (p: { userId?: string; email?: string; iosenseUserId?: string }) => (!!who.userId && (p.userId === who.userId || p.iosenseUserId === who.userId)) || (!!who.email && lower(p.email) === lower(who.email));

/**
 * An IOsense login as this application sees it, from one reading of the file: the person set up
 * here (null when never set up), the person in the master account's list of roles (null when not
 * listed), and the access that follows: their own ticks when they have Custom access, otherwise
 * everything their IOsense roles are given.
 */
export function resolveIosensePerson(organisation: string | undefined, who: { userId?: string; email?: string }): { user: SubUser | null; listed: (RosterPerson & { masterUserId: string }) | null; access: Access; from: SubUser["accessFrom"] } {
  const org = organisation ? readAll()[organisation] : undefined;
  if (!org) return { user: null, listed: null, access: {}, from: "role" };
  const stored = org.users.find((u) => u.kind === "iosense" && sameLogin(who)(u));
  const user = stored ? open(stored) : null;
  const person = org.roster?.people.find(sameLogin(who)) ?? (user ? org.roster?.people.find(sameLogin({ userId: user.iosenseUserId, email: user.email })) : undefined);
  const listed = person && org.roster ? { ...person, masterUserId: org.roster.masterUserId } : null;
  if (user?.accessFrom === "custom") return { user, listed, access: user.access, from: "custom" };
  const roles = org.roleAccess ?? {};
  return { user, listed, access: unionAccess((person?.roleIds ?? []).map((id) => cleanAccess(roles[id]?.access))), from: "role" };
}

/** Everybody who may be given access: the people of the master account's list and the people set up here, each with the access that follows. */
export function everyonesAccess(organisation: string | undefined): { suspended: boolean; access: Access }[] {
  const org = organisation ? readAll()[organisation] : undefined;
  if (!org) return [];
  const people = org.roster?.people ?? [];
  const records = org.users.map(open);
  const out = people.map((p) => {
    const found = resolveIosensePerson(organisation, p);
    return { suspended: found.user?.suspended ?? false, access: found.access };
  });
  for (const user of records) if (!people.some(sameLogin({ userId: user.iosenseUserId, email: user.email }))) out.push({ suspended: user.suspended, access: user.accessFrom === "custom" ? user.access : {} });
  return out;
}
