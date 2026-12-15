import "server-only";
import { getLastDataPoints } from "@/services/iosense";
import { searchClusters, listClusters, type ClusterEntry } from "@/services/iosense/clusters";
import { namesOf } from "./accountDevices";
import { isEnergyUnit, unitKey, type ClusterParameter, type ClusterView, type ElementInput } from "./elementConfig";
import { meterKinds } from "./operations";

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

/** The devices and sensors of a cluster, or why there are none, in plain words. `parameters`: only its sensors with these names. */
export async function clusterInputs(token: string, source: { clusterID: string; name?: string; parameters?: string[] }): Promise<ClusterInputs> {
  const cluster = await accountCluster(token, source.clusterID, source.name);
  if (!cluster) return { problem: "The saved cluster is no longer in this account. Select another cluster in EDIT." };
  if (!cluster.members.length) return { problem: "This cluster has no devices in IOsense." };
  if (!source.parameters) return { inputs: cluster.members };
  const called = await namesOf(token, cluster.members);
  const inputs = cluster.members.filter((_, i) => source.parameters!.includes(called[i].parameter));
  return inputs.length ? { inputs } : { problem: "The saved parameters are no longer in this cluster. Select a parameter in EDIT." };
}

/** What EDIT says about a cluster: its devices, its parameters, the units of their readings, and whether its energy meters count up. */
export async function clusterView(token: string, id: string, name: string | undefined): Promise<ClusterView | null> {
  const cluster = await accountCluster(token, id, name, true);
  if (!cluster) return null;
  const { members } = cluster;
  const [latest, called] = members.length ? await Promise.all([getLastDataPoints(token, members), namesOf(token, members)]) : [[], []];
  const unitOf = members.map((m) => latest.find((p) => p.devID === m.devID && p.sensor === m.sensor)?.unit);
  const unitsOf = (which: number[]) => [...new Map(which.flatMap((i) => (unitKey(unitOf[i]) ? [[unitKey(unitOf[i]), (unitOf[i] as string).trim()] as const] : []))).values()];
  const meters = members.flatMap((_, i) => (isEnergyUnit(unitOf[i]) ? [i] : []));
  const kinds = meters.length ? await meterKinds(token, meters.map((i) => members[i]), Date.now()) : [];
  const counting = new Set(meters.filter((_, k) => kinds[k] === "cumulative"));
  const all = members.map((_, i) => i);
  const units = unitsOf(all);
  const groups = new Map<string, number[]>();
  for (const i of all) groups.set(called[i].parameter, [...(groups.get(called[i].parameter) ?? []), i]);
  const devicesOf = (which: number[]) => new Set(which.map((i) => members[i].devID)).size;
  const parameters = [...groups].map(([parameter, which]): ClusterParameter => ({ name: parameter, devices: devicesOf(which), units: unitsOf(which), counts: which.some((i) => counting.has(i)) }));
  parameters.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { id: cluster.id, name: cluster.name, devices: devicesOf(all), units, counts: units.length === 1 && counting.size > 0, parameters };
}
