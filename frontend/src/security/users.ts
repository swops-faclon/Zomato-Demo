import { scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * The account registry of the application: config/users.json on the server (not in the
 * repository; made and changed with scripts/set-user.mjs). Each user has a User ID, a role, a
 * display name and the salted scrypt hash of the password. No password is stored or sent
 * anywhere as text, and nothing of this file reaches the browser except, for the default account
 * of a role, its User ID and display name (shown at reception before the password is asked for).
 */
export type Role = "admin" | "employer" | "visitor";
export const ROLES: Role[] = ["admin", "employer", "visitor"];

export interface PublicUser {
  userId: string;
  role: Role;
  displayName: string;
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

const open = ({ userId, role, displayName }: StoredUser): PublicUser => ({ userId, role, displayName });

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

/** The user, when the User ID exists for that role and the password is right; otherwise null. */
export function verifyUser(role: string, userId: string, password: string): PublicUser | null {
  const user = readUsers().find((u) => u.userId === userId && u.role === role);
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
