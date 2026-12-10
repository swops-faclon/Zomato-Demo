import "server-only";
import { createHash } from "node:crypto";
import { listClusters } from "./clusters";
import { findUserDevices } from "./devices";
import { getMasterAccounts, getSubUsers, type AccountRef } from "./subUsers";
import { getUserDetails } from "./user";

/**
 * The IOsense account a token belongs to, as IOsense gives it: who the user is, whether the user is
 * a master account or a sub-user, every device id the account has, how many clusters and (master
 * account) how many sub-users. Read with the token itself, so it is always that account's own.
 *
 * Calls: getUserDetails, getMasterUserList, findUserDevices (every page), loadEntitiesGen, getSubUsers.
 */
export type AccountRole = "master" | "sub" | "unknown";

export interface AccountIdentity {
  userId: string;
  name: string;
  email: string;
  organisation: string;
  /** master: no master account above it. sub: a sub-user of `masters`. unknown: IOsense did not say. */
  role: AccountRole;
  masters: AccountRef[];
}

export interface AccountDetails extends AccountIdentity {
  /** Every device id of the account (devID). */
  deviceIds: string[];
  devicesTotal: number;
  clusters: number | null;
  /** The account's own sub-users in IOsense (master account only). */
  subUsers: number | null;
  /** What IOsense did not give; the rest is shown. */
  warnings: string[];
}

const DEVICE_PAGE = 100;
const MAX_DEVICE_PAGES = 50;
const KEEP_MS = 5 * 60 * 1000;

const key = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 32);
const kept = new Map<string, { at: number; value: Promise<unknown> }>();

/** One answer per token and kind for a few minutes; a failed answer is not kept. */
function once<T>(kind: string, token: string, load: () => Promise<T>): Promise<T> {
  const id = `${kind}:${key(token)}`;
  const hit = kept.get(id);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.value as Promise<T>;
  const value = load();
  kept.set(id, { at: Date.now(), value });
  value.catch(() => kept.delete(id));
  if (kept.size > 200) for (const [k, v] of kept) if (Date.now() - v.at >= KEEP_MS) kept.delete(k);
  return value;
}

/** Who the token belongs to, and whether that is a master account. Throws when IOsense names nobody. */
export function accountIdentity(token: string): Promise<AccountIdentity> {
  return once("identity", token, async () => {
    const [profile, masters] = await Promise.allSettled([getUserDetails(token), getMasterAccounts(token)]);
    if (profile.status === "rejected") throw profile.reason;
    const list = masters.status === "fulfilled" ? masters.value : [];
    return {
      userId: profile.value.userId,
      name: profile.value.name,
      email: profile.value.email.toLowerCase(),
      organisation: profile.value.organisation,
      // A failed check never makes a master account.
      role: masters.status === "rejected" ? "unknown" : list.length === 0 ? "master" : "sub",
      masters: list,
    };
  });
}

/** Every device id of the account, all pages. */
export function accountDeviceIds(token: string): Promise<{ ids: string[]; total: number }> {
  return once("devices", token, async () => {
    const ids = new Set<string>();
    let total = 0;
    for (let page = 1; page <= MAX_DEVICE_PAGES; page++) {
      const answer = await findUserDevices(token, page, DEVICE_PAGE);
      total = answer.totalCount;
      for (const device of answer.devices) ids.add(device.devID);
      if (answer.devices.length < DEVICE_PAGE || ids.size >= total) break;
    }
    return { ids: [...ids].sort(), total: Math.max(total, ids.size) };
  });
}

export async function accountDetails(token: string): Promise<AccountDetails> {
  const identity = await accountIdentity(token);
  const [devices, clusters, subUsers] = await Promise.allSettled([
    accountDeviceIds(token),
    once("clusters", token, () => listClusters(token)),
    identity.role === "master" ? once("subusers", token, () => getSubUsers(token)) : Promise.resolve(null),
  ]);
  const warnings: string[] = [];
  if (devices.status === "rejected") warnings.push("the devices");
  if (clusters.status === "rejected") warnings.push("the clusters");
  if (subUsers.status === "rejected") warnings.push("the sub-users");
  return {
    ...identity,
    deviceIds: devices.status === "fulfilled" ? devices.value.ids : [],
    devicesTotal: devices.status === "fulfilled" ? devices.value.total : 0,
    clusters: clusters.status === "fulfilled" ? clusters.value.length : null,
    subUsers: subUsers.status === "fulfilled" && subUsers.value ? subUsers.value.length : null,
    warnings,
  };
}
