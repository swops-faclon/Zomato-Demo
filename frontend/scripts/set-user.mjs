#!/usr/bin/env node
// Adds a user to the account registry (config/users.json), or changes one with --update.
// The password is read from the USER_PASSWORD environment variable and only its salted
// scrypt hash is stored. A User ID that is already there is refused without --update.
//
//   USER_PASSWORD='...' node scripts/set-user.mjs <userId> <admin|employer|visitor> <displayName> [--update]
//   node scripts/set-user.mjs --list
import { randomBytes, scryptSync } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const file = process.env.USERS_FILE || path.join(process.cwd(), "config", "users.json");
const registry = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { users: [] };
const args = process.argv.slice(2);

if (args[0] === "--list") {
  for (const u of registry.users) console.log(`${u.userId}\t${u.role}\t${u.displayName}\tpassword: ********`);
  process.exit(0);
}

const update = args.includes("--update");
const [userId, role, displayName] = args.filter((a) => a !== "--update");
const password = process.env.USER_PASSWORD;
if (!userId || !["admin", "employer", "visitor"].includes(role) || !displayName || !password) {
  console.error("Usage: USER_PASSWORD='...' node scripts/set-user.mjs <userId> <admin|employer|visitor> <displayName> [--update]");
  process.exit(1);
}
const at = registry.users.findIndex((u) => u.userId.toLowerCase() === userId.toLowerCase());
if (at >= 0 && !update) {
  console.error(`User ID "${registry.users[at].userId}" is already in the registry. Nothing was changed (use --update to change it).`);
  process.exit(1);
}
const salt = randomBytes(16);
const entry = { userId, role, displayName, password: { algorithm: "scrypt", salt: salt.toString("hex"), hash: scryptSync(password, salt, 64).toString("hex") } };
if (at >= 0) registry.users[at] = entry;
else registry.users.push(entry);
writeFileSync(file, `${JSON.stringify(registry, null, 2)}\n`, { mode: 0o600 });
console.log(`${at >= 0 ? "Updated" : "Added"} ${userId} (${role}, ${displayName}). Password: ********`);
