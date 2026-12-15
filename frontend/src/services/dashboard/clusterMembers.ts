import "server-only";
import { getLastDataPoints } from "@/services/iosense";
import { searchClusters, listClusters, type ClusterEntry } from "@/services/iosense/clusters";
import { ALL_PARAMETERS, unitKey, type ClusterView, type ElementInput } from "./elementConfig";

/**
 * The clusters of the signed-in account with their members (devices and sensors), for an element mapped to a cluster.
 * A cluster is only ever read here, from the account's own configuration in IOsense: none is made or changed, and a
 * change of its members in IOsense is followed. An answer is used for 10 minutes; then the next read still gets it at
 * once and a new one is asked for beside it.
 */
const KEEP_MS = 10 * 60_000;
const MAX_KEPT = 500;
interface Kept {
  at: number;
  /** null: the account has no such cluster. */
  cluster: ClusterEntry | null;
}
const kept = new Map<string, Kept>();
const asking = new Map<string, Promise<ClusterEntry | null>>();
const keyOf = (token: string, id: string) => `${token} ${id}`;

function keep(token: string, id: string, cluster: ClusterEntry | null) {
  const key = keyOf(token, id);
  kept.delete(key);
  kept.set(key, { at: Date.now(), cluster });
  if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
}

/** Clusters that were just read with the account's whole list. */
export function rememberClusters(token: string, clusters: ClusterEntry[]) {
  for (const c of clusters) keep(token, c.id, c);
}

function ask(token: string, id: string, name?: string): Promise<ClusterEntry | null> {
  const key = keyOf(token, id);
  const running = asking.get(key);
  if (running) return running;
  const work = (async () => {
    // By its name first (a small answer). Not found under it: it was renamed or deleted, and the whole list says which.
    const words = name?.trim();
    const named = words ? (await searchClusters(token, words)).find((c) => c.id === id) : undefined;
    if (named) {
      keep(token, id, named);
      return named;
    }
    const all = await listClusters(token);
    rememberClusters(token, all);
    const found = all.find((c) => c.id === id) ?? null;
    if (!found) keep(token, id, null);
    return found;
  })().finally(() => asking.delete(key));
  asking.set(key, work);
  return work;
}

/** A cluster of the account by its id, or null when the account has none with it. `name`: what it was called when it was saved. `fresh`: asked for now. */
export async function accountCluster(token: string, id: string, name?: string, fresh = false): Promise<ClusterEntry | null> {
  const hit = kept.get(keyOf(token, id));
  if (!hit || fresh) return ask(token, id, hit?.cluster?.name ?? name);
  if (Date.now() - hit.at > KEEP_MS) {
    ask(token, id, hit.cluster?.name ?? name).catch((e) => console.error("[clusters] could not read a cluster again:", (e as Error)?.message));
  }
  return hit.cluster;
}

export type ClusterInputs = { inputs: ElementInput[] } | { problem: string };

/** The devices and sensors of a cluster that carry a parameter (or all of them), or why there are none, in plain words. */
export async function clusterInputs(token: string, source: { clusterID: string; name?: string }, parameter: string): Promise<ClusterInputs> {
  const cluster = await accountCluster(token, source.clusterID, source.name);
  if (!cluster) return { problem: "The saved cluster is no longer in this account. Select another cluster in EDIT." };
  const inputs = parameter === ALL_PARAMETERS ? cluster.members : cluster.members.filter((m) => m.sensor === parameter);
  if (!inputs.length) return { problem: "The saved parameter is no longer in this cluster. Select another parameter in EDIT." };
  return { inputs };
}

/**
 * What EDIT offers for a cluster: its parameters (the sensors of its members, once each), with their real names, how
 * many of its devices have them and their unit. `nameOf` gives the name of a device's sensor.
 */
export async function clusterView(token: string, id: string, name: string | undefined, nameOf: (devID: string, sensor: string) => string | undefined): Promise<ClusterView | null> {
  const cluster = await accountCluster(token, id, name, true);
  if (!cluster) return null;
  const latest = cluster.members.length ? await getLastDataPoints(token, cluster.members) : [];
  const unitOf = new Map(latest.map((p) => [`${p.devID}/${p.sensor}`, p.unit]));
  const parameters = [...new Set(cluster.members.map((m) => m.sensor))].map((sensor) => {
    const members = cluster.members.filter((m) => m.sensor === sensor);
    // The devices of a cluster can name one sensor differently: the name most of them give it.
    const names = new Map<string, number>();
    for (const m of members) {
      const called = nameOf(m.devID, sensor)?.trim();
      if (called && /[\p{L}\p{N}]/u.test(called)) names.set(called, (names.get(called) ?? 0) + 1);
    }
    const called = [...names].sort((a, b) => b[1] - a[1])[0]?.[0] ?? sensor;
    const units = [...new Map(members.flatMap((m) => { const u = unitOf.get(`${m.devID}/${sensor}`); return unitKey(u) ? [[unitKey(u), (u as string).trim()] as const] : []; })).values()];
    return { sensor, name: called, unit: units[0] ?? "", members: members.length };
  });
  const units = [...new Set(parameters.map((p) => unitKey(p.unit)).filter(Boolean))];
  // Readings of different units are never combined, so "all" is offered only for parameters of one kind.
  return { id: cluster.id, name: cluster.name, parameters, all: parameters.length > 1 && units.length <= 1 };
}
