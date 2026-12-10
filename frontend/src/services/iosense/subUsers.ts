import "server-only";
import { iosenseRequest } from "./client";

// IOsense sub-user management, read only. Every call is made with the signed-in user's own token,
// so IOsense answers for that account only: a master account gets its own sub-users and nobody else's.
//
// functionId: getMasterUserList   GET /api/account/subuser/getMasterUserList            → data [{ _id, email }]
//   The master accounts the caller is a sub-user of. Empty: the caller is a master account.
// functionId: getSubUsers         GET /api/account/subuser/getSubUsers                  → data [{ _id, email }]
//   The caller's own sub-users (its subUsers list).
// functionId: fetchSubUserRoles   PUT /api/account/subuser/fetchRole/{page}/{limit}     body { search: {} }
//   → data { data: [{ _id, roleName, subUsers: [ids], assignedDevices, entityPermissions }], totalCount, totalSubUsersCount }
// functionId: fetchRoleSubUsers   PUT /api/account/subuser/child/{roleID}/{page}/{limit} body {}
//   → data { data: [{ _id, email, userDetail.personalDetails.name, status }], totalCount }

export interface AccountRef {
  userId: string;
  email: string;
}

export interface IOsenseSubUser {
  /** The IOsense user id of the sub-user. */
  userId: string;
  email: string;
  /** First and last name from IOsense; empty when IOsense has none. */
  name: string;
  /** As IOsense gives it (active, inactive, suspended); empty when no role names it. */
  status: string;
  /** The IOsense roles the person is in, by name and (in the same order of reading) by id. */
  roles: string[];
  roleIds: string[];
}

export interface IOsenseSubUserList {
  users: IOsenseSubUser[];
  /** Every role of the account (also one nobody is in), by id and name. */
  roles: { id: string; name: string }[];
  /** False when IOsense did not give the roles: the people are listed without them. */
  rolesRead: boolean;
  /** Set when a part of the list could not be read: the list is shown, but may lack names or roles. */
  warning?: string;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const rowsOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : isObj(v) && Array.isArray(v.data) ? v.data : []);

const ROLE_PAGE = 200;
const MEMBER_PAGE = 500;

function refs(raw: unknown): AccountRef[] {
  const found: AccountRef[] = [];
  for (const row of rowsOf(raw)) {
    if (!isObj(row)) continue;
    const userId = str(row._id);
    const email = str(row.email).toLowerCase();
    if (userId || email) found.push({ userId, email });
  }
  return found;
}

/** The master accounts this token's user belongs to. An empty list: the user is a master account itself. */
export async function getMasterAccounts(token: string): Promise<AccountRef[]> {
  const res = await iosenseRequest<{ data?: unknown }>("/api/account/subuser/getMasterUserList", { token });
  return refs(res.data);
}

/** The sub-users of this token's own account, by id and e-mail address. */
export async function getSubUsers(token: string): Promise<AccountRef[]> {
  const res = await iosenseRequest<{ data?: unknown }>("/api/account/subuser/getSubUsers", { token });
  return refs(res.data);
}

interface Role {
  id: string;
  name: string;
  members: string[];
}

async function fetchRoles(token: string): Promise<{ roles: Role[]; more: boolean }> {
  const res = await iosenseRequest<{ data?: { data?: unknown; totalCount?: unknown } }>(`/api/account/subuser/fetchRole/1/${ROLE_PAGE}`, { method: "PUT", token, body: { search: {} } });
  const rows = rowsOf(res.data);
  const roles = rows.filter(isObj).map((r) => ({
    id: str(r._id),
    name: str(r.roleName),
    members: (Array.isArray(r.subUsers) ? r.subUsers : []).map((m) => (isObj(m) ? str(m._id) : str(m))).filter(Boolean),
  }));
  const total = typeof res.data?.totalCount === "number" ? res.data.totalCount : roles.length;
  return { roles: roles.filter((r) => r.id), more: total > roles.length };
}

async function fetchMembers(token: string, roleId: string): Promise<Obj[]> {
  const res = await iosenseRequest<{ data?: unknown }>(`/api/account/subuser/child/${encodeURIComponent(roleId)}/1/${MEMBER_PAGE}`, { method: "PUT", token, body: {} });
  return rowsOf(res.data).filter(isObj);
}

const nameOf = (row: Obj): string => {
  const detail = isObj(row.userDetail) ? row.userDetail : null;
  const personal = detail && isObj(detail.personalDetails) ? detail.personalDetails : null;
  const name = personal && isObj(personal.name) ? personal.name : null;
  return [str(name?.first), str(name?.last)].filter(Boolean).join(" ");
};

/**
 * The sub-users of the signed-in master account, as IOsense keeps them: the account's own list
 * (getSubUsers) is the list; the roles add each person's name, status and roles. A role that cannot
 * be read leaves its people without a name, never out of the list.
 */
export async function listAccountSubUsers(token: string): Promise<IOsenseSubUserList> {
  const [own, roleList] = await Promise.allSettled([getSubUsers(token), fetchRoles(token)]);
  if (own.status === "rejected") throw own.reason;
  const problems: string[] = [];
  const byId = new Map<string, IOsenseSubUser>();
  const byEmail = new Map<string, IOsenseSubUser>();
  for (const ref of own.value) {
    const user: IOsenseSubUser = { userId: ref.userId, email: ref.email, name: "", status: "", roles: [], roleIds: [] };
    if (ref.userId) byId.set(ref.userId, user);
    if (ref.email) byEmail.set(ref.email, user);
  }
  if (roleList.status === "fulfilled") {
    if (roleList.value.more) problems.push(`only the first ${ROLE_PAGE} roles`);
    const members = await Promise.allSettled(roleList.value.roles.map((role) => fetchMembers(token, role.id)));
    roleList.value.roles.forEach((role, i) => {
      // Who is in the role, by id (from the role) and with name and status (from its members).
      const join = (user: IOsenseSubUser) => {
        if (role.name && !user.roles.includes(role.name)) user.roles.push(role.name);
        if (!user.roleIds.includes(role.id)) user.roleIds.push(role.id);
      };
      for (const id of role.members) {
        const user = byId.get(id);
        if (user) join(user);
      }
      const answer = members[i];
      if (answer.status === "rejected") {
        problems.push(`the names in role ${role.name || role.id}`);
        return;
      }
      for (const row of answer.value) {
        const user = byId.get(str(row._id)) ?? byEmail.get(str(row.email).toLowerCase());
        if (!user) continue;
        user.name ||= nameOf(row);
        user.status ||= str(row.status).toLowerCase();
        join(user);
      }
    });
  } else {
    problems.push("the roles");
  }
  const users = [...new Set([...byId.values(), ...byEmail.values()])].sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
  const roles = roleList.status === "fulfilled" ? roleList.value.roles.map(({ id, name }) => ({ id, name: name || id })) : [];
  return { users, roles, rolesRead: roleList.status === "fulfilled", ...(problems.length ? { warning: `IOsense did not give ${problems.join(", ")}.` } : {}) };
}
