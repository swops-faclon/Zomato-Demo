import "server-only";
import { iosenseRequest } from "./client";

// functionId: loadEntitiesGen
// PUT /api/account/load-entities-gen/{page}/{limit}

export interface ClusterEntry {
  id: string;
  name: string;
}

interface Raw {
  _id?: unknown;
  name?: unknown;
}

const PAGE = 200;
const MAX_PAGES = 10;

/** Every cluster the signed-in user can read, in that user's own organisation. */
export async function listClusters(token: string): Promise<ClusterEntry[]> {
  const found: ClusterEntry[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await iosenseRequest<{ data?: Raw[] | { data?: Raw[] }; totalCount?: number }>(
      `/api/account/load-entities-gen/${page}/${PAGE}`,
      { method: "PUT", token, body: {}, timeoutMs: 30000 },
    );
    const rows = Array.isArray(res.data) ? res.data : (res.data?.data ?? []);
    for (const row of rows) {
      if (typeof row?._id === "string" && typeof row?.name === "string") found.push({ id: row._id, name: row.name });
    }
    if (rows.length < PAGE) break;
  }
  return found;
}
