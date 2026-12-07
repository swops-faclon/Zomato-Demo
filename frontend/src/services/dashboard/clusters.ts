import "server-only";
import { IOsenseError } from "@/services/iosense/client";
import { listClusters } from "@/services/iosense/clusters";
import { AVERAGE_TEMPERATURE_CLUSTER, DG_CONSUMPTION_CLUSTER, PEAK_DEMAND_CLUSTER, TOTAL_CONSUMPTION_CLUSTER } from "./config";

/**
 * The clusters of the dashboard, for the organisation of the signed-in user.
 *
 * A cluster belongs to the organisation that made it, so its id differs from one organisation to
 * the next. The dashboard therefore finds each cluster in the user's own list: by the configured
 * id when the user can read that one, or else by its name. Nothing is taken from another
 * organisation: a cluster the user's organisation does not have gives no id, and its card shows
 * "No data".
 */
const WANTED = {
  total: TOTAL_CONSUMPTION_CLUSTER,
  dg: DG_CONSUMPTION_CLUSTER,
  peak: PEAK_DEMAND_CLUSTER,
  temperature: AVERAGE_TEMPERATURE_CLUSTER,
} as const;

export type ClusterIds = Record<keyof typeof WANTED, string | null>;

/** Names are compared without regard to letter case or repeated spaces. */
const plain = (name: string) => name.toLowerCase().replace(/\s+/g, " ").trim();

const KEEP_MS = 10 * 60 * 1000;
const MAX_KEPT = 100;
/** One answer per signed-in token, kept for a short time: the list changes rarely, and it is asked for on every refresh. */
const kept = new Map<string, { at: number; ids: Promise<ClusterIds> }>();

/** The configured ids as they are: used only when the list itself cannot be read. Another organisation gets no data from them. */
const configured = () => Object.fromEntries(Object.entries(WANTED).map(([key, cluster]) => [key, cluster.id])) as ClusterIds;

async function find(token: string): Promise<ClusterIds> {
  let list;
  try {
    list = await listClusters(token);
  } catch (e) {
    // A refused token is the caller's to handle (sign in again). Any other failure must not empty the whole dashboard.
    if (e instanceof IOsenseError && e.isAuthError) throw e;
    console.error("[dashboard] could not read the list of clusters:", (e as Error)?.message);
    throw new ListUnavailable();
  }
  const byId = new Set(list.map((c) => c.id));
  const byName = new Map(list.map((c) => [plain(c.name), c.id]));
  const ids = Object.fromEntries(
    Object.entries(WANTED).map(([key, cluster]) => [key, byId.has(cluster.id) ? cluster.id : (byName.get(plain(cluster.name)) ?? null)]),
  ) as ClusterIds;
  const missing = Object.entries(ids).filter(([, id]) => id === null).map(([key]) => WANTED[key as keyof typeof WANTED].name);
  if (missing.length) console.warn(`[dashboard] this organisation has no cluster named: ${missing.join("; ")}`);
  return ids;
}

class ListUnavailable extends Error {}

export function clusterIdsFor(token: string): Promise<ClusterIds> {
  const now = Date.now();
  const hit = kept.get(token);
  if (hit && now - hit.at < KEEP_MS) return hit.ids;
  const ids: Promise<ClusterIds> = find(token).catch((e) => {
    // A failed look-up is not kept: the next refresh asks again.
    if (kept.get(token)?.ids === ids) kept.delete(token);
    if (e instanceof ListUnavailable) return configured();
    throw e;
  });
  kept.set(token, { at: now, ids });
  if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
  return ids;
}
