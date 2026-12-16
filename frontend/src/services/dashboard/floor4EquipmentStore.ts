import "server-only";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getLastDataPoints } from "@/services/iosense";
import { YOGA_ON_ABOVE, YOGA_REALTIME_MS } from "./config";
import { CSU_BTU_FIELDS, floor4Run, floor4Yoga, POPUP_FIELDS, POPUP_NAME, popupPairs, popupUnits, YOGA_NAME_MAX, YOGA_PURIFIER_MAX, type Floor4Equipment, type Floor4PopupConfig, type PopupField, type PopupKind, type PopupRead } from "./floor4Equipment";
import { readFloor4Layout } from "./floor4Layout";
import { floor4Options, MappingError, readFloor4Mapping } from "./floor4Mapping";
import { NO_DELETE, NO_DELETE_STATUS, type Saver } from "./keptElements";
import type { RunStatusItem, YogaLocation } from "./types";

/**
 * The saved pop-up settings of the 4th floor's equipment. Kept in a file on the server (data/, out
 * of git), apart for every organisation: an organisation reads and writes only its own, and a user
 * whose organisation is not known has none.
 */
const file = () => process.env.FLOOR4_EQUIPMENT_FILE || path.join(process.cwd(), "data", "floor4-equipment.json");

function readAll(): Record<string, Record<string, unknown>> {
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return {};
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { organisations?: Record<string, Record<string, unknown>> } | null;
    return parsed?.organisations && typeof parsed.organisations === "object" ? parsed.organisations : {};
  } catch (e) {
    console.error("[floor4] could not read the saved pop-up settings:", (e as Error)?.message);
    return {};
  }
}

const ID = /^[\w .:()\/-]{1,120}$/;
const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);

/** The sensors of known readings only, each as plain short text; null when one cannot be used. */
function cleanSensors(raw: unknown, fields: PopupField[]): Record<string, string> | null {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object") return null;
  const kept: Record<string, string> = {};
  for (const field of fields) {
    const sensor = (raw as Record<string, unknown>)[field.key];
    if (sensor === undefined || sensor === null || sensor === "") continue;
    if (!isId(sensor)) return null;
    kept[field.key] = sensor;
  }
  return kept;
}

/** The settings as they may be saved, for one of the kinds the unit can be. Anything else is no settings. */
function clean(raw: unknown, kinds: PopupKind[]): Floor4PopupConfig | null {
  if (typeof raw !== "object" || raw === null) return null;
  const sent = raw as Record<string, unknown>;
  const kind = (sent.kind ?? kinds[0]) as PopupKind;
  if (!kinds.includes(kind) || !isId(sent.devID)) return null;
  const sensors = cleanSensors(sent.sensors, POPUP_FIELDS[kind]);
  if (!sensors) return null;
  const config: Floor4PopupConfig = { kind, devID: sent.devID, sensors };
  if (kind === "csu" && sent.btu !== undefined && sent.btu !== null) {
    const btu = sent.btu as { devID?: unknown; sensors?: unknown };
    const btuSensors = typeof btu === "object" && isId(btu.devID) ? cleanSensors(btu.sensors, CSU_BTU_FIELDS) : null;
    if (!btuSensors) return null;
    if (Object.keys(btuSensors).length) config.btu = { devID: btu.devID as string, sensors: btuSensors };
  }
  if (kind === "vrv") config.faultRule = sent.faultRule === "nonZero" ? "nonZero" : "zeroOne";
  if (kind === "yoga") {
    if (!Array.isArray(sent.purifiers) || sent.purifiers.length > YOGA_PURIFIER_MAX) return null;
    const purifiers: { name: string; sensor: string }[] = [];
    for (const p of sent.purifiers as { name?: unknown; sensor?: unknown }[]) {
      const name = typeof p?.name === "string" ? p.name.replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, YOGA_NAME_MAX) : "";
      if (!name || !isId(p?.sensor)) return null;
      purifiers.push({ name, sensor: p.sensor });
    }
    if (new Set(purifiers.map((p) => p.sensor)).size !== purifiers.length) return null;
    config.purifiers = purifiers;
  }
  // Settings that read nothing are no settings.
  if (Object.keys(config.sensors).length + Object.keys(config.btu?.sensors ?? {}).length + (config.purifiers?.length ?? 0) === 0) return null;
  return config;
}

const unitsOf = (organisation: string | undefined) => popupUnits(readFloor4Layout(organisation));

/** The pop-up settings of an organisation, for the units on its layout now. A unit taken off the layout has none. */
export function readFloor4Equipment(organisation: string | undefined): Floor4Equipment {
  if (!organisation) return {};
  const saved = readAll()[organisation] ?? {};
  const equipment: Floor4Equipment = {};
  for (const unit of unitsOf(organisation)) {
    const config = clean(saved[unit.id], unit.kinds);
    if (config) equipment[unit.id] = config;
  }
  return equipment;
}

/**
 * Saves the pop-up settings of one unit (null: takes them away, which needs the Delete right). Only a unit of the layout, and only
 * devices and sensors that are in the user's own IOsense lists: nothing of another organisation can
 * be mapped. It writes this app's own settings; nothing is sent to a device.
 */
export async function saveFloor4Popup(session: Saver & { token: string }, unitId: unknown, sent: unknown): Promise<Floor4Equipment> {
  if (!session.organisation) throw new MappingError("Your organisation is not known, so the settings cannot be saved. Sign in again with a new SSO token.");
  const unit = unitsOf(session.organisation).find((u) => u.id === unitId);
  if (!unit) throw new MappingError("Unknown unit.");
  const equipment = readFloor4Equipment(session.organisation);
  if (sent === null || sent === undefined) {
    if (equipment[unit.id] && session.mayDelete === false) throw new MappingError(NO_DELETE, NO_DELETE_STATUS);
    delete equipment[unit.id];
  } else {
    const config = clean(sent, unit.kinds);
    if (!config) throw new MappingError(`${unit.label}: the settings sent cannot be used.`);
    const { devices } = await floor4Options(session.token);
    const sensorsOf = new Map(devices.map((d) => [d.devID, new Set(d.sensors.map((s) => s.sensorId))]));
    for (const pair of [{ devID: config.devID, sensor: "" }, ...(config.btu ? [{ devID: config.btu.devID, sensor: "" }] : []), ...popupPairs(config)]) {
      const has = sensorsOf.get(pair.devID);
      if (!has) throw new MappingError(`${unit.label}: device ${pair.devID} is not in your IOsense account.`);
      if (pair.sensor && !has.has(pair.sensor)) throw new MappingError(`${unit.label} (${POPUP_NAME[config.kind]}): sensor ${pair.sensor} is not on device ${pair.devID}.`);
    }
    equipment[unit.id] = config;
  }
  const target = file();
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ organisations: { ...readAll(), [session.organisation]: equipment } }, null, 1), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
  return equipment;
}

/** The latest readings of every unit that has pop-up settings, in the shapes of the 5th floor's pop-ups. */
export interface Floor4Readings {
  /** AHUs and the CSU, by unit id. The run status is the unit's own row of the EDIT table. */
  runs: Record<string, RunStatusItem>;
  /** VRV units: the on/off reading. Room temperature and error are the unit's own rows of the EDIT table. */
  vrv: Record<string, { power: number | null; devID: string; faultRule: "nonZero" | "zeroOne" }>;
  /** Yoga locations: every purifier and the ON and OFF counts. */
  yoga: Record<string, YogaLocation>;
}

/** One request for all of them. */
export async function getFloor4Readings(session: { token: string; organisation?: string }, equipment: Floor4Equipment = readFloor4Equipment(session.organisation)): Promise<Floor4Readings> {
  const units = unitsOf(session.organisation).filter((u) => equipment[u.id]);
  const readings: Floor4Readings = { runs: {}, vrv: {}, yoga: {} };
  if (units.length === 0) return readings;
  const mapping = readFloor4Mapping(session.organisation);
  const runOf = (id: string) => {
    const source = mapping[id];
    return source?.mode === "sensor" ? { devID: source.devID, sensor: source.sensor } : null;
  };
  const pairs = new Map<string, { devID: string; sensor: string }>();
  for (const unit of units) {
    for (const pair of popupPairs(equipment[unit.id])) pairs.set(`${pair.devID}/${pair.sensor}`, pair);
    const run = runOf(unit.id);
    if (run) pairs.set(`${run.devID}/${run.sensor}`, run);
  }
  const latest = new Map((await getLastDataPoints(session.token, [...pairs.values()])).map((p) => [`${p.devID}/${p.sensor}`, p]));
  const read: PopupRead = (devID, sensor) => {
    const point = latest.get(`${devID}/${sensor}`);
    return { value: typeof point?.value === "number" && Number.isFinite(point.value) ? point.value : null, unit: point?.unit ?? "", time: point?.time && point.time !== "N/A" ? point.time : null };
  };
  const now = Date.now();
  for (const unit of units) {
    const config = equipment[unit.id];
    if (config.kind === "ahu" || config.kind === "csu") readings.runs[unit.id] = floor4Run(unit.label, config, runOf(unit.id), read);
    else if (config.kind === "vrv") readings.vrv[unit.id] = { power: config.sensors.power ? read(config.devID, config.sensors.power).value : null, devID: config.devID, faultRule: config.faultRule ?? "zeroOne" };
    else readings.yoga[unit.id] = floor4Yoga(unit.label, config, read, now, YOGA_ON_ABOVE, YOGA_REALTIME_MS);
  }
  return readings;
}

/** Takes away the pop-up settings kept under a key (an added floor that is removed). */
export function forgetFloor4Equipment(key: string) {
  const all = readAll();
  if (!(key in all)) return;
  delete all[key];
  const target = file();
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ organisations: all }, null, 1), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
}
