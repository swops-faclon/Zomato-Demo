import "server-only";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { findUserDevices, type Device } from "@/services/iosense";
import { listClusters } from "@/services/iosense/clusters";
import { rememberClusters } from "./clusterMembers";
import { floor4Widgets, type Floor4Mapping, type Floor4Source } from "./floor4";
import { readFloor4Layout } from "./floor4Layout";

/**
 * The saved mapping of the 4th floor: which device and sensor, or which cluster, each element of
 * its layout shows. Kept in a file on the server (data/, out of git), apart for every organisation:
 * an organisation reads and writes only its own, and a user whose organisation is not known has none.
 */
const file = () => process.env.FLOOR4_MAPPING_FILE || path.join(process.cwd(), "data", "floor4-mapping.json");

type Saved = { organisations?: Record<string, Floor4Mapping> };

function readAll(): Record<string, Floor4Mapping> {
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return {};
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as Saved | null;
    return parsed?.organisations && typeof parsed.organisations === "object" ? parsed.organisations : {};
  } catch (e) {
    console.error("[floor4] could not read the saved mapping:", (e as Error)?.message);
    return {};
  }
}

const ID = /^[\w .:()\/-]{1,120}$/;

/** A source as it may be saved: the right fields, as plain short text. Anything else is no source. */
function clean(raw: unknown): Floor4Source | null {
  if (typeof raw !== "object" || raw === null) return null;
  const s = raw as Record<string, unknown>;
  if (s.mode === "sensor" && typeof s.devID === "string" && typeof s.sensor === "string" && ID.test(s.devID) && ID.test(s.sensor)) return { mode: "sensor", devID: s.devID, sensor: s.sensor };
  if (s.mode === "cluster" && typeof s.clusterID === "string" && ID.test(s.clusterID)) return { mode: "cluster", clusterID: s.clusterID, ...(typeof s.name === "string" && s.name ? { name: s.name.slice(0, 200) } : {}) };
  return null;
}

/** The mapping of an organisation, for the elements that are on the layout now. An element taken off the layout has no row. */
export function readFloor4Mapping(organisation: string | undefined): Floor4Mapping {
  if (!organisation) return {};
  const saved = readAll()[organisation] ?? {};
  const mapping: Floor4Mapping = {};
  for (const widget of floor4Widgets(readFloor4Layout(organisation))) {
    const source = clean(saved[widget.id]);
    if (source) mapping[widget.id] = source;
  }
  return mapping;
}

export class MappingError extends Error {}

/** What the signed-in user can map to: the devices (with their sensors) and the clusters of that user's own organisation. */
export interface Floor4Options {
  devices: Pick<Device, "devID" | "devName" | "sensors">[];
  clusters: { id: string; name: string }[];
}

const PAGE = 200;
const MAX_PAGES = 25;
const KEEP_MS = 60_000;
const kept = new Map<string, { at: number; options: Promise<Floor4Options> }>();

async function load(token: string): Promise<Floor4Options> {
  const devices: Floor4Options["devices"] = [];
  const seen = new Set<string>();
  const readDevices = async () => {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const { devices: list, totalCount } = await findUserDevices(token, page, PAGE);
      for (const d of list) {
        if (seen.has(d.devID)) continue;
        seen.add(d.devID);
        devices.push({ devID: d.devID, devName: d.devName, sensors: d.sensors });
      }
      if (list.length === 0 || devices.length >= totalCount) break;
    }
  };
  const [, clusters] = await Promise.all([readDevices(), listClusters(token)]);
  devices.sort((a, b) => a.devName.localeCompare(b.devName));
  clusters.sort((a, b) => a.name.localeCompare(b.name));
  // Their members are kept on the server, for the elements mapped to a cluster.
  rememberClusters(token, clusters);
  return { devices, clusters: clusters.map(({ id, name }) => ({ id, name })) };
}

/** The lists are kept for a minute per token: they are asked for when the table opens and again when it is saved. */
export function floor4Options(token: string): Promise<Floor4Options> {
  const now = Date.now();
  const hit = kept.get(token);
  if (hit && now - hit.at < KEEP_MS) return hit.options;
  const options = load(token).catch((e) => {
    if (kept.get(token)?.options === options) kept.delete(token);
    throw e;
  });
  kept.set(token, { at: now, options });
  if (kept.size > 50) kept.delete(kept.keys().next().value as string);
  return options;
}

/**
 * Saves the mapping an organisation's user sent. Only elements of the layout are kept, and only
 * devices, sensors and clusters that are in that user's own IOsense lists: nothing of another
 * organisation can be mapped. An element sent with no source is unmapped. A cluster that was saved and is no longer in
 * the account stays as it was saved (EDIT warns about it), so the other elements can still be saved; it cannot be picked
 * for another element.
 */
export async function saveFloor4Mapping(session: { token: string; organisation?: string }, sent: unknown): Promise<Floor4Mapping> {
  if (!session.organisation) throw new MappingError("Your organisation is not known, so the mapping cannot be saved. Sign in again with a new SSO token.");
  if (typeof sent !== "object" || sent === null || Array.isArray(sent)) throw new MappingError("Send the mapping as an object of element id to source.");
  const options = await floor4Options(session.token);
  const sensorsOf = new Map(options.devices.map((d) => [d.devID, new Set(d.sensors.map((s) => s.sensorId))]));
  const clusters = new Map(options.clusters.map((c) => [c.id, c.name.trim()]));
  const before = readFloor4Mapping(session.organisation);
  const mapping: Floor4Mapping = {};
  for (const widget of floor4Widgets(readFloor4Layout(session.organisation))) {
    const raw = (sent as Record<string, unknown>)[widget.id];
    if (raw === undefined || raw === null) continue;
    const source = clean(raw);
    if (!source) throw new MappingError(`${widget.name}: the mapping sent cannot be used.`);
    if (source.mode === "sensor" && !sensorsOf.get(source.devID)?.has(source.sensor)) throw new MappingError(`${widget.name}: that device and sensor are not in your IOsense account.`);
    if (source.mode === "cluster") {
      const old = before[widget.id];
      const name = clusters.get(source.clusterID);
      if (name === undefined && !(old?.mode === "cluster" && old.clusterID === source.clusterID)) throw new MappingError(`${widget.name}: that cluster is not in your IOsense account.`);
      // The name is the account's own, never the one sent.
      const called = name ?? (old?.mode === "cluster" ? old.name : undefined);
      mapping[widget.id] = { mode: "cluster", clusterID: source.clusterID, ...(called ? { name: called } : {}) };
      continue;
    }
    mapping[widget.id] = source;
  }
  write(session.organisation, mapping);
  return mapping;
}

function write(organisation: string, mapping: Floor4Mapping) {
  const target = file();
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ organisations: { ...readAll(), [organisation]: mapping } }, null, 1), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
}

/** After the layout changed: the saved mapping of elements that are no longer on it is taken away. The others keep theirs. */
export function pruneFloor4Mapping(organisation: string): Floor4Mapping {
  const mapping = readFloor4Mapping(organisation);
  if (Object.keys(readAll()[organisation] ?? {}).length !== Object.keys(mapping).length) write(organisation, mapping);
  return mapping;
}

/** Takes away the mapping kept under a key (an added floor that is removed). */
export function forgetFloor4Mapping(key: string) {
  const all = readAll();
  if (!(key in all)) return;
  delete all[key];
  const target = file();
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ organisations: all }, null, 1), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
}
