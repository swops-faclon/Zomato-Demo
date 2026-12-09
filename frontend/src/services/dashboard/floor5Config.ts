import * as base from "./config";
import type { RunStatusUnit, VrvUnitConfig, YogaLocationConfig, ZoneDetailConfig } from "./config";
import type { CalloutId } from "./types";

/**
 * The 5th floor's configuration as the services read it: the built-in one (config.ts) with an
 * organisation's saved changes put over it. With nothing saved it IS the built-in one, so the
 * floor reads exactly what it always read. The same shape can carry any later floor.
 */
export type ClusterKey = "total" | "dg" | "peak" | "temperature";

export interface Floor5Meter {
  label: string;
  devID: string;
  /** Grid (EB) energy, generator (DG) energy and active power. */
  eb: string;
  dg: string;
  power: string;
}

export interface Floor5Btu {
  label: string;
  devID: string | null;
  placeholderKwh?: number;
  sensor: string;
}

export interface Floor5Config {
  CLIMATE_DEVICES: Partial<Record<CalloutId, string>>;
  CLIMATE_SENSORS: Partial<Record<CalloutId, { temperature: string; humidity: string }>>;
  LEAK_DEVICES: Partial<Record<CalloutId, string>>;
  LEAK_SENSOR_OF: Partial<Record<CalloutId, string>>;
  HYDROGEN: { devID: string; sensor: string };
  ENERGY_METERS: Floor5Meter[];
  BTU_METERS: Floor5Btu[];
  VRV_UNITS: VrvUnitConfig[];
  YOGA_LOCATIONS: YogaLocationConfig[];
  CSU: Record<keyof typeof base.CSU, string>;
  CSU_MONITOR: { devID: string; trip: string; auto: string; manual: string; btu: { devID: string; flow: string; temp1: string; temp2: string } };
  RUN_STATUS_UNITS: RunStatusUnit[];
  UPS_UNITS: { id: string; label: string; devID: string }[];
  /** A cluster the organisation chose in place of the built-in one. Empty: the built-in clusters. */
  CLUSTER_IDS: Partial<Record<ClusterKey, string>>;
}

const keysOf = <T extends object>(o: T) => Object.keys(o) as (keyof T & string)[];

export const BUILT_IN: Floor5Config = {
  CLIMATE_DEVICES: base.CLIMATE_DEVICES,
  CLIMATE_SENSORS: Object.fromEntries(keysOf(base.CLIMATE_DEVICES).map((id) => [id, { temperature: "TEMP", humidity: "HMD" }])),
  LEAK_DEVICES: base.LEAK_DEVICES,
  LEAK_SENSOR_OF: Object.fromEntries(keysOf(base.LEAK_DEVICES).map((id) => [id, base.LEAK_SENSORS[0]])),
  HYDROGEN: base.HYDROGEN,
  ENERGY_METERS: base.ENERGY_METERS.map((m) => ({ ...m, eb: base.ENERGY_SENSOR, dg: base.DG_ENERGY_SENSOR, power: base.POWER_SENSOR })),
  BTU_METERS: base.BTU_METERS.map((m) => ({ ...m, sensor: base.BTU_ENERGY_SENSOR })),
  VRV_UNITS: base.VRV_UNITS,
  YOGA_LOCATIONS: base.YOGA_LOCATIONS,
  CSU: base.CSU,
  CSU_MONITOR: base.CSU_MONITOR,
  RUN_STATUS_UNITS: base.RUN_STATUS_UNITS,
  UPS_UNITS: base.UPS_UNITS,
  CLUSTER_IDS: {},
};

/** The built-in cluster of each headline figure. */
export const BUILT_IN_CLUSTERS: Record<ClusterKey, { id: string; name: string; label: string }> = {
  total: { ...base.TOTAL_CONSUMPTION_CLUSTER, label: "Total Consumption" },
  dg: { ...base.DG_CONSUMPTION_CLUSTER, label: "DG Consumption" },
  peak: { ...base.PEAK_DEMAND_CLUSTER, label: "Peak Demand" },
  temperature: { ...base.AVERAGE_TEMPERATURE_CLUSTER, label: "Average Temperature" },
};

/** A place in a configuration that holds one device or sensor id. */
type Ref = [holder: object, key: string];
const get = ([holder, key]: Ref): string => ((holder as Record<string, unknown>)[key] as string | null) ?? "";
const put = ([holder, key]: Ref, value: string) => {
  (holder as Record<string, unknown>)[key] = value;
};

interface BoundUnit {
  id: string;
  name: string;
  group: string;
  dev: Ref;
  fields: { key: string; label: string; ref: Ref }[];
}

const AHU_PARAMETERS: Record<string, string> = {
  co2: "CO2",
  chilledWater: "Chilled water valve",
  freshAirDamper: "Fresh air damper",
  returnSetpoint: "Return air set point",
  co2Setpoint: "CO2 set point",
  filter1: "Filter 1",
  filter2: "Filter 2",
  damper1: "Damper 1",
  damper2: "Damper 2",
};

/** Every unit of the floor that reads a device, in the order of the page, bound to the given configuration. */
function bind(c: Floor5Config): BoundUnit[] {
  const units: BoundUnit[] = [];
  for (const id of keysOf(c.CLIMATE_DEVICES)) {
    const sensors = c.CLIMATE_SENSORS[id]!;
    units.push({ id: `zone-${id}`, name: base.ZONE_DETAILS[id].title, group: "Zones", dev: [c.CLIMATE_DEVICES, id], fields: [
      { key: "temperature", label: "Temperature", ref: [sensors, "temperature"] },
      { key: "humidity", label: "Humidity", ref: [sensors, "humidity"] },
    ] });
  }
  units.push({ id: "hydrogen", name: "Battery Room Hydrogen", group: "Zones", dev: [c.HYDROGEN, "devID"], fields: [{ key: "value", label: "Hydrogen", ref: [c.HYDROGEN, "sensor"] }] });
  for (const id of keysOf(c.LEAK_DEVICES)) {
    units.push({ id: `leak-${id}`, name: base.ZONE_DETAILS[id].title, group: "Zones", dev: [c.LEAK_DEVICES, id], fields: [{ key: "status", label: "Status", ref: [c.LEAK_SENSOR_OF, id] }] });
  }
  c.ENERGY_METERS.forEach((m, i) => units.push({ id: `meter-${i + 1}`, name: m.label, group: "Energy meters", dev: [m, "devID"], fields: [
    { key: "eb", label: "EB energy (kWh)", ref: [m, "eb"] },
    { key: "dg", label: "DG energy (kWh)", ref: [m, "dg"] },
    { key: "power", label: "Active power (kW)", ref: [m, "power"] },
  ] }));
  c.BTU_METERS.forEach((m, i) => units.push({ id: `btu-${i + 1}`, name: m.label, group: "BTU meters", dev: [m, "devID"], fields: [{ key: "energy", label: "Cooling energy (kWh)", ref: [m, "sensor"] }] }));
  c.VRV_UNITS.forEach((u, i) => units.push({ id: `vrv-${i + 1}`, name: u.label, group: "VRV units", dev: [u, "devID"], fields: [
    { key: "power", label: "On / Off", ref: [u, "power"] },
    { key: "room", label: u.temperatureLabel, ref: [u, "room"] },
    { key: "setPoint", label: "Set point", ref: [u, "setPoint"] },
    { key: "error", label: "Error", ref: [u, "error"] },
  ] }));
  c.YOGA_LOCATIONS.forEach((l, i) => units.push({ id: `yoga-${i + 1}`, name: `Yoga ${l.label}`, group: "Yoga air purifiers", dev: [l, "devID"], fields: (l.purifiers ?? []).map((p, j) => ({ key: `purifier-${j + 1}`, label: p.name, ref: [p, "sensor"] as Ref })) }));
  units.push({ id: "csu-card", name: "AHU & CSU status card", group: "AHU and CSU", dev: [c.CSU, "devID"], fields: [
    { key: "on", label: "CSU on", ref: [c.CSU, "on"] },
    { key: "off", label: "CSU off", ref: [c.CSU, "off"] },
    { key: "trip", label: "CSU trip", ref: [c.CSU, "trip"] },
    { key: "st1Auto", label: "AHU(ST1) auto", ref: [c.CSU, "st1Auto"] },
    { key: "st1Manual", label: "AHU(ST1) manual", ref: [c.CSU, "st1Manual"] },
    { key: "st3Auto", label: "AHU(ST3) auto", ref: [c.CSU, "st3Auto"] },
    { key: "st3Manual", label: "AHU(ST3) manual", ref: [c.CSU, "st3Manual"] },
  ] });
  c.RUN_STATUS_UNITS.forEach((u, i) => units.push({ id: `run-${i + 1}`, name: u.label, group: "AHU and CSU", dev: [u, "devID"], fields: [
    { key: "run", label: "Run status", ref: [u, "sensor"] },
    ...(u.card ? [
      { key: "mode", label: "Control mode", ref: [u.card, "mode"] as Ref },
      { key: "returnAir", label: "Return air temperature", ref: [u.card, "returnAir"] as Ref },
      { key: "supplyAir", label: "Supply air temperature", ref: [u.card, "supplyAir"] as Ref },
    ] : []),
    ...Object.keys(u.parameters ?? {}).map((key) => ({ key, label: AHU_PARAMETERS[key] ?? key, ref: [u.parameters!, key] as Ref })),
  ] }));
  units.push({ id: "csu-monitor", name: "CSU pop-up", group: "AHU and CSU", dev: [c.CSU_MONITOR, "devID"], fields: [
    { key: "trip", label: "Trip", ref: [c.CSU_MONITOR, "trip"] },
    { key: "auto", label: "Auto", ref: [c.CSU_MONITOR, "auto"] },
    { key: "manual", label: "Manual", ref: [c.CSU_MONITOR, "manual"] },
  ] });
  units.push({ id: "csu-btu", name: "CSU pop-up BTU meter", group: "AHU and CSU", dev: [c.CSU_MONITOR.btu, "devID"], fields: [
    { key: "flow", label: "Flow", ref: [c.CSU_MONITOR.btu, "flow"] },
    { key: "temp1", label: "Temperature 1 (supply)", ref: [c.CSU_MONITOR.btu, "temp1"] },
    { key: "temp2", label: "Temperature 2 (return)", ref: [c.CSU_MONITOR.btu, "temp2"] },
  ] });
  c.UPS_UNITS.forEach((u) => units.push({ id: u.id, name: u.label, group: "UPS", dev: [u, "devID"], fields: [] }));
  return units;
}

/** What an organisation changed: per unit its device and sensors, and the clusters. Only what differs from the built-in configuration. */
export interface Floor5Changes {
  units: Record<string, { devID?: string; sensors?: Record<string, string> }>;
  clusters: Partial<Record<ClusterKey, string>>;
}
export const NO_CHANGES: Floor5Changes = { units: {}, clusters: {} };

/** A unit as the EDIT table of the 5th floor lists it. */
export interface Floor5Unit {
  id: string;
  name: string;
  group: string;
  devID: string;
  builtInDevID: string;
  fields: { key: string; label: string; sensor: string; builtIn: string }[];
}

const BUILT_IN_UNITS = bind(BUILT_IN);

const isEmpty = (changes: Floor5Changes) => Object.keys(changes.units).length + Object.keys(changes.clusters).length === 0;

/** The built-in configuration with the changes put over it. A change for a unit or reading that is not on the floor is left out. */
export function applyFloor5Changes(changes: Floor5Changes): Floor5Config {
  if (isEmpty(changes)) return BUILT_IN;
  const config = structuredClone(BUILT_IN);
  for (const unit of bind(config)) {
    const change = changes.units[unit.id];
    if (!change) continue;
    if (change.devID) put(unit.dev, change.devID);
    for (const field of unit.fields) {
      const sensor = change.sensors?.[field.key];
      if (sensor) put(field.ref, sensor);
    }
  }
  config.CLUSTER_IDS = { ...changes.clusters };
  return config;
}

/** The units of a configuration, each with what the built-in configuration has in the same place. */
export function floor5Units(config: Floor5Config): Floor5Unit[] {
  return bind(config).map((unit, i) => ({
    id: unit.id,
    name: unit.name,
    group: unit.group,
    devID: get(unit.dev),
    builtInDevID: get(BUILT_IN_UNITS[i].dev),
    fields: unit.fields.map((field, j) => ({ key: field.key, label: field.label, sensor: get(field.ref), builtIn: get(BUILT_IN_UNITS[i].fields[j].ref) })),
  }));
}

/** A zone's pop-up (title, readings) with the devices and sensors of the given configuration. */
export function zoneDetailOf(config: Floor5Config, zone: CalloutId): ZoneDetailConfig {
  const detail = base.ZONE_DETAILS[zone];
  if (config === BUILT_IN) return detail;
  const sensors = detail.sensors.map((s) => {
    if (detail.kind === "leak") return { ...s, devID: config.LEAK_DEVICES[zone] ?? s.devID, sensor: config.LEAK_SENSOR_OF[zone] ?? s.sensor };
    if (s.key === "hydrogen") return { ...s, devID: config.HYDROGEN.devID, sensor: config.HYDROGEN.sensor };
    const own = config.CLIMATE_SENSORS[zone]?.[s.key as "temperature" | "humidity"];
    return { ...s, devID: config.CLIMATE_DEVICES[zone] ?? s.devID, sensor: own ?? s.sensor };
  });
  return { ...detail, sensors };
}
