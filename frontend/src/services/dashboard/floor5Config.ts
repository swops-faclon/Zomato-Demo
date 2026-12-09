import * as base from "./config";
import type { RunStatusUnit, VrvUnitConfig, YogaLocationConfig, ZoneDetailConfig } from "./config";
import { BUILT_IN_ZONES, type Floor5Zone } from "./floor5Plan";
import type { CalloutId } from "./types";

/**
 * The 5th floor's configuration as the services read it: the built-in one (config.ts) with an
 * organisation's saved changes put over it. With nothing saved it IS the built-in one, so the
 * floor reads exactly what it always read. The same shape can carry any later floor.
 */
export type ClusterKey = "total" | "dg" | "peak" | "temperature";

/** The lists of the floor that EDIT LAYOUT can add to, rename, put in another order, or take from. */
export type Floor5Group = "energyRows" | "btuMeters" | "ahuCsu" | "vrv" | "yoga";
export const FLOOR5_GROUPS: { key: Floor5Group; title: string; one: string; many: string; prefix: string; max: number }[] = [
  { key: "energyRows", title: "Total Energy Consumption · Energy meters", one: "row", many: "rows", prefix: "meter-", max: 6 },
  { key: "btuMeters", title: "Total HVAC Consumption · BTU meters", one: "BTU meter", many: "BTU meters", prefix: "btu-", max: 6 },
  { key: "ahuCsu", title: "AHU / CSU Status", one: "unit", many: "units", prefix: "run-", max: 8 },
  { key: "vrv", title: "VRV System Status", one: "unit", many: "units", prefix: "vrv-", max: 8 },
  { key: "yoga", title: "YOGA (Air Purifier) Devices", one: "location", many: "locations", prefix: "yoga-", max: 4 },
];
export const FLOOR5_LABEL_MAX = 60;
export interface Floor5Item {
  id: string;
  label: string;
}
/** An organisation's own lists. A group that is left out is the built-in list. */
export type Floor5Layout = Partial<Record<Floor5Group, Floor5Item[]>>;

/**
 * A unit of the AHU / CSU card. `status` is its box on the card: the name shown, and where its state
 * comes from: the built-in AHU(ST1) and AHU(ST3) from the CSU device's auto / manual signals, the
 * CSU from its on / off / trip signals, and a unit that was added from its own control-mode sensor.
 */
export type Floor5Run = RunStatusUnit & { id: string; status: { label: string; kind: "st1" | "st3" | "csu" | "own" } };
export type Floor5Vrv = VrvUnitConfig & { id: string };
export type Floor5Yoga = YogaLocationConfig & { id: string };

export interface Floor5Meter {
  id: string;
  label: string;
  devID: string;
  /** Grid (EB) energy, generator (DG) energy and active power. */
  eb: string;
  dg: string;
  power: string;
}

export interface Floor5Btu {
  id: string;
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
  VRV_UNITS: Floor5Vrv[];
  YOGA_LOCATIONS: Floor5Yoga[];
  CSU: Record<keyof typeof base.CSU, string>;
  CSU_MONITOR: { devID: string; trip: string; auto: string; manual: string; btu: { devID: string; flow: string; temp1: string; temp2: string } };
  RUN_STATUS_UNITS: Floor5Run[];
  UPS_UNITS: { id: string; label: string; devID: string }[];
  /** A cluster the organisation chose in place of the built-in one. Empty: the built-in clusters. */
  CLUSTER_IDS: Partial<Record<ClusterKey, string>>;
  /** The name of every zone, room and leak detector, by its id: in the EDIT table and at the top of its pop-up. */
  ZONE_TITLES: Record<string, string>;
  /** The organisation's own zones of the plan and its own picture; absent while it has neither. */
  PLAN?: { zones: Floor5Zone[] | null; image: string | null };
}

const keysOf = <T extends object>(o: T) => Object.keys(o) as (keyof T & string)[];

export const BUILT_IN: Floor5Config = {
  CLIMATE_DEVICES: base.CLIMATE_DEVICES,
  CLIMATE_SENSORS: Object.fromEntries(keysOf(base.CLIMATE_DEVICES).map((id) => [id, { temperature: "TEMP", humidity: "HMD" }])),
  LEAK_DEVICES: base.LEAK_DEVICES,
  LEAK_SENSOR_OF: Object.fromEntries(keysOf(base.LEAK_DEVICES).map((id) => [id, base.LEAK_SENSORS[0]])),
  HYDROGEN: base.HYDROGEN,
  ENERGY_METERS: base.ENERGY_METERS.map((m, i) => ({ id: `meter-${i + 1}`, ...m, eb: base.ENERGY_SENSOR, dg: base.DG_ENERGY_SENSOR, power: base.POWER_SENSOR })),
  BTU_METERS: base.BTU_METERS.map((m, i) => ({ id: `btu-${i + 1}`, ...m, sensor: base.BTU_ENERGY_SENSOR })),
  VRV_UNITS: base.VRV_UNITS.map((u, i) => ({ id: `vrv-${i + 1}`, ...u })),
  YOGA_LOCATIONS: base.YOGA_LOCATIONS.map((l, i) => ({ id: `yoga-${i + 1}`, ...l })),
  CSU: base.CSU,
  CSU_MONITOR: base.CSU_MONITOR,
  // The boxes of the card, in the order of the units: AHU(ST1), AHU(ST3) and the cafeteria's CSU.
  RUN_STATUS_UNITS: base.RUN_STATUS_UNITS.map((u, i) => ({ id: `run-${i + 1}`, ...u, status: ([{ label: "AHU(ST1)", kind: "st1" }, { label: "AHU(ST3)", kind: "st3" }, { label: "Cafeteria Csu", kind: "csu" }] as const)[i] })),
  UPS_UNITS: base.UPS_UNITS,
  CLUSTER_IDS: {},
  ZONE_TITLES: Object.fromEntries(keysOf(base.ZONE_DETAILS).map((id) => [id, base.ZONE_DETAILS[id].title])),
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
    units.push({ id: `zone-${id}`, name: c.ZONE_TITLES[id] ?? id, group: "Zones", dev: [c.CLIMATE_DEVICES, id], fields: [
      { key: "temperature", label: "Temperature", ref: [sensors, "temperature"] },
      { key: "humidity", label: "Humidity", ref: [sensors, "humidity"] },
    ] });
  }
  if (c.CLIMATE_DEVICES.batteryRoom !== undefined) units.push({ id: "hydrogen", name: `${c.ZONE_TITLES.batteryRoom} Hydrogen`, group: "Zones", dev: [c.HYDROGEN, "devID"], fields: [{ key: "value", label: "Hydrogen", ref: [c.HYDROGEN, "sensor"] }] });
  for (const id of keysOf(c.LEAK_DEVICES)) {
    units.push({ id: `leak-${id}`, name: c.ZONE_TITLES[id] ?? id, group: "Zones", dev: [c.LEAK_DEVICES, id], fields: [{ key: "status", label: "Status", ref: [c.LEAK_SENSOR_OF, id] }] });
  }
  c.ENERGY_METERS.forEach((m) => units.push({ id: m.id, name: m.label, group: "Energy meters", dev: [m, "devID"], fields: [
    { key: "eb", label: "EB energy (kWh)", ref: [m, "eb"] },
    { key: "dg", label: "DG energy (kWh)", ref: [m, "dg"] },
    { key: "power", label: "Active power (kW)", ref: [m, "power"] },
  ] }));
  c.BTU_METERS.forEach((m) => units.push({ id: m.id, name: m.label, group: "BTU meters", dev: [m, "devID"], fields: [{ key: "energy", label: "Cooling energy (kWh)", ref: [m, "sensor"] }] }));
  c.VRV_UNITS.forEach((u) => units.push({ id: u.id, name: u.label, group: "VRV units", dev: [u, "devID"], fields: [
    { key: "power", label: "On / Off", ref: [u, "power"] },
    { key: "room", label: u.temperatureLabel, ref: [u, "room"] },
    { key: "setPoint", label: "Set point", ref: [u, "setPoint"] },
    { key: "error", label: "Error", ref: [u, "error"] },
  ] }));
  c.YOGA_LOCATIONS.forEach((l) => units.push({ id: l.id, name: `Yoga ${l.label}`, group: "Yoga air purifiers", dev: [l, "devID"], fields: (l.purifiers ?? []).map((p, j) => ({ key: `purifier-${j + 1}`, label: p.name, ref: [p, "sensor"] as Ref })) }));
  units.push({ id: "csu-card", name: "AHU & CSU status card", group: "AHU and CSU", dev: [c.CSU, "devID"], fields: [
    { key: "on", label: "CSU on", ref: [c.CSU, "on"] },
    { key: "off", label: "CSU off", ref: [c.CSU, "off"] },
    { key: "trip", label: "CSU trip", ref: [c.CSU, "trip"] },
    { key: "st1Auto", label: "AHU(ST1) auto", ref: [c.CSU, "st1Auto"] },
    { key: "st1Manual", label: "AHU(ST1) manual", ref: [c.CSU, "st1Manual"] },
    { key: "st3Auto", label: "AHU(ST3) auto", ref: [c.CSU, "st3Auto"] },
    { key: "st3Manual", label: "AHU(ST3) manual", ref: [c.CSU, "st3Manual"] },
  ] });
  c.RUN_STATUS_UNITS.forEach((u) => units.push({ id: u.id, name: u.status.label, group: "AHU and CSU", dev: [u, "devID"], fields: [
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

/** What an organisation changed: its own lists, per unit its device and sensors, and the clusters. Only what differs from the built-in configuration. */
export interface Floor5Changes {
  layout: Floor5Layout;
  /** The zones of the plan (EDIT FLOOR LAYOUT); absent: the built-in zones. */
  zones?: Floor5Zone[];
  /** The organisation's own picture of the plan; absent: the built-in picture. */
  image?: { file: string; type: string; at: number };
  units: Record<string, { devID?: string; sensors?: Record<string, string> }>;
  clusters: Partial<Record<ClusterKey, string>>;
}
export const NO_CHANGES: Floor5Changes = { layout: {}, units: {}, clusters: {} };

/** A unit as the EDIT table of the 5th floor lists it. `builtIn` is what the floor reads with no mapping change: nothing for a unit that was added. */
export interface Floor5Unit {
  id: string;
  name: string;
  group: string;
  devID: string;
  builtInDevID: string;
  fields: { key: string; label: string; sensor: string; builtIn: string }[];
}

/** The number of air purifiers a location that was added starts with. */
const NEW_YOGA_PURIFIERS = 6;

/** The lists of a configuration, as EDIT LAYOUT shows them. */
export function floor5Lists(c: Floor5Config): Record<Floor5Group, Floor5Item[]> {
  return {
    energyRows: c.ENERGY_METERS.map((m) => ({ id: m.id, label: m.label })),
    btuMeters: c.BTU_METERS.map((m) => ({ id: m.id, label: m.label })),
    ahuCsu: c.RUN_STATUS_UNITS.map((u) => ({ id: u.id, label: u.status.label })),
    vrv: c.VRV_UNITS.map((u) => ({ id: u.id, label: u.label })),
    yoga: c.YOGA_LOCATIONS.map((l) => ({ id: l.id, label: l.label })),
  };
}
export const BUILT_IN_LISTS = floor5Lists(BUILT_IN);

/**
 * One list made from an organisation's own: a built-in element keeps everything it reads and takes
 * the name given; an element that was added reads nothing until it is mapped in EDIT.
 */
function listed<T extends { id: string }>(items: Floor5Item[], builtIn: T[], rename: (old: T, label: string) => T, blank: (item: Floor5Item) => T): T[] {
  return items.map((item) => {
    const old = builtIn.find((b) => b.id === item.id);
    return old ? rename(structuredClone(old), item.label) : blank(item);
  });
}

/** The built-in configuration with an organisation's own lists. With no list of its own it is the built-in configuration itself. */
export function withFloor5Layout(layout: Floor5Layout, zones?: Floor5Zone[]): Floor5Config {
  if (!FLOOR5_GROUPS.some((g) => layout[g.key]) && !zones) return BUILT_IN;
  const config = structuredClone(BUILT_IN);
  if (zones) {
    // A built-in zone, room or detector that is still on the plan keeps what it reads, and its name unless it was renamed;
    // one that was removed is read no more; a zone that was added has a temperature and a humidity reading, not mapped yet.
    const on = new Map(zones.map((z) => [z.id, z]));
    const firstTitle = new Map(BUILT_IN_ZONES.map((z) => [z.id, z.title]));
    for (const id of keysOf(config.CLIMATE_DEVICES)) if (!on.has(id)) { delete config.CLIMATE_DEVICES[id]; delete config.CLIMATE_SENSORS[id]; }
    for (const id of keysOf(config.LEAK_DEVICES)) if (!on.has(id)) { delete config.LEAK_DEVICES[id]; delete config.LEAK_SENSOR_OF[id]; }
    for (const zone of zones) {
      if (!firstTitle.has(zone.id)) {
        (config.CLIMATE_DEVICES as Record<string, string>)[zone.id] = "";
        (config.CLIMATE_SENSORS as Record<string, { temperature: string; humidity: string }>)[zone.id] = { temperature: "", humidity: "" };
        config.ZONE_TITLES[zone.id] = zone.title;
      } else if (zone.title !== firstTitle.get(zone.id)) config.ZONE_TITLES[zone.id] = zone.title;
    }
  }
  if (layout.energyRows) config.ENERGY_METERS = listed(layout.energyRows, BUILT_IN.ENERGY_METERS, (m, label) => ({ ...m, label }), (i) => ({ ...i, devID: "", eb: "", dg: "", power: "" }));
  if (layout.btuMeters) config.BTU_METERS = listed(layout.btuMeters, BUILT_IN.BTU_METERS, (m, label) => ({ ...m, label }), (i) => ({ ...i, devID: null, sensor: "" }));
  if (layout.vrv) {
    // A renamed unit shows its new name at the top of its pop-up too.
    config.VRV_UNITS = listed(layout.vrv, BUILT_IN.VRV_UNITS, (u, label) => (label === u.label ? u : { ...u, label, title: label }), (i) => ({ ...i, title: i.label, devID: "", power: "", room: "", setPoint: "", error: "", faultRule: "zeroOne", temperatureLabel: "Room Temperature", automation: true }));
  }
  if (layout.yoga) {
    config.YOGA_LOCATIONS = listed(layout.yoga, BUILT_IN.YOGA_LOCATIONS, (l, label) => ({ ...l, label }), (i) => ({ ...i, devID: "", purifiers: Array.from({ length: NEW_YOGA_PURIFIERS }, (_, n) => ({ name: `${i.label} Air Purifier-${n + 1}`, sensor: "" })) }));
  }
  if (layout.ahuCsu) {
    config.RUN_STATUS_UNITS = listed(layout.ahuCsu, BUILT_IN.RUN_STATUS_UNITS, (u, label) => ({ ...u, status: { ...u.status, label } }), (i) => ({
      id: i.id,
      label: i.label,
      devID: "",
      sensor: "",
      card: { mode: "", returnAir: "", supplyAir: "" },
      parameters: Object.fromEntries(Object.keys(AHU_PARAMETERS).map((key) => [key, ""])) as unknown as NonNullable<RunStatusUnit["parameters"]>,
      status: { label: i.label, kind: "own" },
    }));
  }
  return config;
}

const noMapping = (changes: Floor5Changes) => Object.keys(changes.units).length + Object.keys(changes.clusters).length === 0;

/** The built-in configuration with the changes put over it. A change for a unit or reading that is not on the floor is left out. */
export function applyFloor5Changes(changes: Floor5Changes): Floor5Config {
  const laid = withFloor5Layout(changes.layout, changes.zones);
  if (noMapping(changes)) return laid;
  const config = structuredClone(laid);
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

/** The units of a configuration, each with what the floor has in the same place with no mapping change (`laid`: the same lists, unmapped). */
export function floor5Units(config: Floor5Config, laid: Floor5Config): Floor5Unit[] {
  const first = bind(laid);
  return bind(config).map((unit, i) => ({
    id: unit.id,
    name: unit.name,
    group: unit.group,
    devID: get(unit.dev),
    builtInDevID: get(first[i].dev),
    fields: unit.fields.map((field, j) => ({ key: field.key, label: field.label, sensor: get(field.ref), builtIn: get(first[i].fields[j].ref) })),
  }));
}

/** True for a zone, room or leak detector that is on the organisation's plan. */
export const isFloor5Zone = (config: Floor5Config, zone: string): boolean => (config.CLIMATE_DEVICES as Record<string, string>)[zone] !== undefined || (config.LEAK_DEVICES as Record<string, string>)[zone] !== undefined;

/** A zone's pop-up (title, readings) with the devices and sensors of the given configuration. A reading with no device or sensor is not mapped yet. */
export function zoneDetailOf(config: Floor5Config, zone: CalloutId): ZoneDetailConfig {
  const detail: ZoneDetailConfig | undefined = base.ZONE_DETAILS[zone];
  if (config === BUILT_IN) return detail;
  const title = config.ZONE_TITLES[zone] ?? zone;
  const devID = config.CLIMATE_DEVICES[zone] ?? "";
  const own = config.CLIMATE_SENSORS[zone];
  // A zone that was added: the two readings of an open-office zone.
  if (!detail) {
    return { title, slug: zone, kind: "climate", sensors: [
      { key: "humidity", label: "Humidity", devID, sensor: own?.humidity ?? "", unit: "%", trend: true },
      { key: "temperature", label: "Temperature", devID, sensor: own?.temperature ?? "", unit: "°C", trend: true },
    ] };
  }
  const sensors = detail.sensors.map((s) => {
    if (detail.kind === "leak") return { ...s, devID: config.LEAK_DEVICES[zone] ?? s.devID, sensor: config.LEAK_SENSOR_OF[zone] ?? s.sensor };
    if (s.key === "hydrogen") return { ...s, devID: config.HYDROGEN.devID, sensor: config.HYDROGEN.sensor };
    return { ...s, devID: config.CLIMATE_DEVICES[zone] ?? s.devID, sensor: own?.[s.key as "temperature" | "humidity"] ?? s.sensor };
  });
  return { ...detail, title, sensors };
}
