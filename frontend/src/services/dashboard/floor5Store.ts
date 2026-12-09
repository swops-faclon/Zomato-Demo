import "server-only";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { applyFloor5Changes, BUILT_IN, BUILT_IN_CLUSTERS, floor5Units, NO_CHANGES, type ClusterKey, type Floor5Changes, type Floor5Config, type Floor5Unit } from "./floor5Config";
import { floor4Options, MappingError } from "./floor4Mapping";

/**
 * The saved changes of the 5th floor's data mapping. Kept in a file on the server (data/, out of
 * git), apart for every organisation: an organisation reads and writes only its own, and a user
 * whose organisation is not known has none (the built-in configuration is read).
 */
const file = () => process.env.FLOOR5_MAPPING_FILE || path.join(process.cwd(), "data", "floor5-mapping.json");

const ID = /^[\w .:()\/-]{1,120}$/;
const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const CLUSTER_KEYS = Object.keys(BUILT_IN_CLUSTERS) as ClusterKey[];
const BUILT_IN_UNITS = floor5Units(BUILT_IN);

function readAll(): Record<string, unknown> {
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return {};
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { organisations?: Record<string, unknown> } | null;
    return parsed?.organisations && typeof parsed.organisations === "object" ? parsed.organisations : {};
  } catch (e) {
    console.error("[floor5] could not read the saved mapping changes:", (e as Error)?.message);
    return {};
  }
}

/** The changes as they may be kept: known units, readings and clusters only, each a plain short id that differs from the built-in one. */
function clean(raw: unknown): Floor5Changes {
  const changes: Floor5Changes = { units: {}, clusters: {} };
  if (typeof raw !== "object" || raw === null) return changes;
  const sent = raw as { units?: unknown; clusters?: unknown };
  const units = typeof sent.units === "object" && sent.units !== null ? (sent.units as Record<string, { devID?: unknown; sensors?: unknown } | null>) : {};
  for (const unit of BUILT_IN_UNITS) {
    const one = units[unit.id];
    if (typeof one !== "object" || one === null) continue;
    const change: { devID?: string; sensors?: Record<string, string> } = {};
    if (isId(one.devID) && one.devID !== unit.builtInDevID) change.devID = one.devID;
    const sensors = typeof one.sensors === "object" && one.sensors !== null ? (one.sensors as Record<string, unknown>) : {};
    for (const field of unit.fields) {
      const sensor = sensors[field.key];
      if (isId(sensor) && sensor !== field.builtIn) (change.sensors ??= {})[field.key] = sensor;
    }
    if (change.devID || change.sensors) changes.units[unit.id] = change;
  }
  const clusters = typeof sent.clusters === "object" && sent.clusters !== null ? (sent.clusters as Record<string, unknown>) : {};
  for (const key of CLUSTER_KEYS) {
    const id = clusters[key];
    if (isId(id) && id !== BUILT_IN_CLUSTERS[key].id) changes.clusters[key] = id;
  }
  return changes;
}

export function readFloor5Changes(organisation: string | undefined): Floor5Changes {
  if (!organisation) return NO_CHANGES;
  return clean(readAll()[organisation]);
}

/** The 5th floor's configuration for an organisation: the built-in one, with that organisation's saved changes. */
export function floor5ConfigFor(organisation: string | undefined): Floor5Config {
  return applyFloor5Changes(readFloor5Changes(organisation));
}

/** What the EDIT table of the 5th floor shows. */
export interface Floor5View {
  units: Floor5Unit[];
  clusters: { key: ClusterKey; label: string; id: string; builtIn: { id: string; name: string } }[];
  /** How many units and clusters differ from the built-in configuration. */
  changed: number;
}

export function floor5View(organisation: string | undefined): Floor5View {
  const changes = readFloor5Changes(organisation);
  return {
    units: floor5Units(applyFloor5Changes(changes)),
    clusters: CLUSTER_KEYS.map((key) => ({ key, label: BUILT_IN_CLUSTERS[key].label, id: changes.clusters[key] ?? BUILT_IN_CLUSTERS[key].id, builtIn: { id: BUILT_IN_CLUSTERS[key].id, name: BUILT_IN_CLUSTERS[key].name } })),
    changed: Object.keys(changes.units).length + Object.keys(changes.clusters).length,
  };
}

/**
 * Saves the mapping an organisation's user sent for the 5th floor: per unit its device and sensors,
 * and the clusters. What is equal to the built-in configuration is not kept, so sending the built-in
 * values puts a unit back. A changed device, sensor or cluster must be in that user's own IOsense
 * lists: nothing of another organisation can be mapped. It writes this app's own settings; nothing
 * is sent to a device.
 */
export async function saveFloor5Changes(session: { token: string; organisation?: string }, sent: unknown): Promise<Floor5View> {
  if (!session.organisation) throw new MappingError("Your organisation is not known, so the mapping cannot be saved. Sign in again with a new SSO token.");
  if (typeof sent !== "object" || sent === null || Array.isArray(sent)) throw new MappingError("Send the mapping as an object of units and clusters.");
  const raw = sent as { units?: Record<string, { devID?: unknown; sensors?: Record<string, unknown> } | null>; clusters?: Record<string, unknown> };
  // Anything sent that cannot be an id is refused, not dropped without a word.
  for (const unit of BUILT_IN_UNITS) {
    const one = raw.units?.[unit.id];
    if (!one) continue;
    if (one.devID !== undefined && one.devID !== "" && !isId(one.devID)) throw new MappingError(`${unit.name}: the device sent cannot be used.`);
    for (const field of unit.fields) {
      const sensor = one.sensors?.[field.key];
      if (sensor !== undefined && sensor !== "" && !isId(sensor)) throw new MappingError(`${unit.name}, ${field.label}: the sensor sent cannot be used.`);
    }
  }
  const changes = clean(sent);
  if (Object.keys(changes.units).length + Object.keys(changes.clusters).length > 0) {
    const options = await floor4Options(session.token);
    const sensorsOf = new Map(options.devices.map((d) => [d.devID, new Set(d.sensors.map((s) => s.sensorId))]));
    const effective = new Map(floor5Units(applyFloor5Changes(changes)).map((u) => [u.id, u]));
    for (const [id, change] of Object.entries(changes.units)) {
      const unit = effective.get(id)!;
      const has = sensorsOf.get(unit.devID);
      if (!has) throw new MappingError(`${unit.name}: device ${unit.devID || "(none)"} is not in your IOsense account.`);
      // A new device must carry every reading of the unit; on the same device only the changed readings are checked.
      for (const field of unit.fields) {
        if (!change.devID && !change.sensors?.[field.key]) continue;
        if (!has.has(field.sensor)) throw new MappingError(`${unit.name}, ${field.label}: sensor ${field.sensor} is not on device ${unit.devID}.`);
      }
    }
    const clusters = new Set(options.clusters.map((c) => c.id));
    for (const [key, id] of Object.entries(changes.clusters)) {
      if (!clusters.has(id)) throw new MappingError(`${BUILT_IN_CLUSTERS[key as ClusterKey].label}: that cluster is not in your IOsense account.`);
    }
  }
  const target = file();
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ organisations: { ...readAll(), [session.organisation]: changes } }, null, 1), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
  return floor5View(session.organisation);
}
