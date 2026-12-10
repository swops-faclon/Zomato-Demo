import "server-only";
import { readSharedSession } from "@/auth/sharedSession";
import { listAccountSubUsers, type IOsenseSubUser, type IOsenseSubUserList } from "@/services/iosense/subUsers";
import type { Access } from "./grants";
import { readMasterAccount, readRoleAccess, readRoster, readSubUsers, resolveIosensePerson, saveRoster, type SubUser } from "./subUsers";

/**
 * User management of the Administration page: the sub-users of the signed-in IOsense master
 * account, read live from IOsense with that account's own token (getSubUsers, fetchSubUserRoles,
 * fetchRoleSubUsers), each with the access this application gives them, and the account's IOsense
 * roles with the access set for each. Only the master account's own people are listed.
 */
export interface ManagedSubUser extends IOsenseSubUser {
  /** The person set up here (suspended, or with Custom access); null: never set up, their roles decide. */
  configured: SubUser | null;
  /** Where their access comes from, and that access. */
  from: SubUser["accessFrom"];
  access: Access;
}

export interface ManagedRole {
  id: string;
  name: string;
  /** How many of the listed people are in the role. */
  people: number;
  access: Access;
}

export interface ManagedSubUsers {
  master: { userId: string; email: string; name: string };
  users: ManagedSubUser[];
  roles: ManagedRole[];
  /** When the roles were read from IOsense (the access by role is checked against that reading). */
  rolesReadAt: string | null;
  /** IOsense logins set up in this application that IOsense does not list under this master account: they cannot sign in through it. */
  notInAccount: SubUser[];
  warning?: string;
}

const matches = (record: SubUser, person: IOsenseSubUser) => (!!person.userId && record.iosenseUserId === person.userId) || (!!person.email && record.email === person.email);

export async function managedSubUsers(token: string, organisation: string, master: ManagedSubUsers["master"]): Promise<ManagedSubUsers> {
  const list = await listAccountSubUsers(token);
  // The reading is kept: a sub-user's access by role is checked against it (also when this page is closed).
  if (list.rolesRead) saveRoster(organisation, master.userId, list);
  return withAccess(organisation, master, list);
}

/** This master account's IOsense reading as saved: who has which role, read from IOsense at the page's last load or Refresh. */
function savedReading(organisation: string, masterUserId: string): IOsenseSubUserList | null {
  const roster = readRoster(organisation);
  if (!roster || roster.masterUserId !== masterUserId) return null;
  const roleName = (id: string) => roster.roles.find((r) => r.id === id)?.name ?? id;
  const users = roster.people.map((p) => ({ userId: p.userId, email: p.email, name: p.name, status: p.status ?? "", roles: p.roleIds.map(roleName), roleIds: p.roleIds }));
  return { users, roles: roster.roles, rolesRead: true };
}

/**
 * The same list without asking IOsense again: from the reading saved at the last load or Refresh, with the
 * access as it is now. Used after a change made here (it changes nothing in IOsense); null when there is no reading of this account.
 */
export function savedSubUsers(organisation: string, master: ManagedSubUsers["master"]): ManagedSubUsers | null {
  const list = savedReading(organisation, master.userId);
  return list ? withAccess(organisation, master, list) : null;
}

function withAccess(organisation: string, master: ManagedSubUsers["master"], list: IOsenseSubUserList): ManagedSubUsers {
  const records = readSubUsers(organisation).filter((u) => u.kind === "iosense");
  const users = list.users.map((person) => {
    const { access, from } = resolveIosensePerson(organisation, person);
    return { ...person, configured: records.find((r) => matches(r, person)) ?? null, from, access };
  });
  const notInAccount = records.filter((r) => !list.users.some((person) => matches(r, person)) && (!r.masterUserId || r.masterUserId === master.userId));
  const given = readRoleAccess(organisation);
  const roster = readRoster(organisation);
  const roles = (list.rolesRead ? list.roles : (roster?.roles ?? [])).map((r) => ({ id: r.id, name: r.name, people: list.users.filter((u) => u.roleIds.includes(r.id)).length, access: given[r.id]?.access ?? {} }));
  return { master, users, roles, rolesReadAt: roster?.at ?? null, notInAccount, ...(list.warning ? { warning: list.warning } : {}) };
}

/**
 * The person with this IOsense user id, when the master account lists them; null otherwise. The reading saved
 * from this account's last list is enough; only a person it does not have is asked of IOsense.
 */
export async function findAccountSubUser(token: string, organisation: string, masterUserId: string, userId: unknown): Promise<IOsenseSubUser | null> {
  if (typeof userId !== "string" || !/^[a-zA-Z0-9]{6,64}$/.test(userId)) return null;
  const saved = savedReading(organisation, masterUserId)?.users.find((u) => u.userId === userId);
  if (saved) return saved;
  const list = await listAccountSubUsers(token);
  return list.users.find((u) => u.userId === userId) ?? null;
}

/**
 * At a sub-user's sign-in: who has which IOsense role is read again with the master account's session
 * kept on the server (only when it is that master account's), so a role given or changed in IOsense
 * counts from the person's next sign-in. When it cannot be read, the last reading stays.
 */
export async function refreshRoster(organisation: string | undefined): Promise<void> {
  const master = readMasterAccount(organisation);
  const kept = readSharedSession(organisation ?? null);
  if (!organisation || !master?.userId || !kept?.token || kept.userId !== master.userId) return;
  try {
    const list = await listAccountSubUsers(kept.token);
    if (list.rolesRead) saveRoster(organisation, master.userId, list);
  } catch (e) {
    console.error("[sub-users] could not read the roles again at sign-in:", (e as Error)?.message);
  }
}
