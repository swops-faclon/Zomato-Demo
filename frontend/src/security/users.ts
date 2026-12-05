import { scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * The account registry of the application: config/users.json on the server (not in the
 * repository; made and changed with scripts/set-user.mjs). An Admin has a User ID, a display name
 * and a password; an Employer has an employee name, a badge number and a password. Passwords are
 * kept as salted scrypt hashes only. Visitors are not here: they have no password and are kept in
 * the visitor registry (security/visitors.ts). No password is stored or sent
 * anywhere as text, and nothing of this file reaches the browser except, for the default account
 * of a role, its User ID and display name (shown at reception before the password is asked for).
 */
export type Role = "admin" | "employer" | "visitor";
export const ROLES: Role[] = ["admin", "employer", "visitor"];

export interface PublicUser {
  /** Admin: the User ID. Employer: "badge:<number>". Visitor: "visitor:<Visitor ID>". */
  userId: string;
  role: Role;
  displayName: string;
  /** Employer: the badge number. */
  badge?: string;
  /** Visitor: the Admin they have come to meet. */
  host?: string;
}
interface StoredUser extends PublicUser {
  password: { algorithm: "scrypt"; salt: string; hash: string };
}

/** The tests point this at a registry of their own. */
const file = () => process.env.USERS_FILE || path.join(process.cwd(), "config", "users.json");

function readUsers(): StoredUser[] {
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return [];
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { users?: StoredUser[] };
    return (parsed.users ?? []).filter((u) => u && typeof u.userId === "string" && ROLES.includes(u.role) && u.password?.algorithm === "scrypt");
  } catch (e) {
    console.error("[access] could not read the account registry:", (e as Error)?.message);
    return [];
  }
}

const open = ({ userId, role, displayName, badge }: StoredUser): PublicUser => ({ userId, role, displayName, ...(badge ? { badge } : {}) });

/** Display names of every configured Admin: the people a visitor can come to meet. */
export function adminNames(): string[] {
  return [...new Set(readUsers().filter((u) => u.role === "admin").map((u) => u.displayName))];
}

/** The default account of each role (the first one in the registry), or null when the role has none. */
export function defaultAccounts(): Record<Role, PublicUser | null> {
  const users = readUsers();
  const first = (role: Role) => {
    const user = users.find((u) => u.role === role);
    return user ? open(user) : null;
  };
  return { admin: first("admin"), employer: first("employer"), visitor: first("visitor") };
}

// Compared against when the User ID is unknown, so an unknown ID takes as long as a wrong password.
const DUMMY_SALT = Buffer.alloc(16, 7);
const DUMMY_HASH = scryptSync("not-a-password", DUMMY_SALT, 64);

/** What a user gives besides the password: an Admin the User ID, an Employer the employee name and the badge number. */
export type Identity = { role: "admin"; userId: string } | { role: "employer"; employeeName: string; badge: string };

/** The user, when the identity exists for that role and the password is right; otherwise null. */
export function verifyUser(identity: Identity, password: string): PublicUser | null {
  const users = readUsers();
  const user =
    identity.role === "admin"
      ? users.find((u) => u.role === "admin" && u.userId === identity.userId)
      : users.find((u) => u.role === "employer" && !!u.badge && u.badge === identity.badge && u.displayName.toLowerCase() === identity.employeeName.toLowerCase());
  try {
    const salt = user ? Buffer.from(user.password.salt, "hex") : DUMMY_SALT;
    const expected = user ? Buffer.from(user.password.hash, "hex") : DUMMY_HASH;
    const given = scryptSync(password, salt, expected.length || 64);
    const same = expected.length === given.length && timingSafeEqual(expected, given);
    return user && same ? open(user) : null;
  } catch {
    return null;
  }
}
