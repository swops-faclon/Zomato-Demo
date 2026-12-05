#!/usr/bin/env node
// Adds a user to the account registry (config/users.json), or changes one with --update.
// The password is read from the USER_PASSWORD environment variable and only its salted
// scrypt hash is stored. A User ID that is already there is refused without --update.
//
//   Admin:    USER_PASSWORD='...' node scripts/set-user.mjs <userId> admin <displayName> [--update]
//   Employer: USER_PASSWORD='...' node scripts/set-user.mjs --badge <number> employer <employeeName> [--update]
// Visitors have no account here: they register at reception with their email address.
//   node scripts/set-user.mjs --list
import { randomBytes, scryptSync } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const file = process.env.USERS_FILE || path.join(process.cwd(), "config", "users.json");
const registry = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { users: [] };
const args = process.argv.slice(2);

if (args[0] === "--list") {
  for (const u of registry.users) console.log(`${u.role}\t${u.displayName}\t${u.badge ? `badge ${u.badge}` : `user ID ${u.userId}`}\tpassword: ********`);
  process.exit(0);
}

const update = args.includes("--update");
const badgeAt = args.indexOf("--badge");
const badge = badgeAt >= 0 ? args[badgeAt + 1] : undefined;
const rest = args.filter((a, i) => a !== "--update" && i !== badgeAt && (badgeAt < 0 || i !== badgeAt + 1));
const [userId, role, displayName] = badge ? [`badge:${badge}`, rest[0], rest[1]] : rest;
const password = process.env.USER_PASSWORD;
if (!userId || !["admin", "employer"].includes(role) || !displayName || !password || (role === "employer") !== !!badge) {
  console.error("Usage: USER_PASSWORD='...' node scripts/set-user.mjs <userId> admin <displayName> [--update]");
  console.error("       USER_PASSWORD='...' node scripts/set-user.mjs --badge <number> employer <employeeName> [--update]");
  process.exit(1);
}
// One account for each User ID, and one for each badge number.
const at = registry.users.findIndex((u) => u.userId.toLowerCase() === userId.toLowerCase() || (badge && u.badge === badge));
if (at >= 0 && !update) {
  console.error(`${badge ? `Badge number ${badge}` : `User ID "${registry.users[at].userId}"`} is already in the registry. Nothing was changed (use --update to change it).`);
  process.exit(1);
}
const salt = randomBytes(16);
const entry = { userId, role, displayName, ...(badge ? { badge } : {}), password: { algorithm: "scrypt", salt: salt.toString("hex"), hash: scryptSync(password, salt, 64).toString("hex") } };
if (at >= 0) registry.users[at] = entry;
else registry.users.push(entry);
writeFileSync(file, `${JSON.stringify(registry, null, 2)}\n`, { mode: 0o600 });
console.log(`${at >= 0 ? "Updated" : "Added"} ${role} ${displayName} (${badge ? `badge ${badge}` : `user ID ${userId}`}). Password: ********`);
