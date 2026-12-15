import "server-only";
import { iosenseRequest } from "./client";

// functionId: loadEntitiesGen
// PUT /api/account/load-entities-gen/{page}/{limit}

/** One reading of a cluster: a sensor of a device, as the cluster's configuration in IOsense names it. */
export interface ClusterMember {
  devID: string;
  sensor: string;
}
export interface ClusterEntry {
  id: string;
  name: string;
  members: ClusterMember[];
}

interface Raw {
  _id?: unknown;
  name?: unknown;
  devConfigs?: unknown;
}

const PAGE = 200;
const MAX_PAGES = 10;

function membersOf(raw: unknown): ClusterMember[] {
  if (!Array.isArray(raw)) return [];
  const members: ClusterMember[] = [];
  for (const m of raw as { sensor?: unknown; device?: { devID?: unknown } | null }[]) {
    const devID = m?.device?.devID;
    if (typeof devID === "string" && typeof m.sensor === "string" && !members.some((x) => x.devID === devID && x.sensor === m.sensor)) members.push({ devID, sensor: m.sensor });
  }
  return members;
}

async function pageOf(token: string, page: number, body: object): Promise<{ rows: number; entries: ClusterEntry[] }> {
  const res = await iosenseRequest<{ data?: Raw[] | { data?: Raw[] }; totalCount?: number }>(
    `/api/account/load-entities-gen/${page}/${PAGE}`,
    { method: "PUT", token, body, timeoutMs: 30000 },
  );
  const rows = Array.isArray(res.data) ? res.data : (res.data?.data ?? []);
  return { rows: rows.length, entries: rows.flatMap((row) => (typeof row?._id === "string" && typeof row?.name === "string" ? [{ id: row._id, name: row.name, members: membersOf(row.devConfigs) }] : [])) };
}

/** Every cluster the signed-in user can read, in that user's own organisation, with the device and sensor of each member. */
export async function listClusters(token: string): Promise<ClusterEntry[]> {
  const found: ClusterEntry[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { rows, entries } = await pageOf(token, page, {});
    found.push(...entries);
    if (rows < PAGE) break;
  }
  return found;
}

/**
 * The clusters of the account whose name holds this one. The whole list is a very large answer (every device of every
 * cluster in full: 58 MB and 5 to 8 seconds for 82 clusters); this one is a small part of it.
 */
export async function searchClusters(token: string, name: string): Promise<ClusterEntry[]> {
  return (await pageOf(token, 1, { search: { all: [name] } })).entries;
}
