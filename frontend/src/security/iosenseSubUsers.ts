import "server-only";
import { listAccountSubUsers, type IOsenseSubUser } from "@/services/iosense/subUsers";
import { readSubUsers, type SubUser } from "./subUsers";

/**
 * The sub-user management of the navigation page: the sub-users of the signed-in IOsense master
 * account, read live from IOsense with that account's own token, each with the access this
 * application gives them (null: not set up yet). Only the master account's own people are listed.
 */
export interface ManagedSubUser extends IOsenseSubUser {
  configured: SubUser | null;
}

export interface ManagedSubUsers {
  master: { userId: string; email: string; name: string };
  users: ManagedSubUser[];
  /** IOsense logins set up in this application that IOsense does not list under this master account: they cannot sign in through it. */
  notInAccount: SubUser[];
  warning?: string;
}

const matches = (record: SubUser, person: IOsenseSubUser) => (!!person.userId && record.iosenseUserId === person.userId) || (!!person.email && record.email === person.email);

export async function managedSubUsers(token: string, organisation: string, master: ManagedSubUsers["master"]): Promise<ManagedSubUsers> {
  const list = await listAccountSubUsers(token);
  const records = readSubUsers(organisation).filter((u) => u.kind === "iosense");
  const users = list.users.map((person) => ({ ...person, configured: records.find((r) => matches(r, person)) ?? null }));
  const notInAccount = records.filter((r) => !list.users.some((person) => matches(r, person)) && (!r.masterUserId || r.masterUserId === master.userId));
  return { master, users, notInAccount, ...(list.warning ? { warning: list.warning } : {}) };
}

/** The person with this IOsense user id, when the master account lists them; null otherwise. */
export async function findAccountSubUser(token: string, userId: unknown): Promise<IOsenseSubUser | null> {
  if (typeof userId !== "string" || !/^[a-zA-Z0-9]{6,64}$/.test(userId)) return null;
  const list = await listAccountSubUsers(token);
  return list.users.find((u) => u.userId === userId) ?? null;
}
