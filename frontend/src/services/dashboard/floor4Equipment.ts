/**
 * The pop-up dashboards of the 4th floor's equipment (AHU, CSU, VRV unit, Yoga location): which
 * device a unit is on and which sensor gives each of its readings. Two units can be on one device;
 * each has its own sensors. Pure: no requests, usable in the browser and in tests. No device or
 * sensor ID is written here; they are picked in EDIT.
 */
import { controlMode, deltaT, type AhuParameter } from "./ahu";
import { csuMode, tripState } from "./csu";
import { designUnitKind, itemName, type DesignUnitKind } from "./design";
import { vrvWidget, type Floor4Layout, type Floor4Values } from "./floor4";
import { runState } from "./runStatus";
import type { RunStatusItem, VrvUnit, YogaLocation } from "./types";
import { purifierStatus, yogaCounts } from "./yoga";

export type PopupKind = "ahu" | "csu" | "vrv" | "yoga";
export const POPUP_NAME: Record<PopupKind, string> = { ahu: "AHU", csu: "CSU", vrv: "VRV unit", yoga: "Yoga air purifiers" };

export interface PopupField {
  key: string;
  label: string;
  hint: string;
  /** AHU only: the place of the sensor in a unit's block on the 5th floor's AHU device, used by "Fill the rest". */
  offset?: number;
}

/** The readings of the AHU pop-up apart from the run status (that one is the unit's own row of the EDIT table). */
export type AhuField = "mode" | "returnAir" | "supplyAir" | AhuParameter;
export const AHU_FIELDS: (PopupField & { key: AhuField; offset: number })[] = [
  { key: "returnAir", label: "Return air temperature", hint: "°C", offset: 0 },
  { key: "supplyAir", label: "Supply air temperature", hint: "°C", offset: 1 },
  { key: "co2", label: "Indoor CO2 level", hint: "ppm", offset: 2 },
  { key: "chilledWater", label: "Chilled water valve feedback", hint: "%", offset: 3 },
  { key: "freshAirDamper", label: "Fresh air damper feedback", hint: "%", offset: 4 },
  { key: "returnSetpoint", label: "Return air temperature set point", hint: "°C", offset: 5 },
  { key: "co2Setpoint", label: "CO2 set point", hint: "ppm", offset: 6 },
  { key: "mode", label: "Control mode", hint: "1 auto, 0 manual", offset: 8 },
  { key: "filter1", label: "Filter status 1", hint: "0 clean, 1 dirty", offset: 9 },
  { key: "filter2", label: "Filter status 2", hint: "0 clean, 1 dirty", offset: 10 },
  { key: "damper1", label: "Fire damper open status 1", hint: "0 close, 1 open", offset: 11 },
  { key: "damper2", label: "Fire damper open status 2", hint: "0 close, 1 open", offset: 12 },
];
const AHU_PARAMETERS: AhuParameter[] = ["co2", "chilledWater", "freshAirDamper", "returnSetpoint", "co2Setpoint", "filter1", "filter2", "damper1", "damper2"];

/** The CSU panel's readings, and those of its BTU meter (a second device). */
export const CSU_FIELDS: PopupField[] = [
  { key: "trip", label: "Trip", hint: "1 trip, 0 normal" },
  { key: "auto", label: "Auto mode", hint: "1 auto" },
  { key: "manual", label: "Manual mode", hint: "1 manual" },
];
export const CSU_BTU_FIELDS: PopupField[] = [
  { key: "flow", label: "Flow rate", hint: "BTU meter" },
  { key: "temp1", label: "BTU temperature 1", hint: "°C" },
  { key: "temp2", label: "BTU temperature 2", hint: "°C; Delta T = temperature 2 minus temperature 1" },
];
/** A VRV unit: only its on/off reading; room temperature and error are the unit's own rows of the EDIT table. */
export const VRV_FIELDS: PopupField[] = [{ key: "power", label: "On / off", hint: "1 on, 0 off" }];

export const POPUP_FIELDS: Record<PopupKind, PopupField[]> = { ahu: AHU_FIELDS, csu: CSU_FIELDS, vrv: VRV_FIELDS, yoga: [] };
/** The most purifiers of one Yoga location, and the longest name of one. */
export const YOGA_PURIFIER_MAX = 24;
export const YOGA_NAME_MAX = 60;

export interface Floor4PopupConfig {
  kind: PopupKind;
  devID: string;
  /** Only the readings that are mapped, by the key of their field. */
  sensors: Record<string, string>;
  /** CSU: its BTU meter. */
  btu?: { devID: string; sensors: Record<string, string> };
  /** VRV: how the error reading is taken (0 normal; "zeroOne": 1 malfunction, else unknown; "nonZero": any other number malfunction). */
  faultRule?: "nonZero" | "zeroOne";
  /** Yoga: each purifier's name and the sensor of its current (mA). */
  purifiers?: { name: string; sensor: string }[];
}
/** Kept for the AHU form's own typing. */
export type Floor4AhuConfig = Floor4PopupConfig;
/** The saved pop-up settings of an organisation, by the unit's id on the layout. */
export type Floor4Equipment = Record<string, Floor4PopupConfig>;

export interface PopupUnit {
  id: string;
  label: string;
  /** What the unit's pop-up can be; the first is the one it starts with. */
  kinds: PopupKind[];
  /** The row of the EDIT table that carries the unit's "Configure pop-up" button. */
  row: string;
}
/** What pop-up a tile of a design's units card can have, by what the tile is (design.ts). A UPS has none. */
const DESIGN_POPUP: Partial<Record<DesignUnitKind, PopupKind[]>> = { ahu: ["ahu", "csu"], csu: ["csu", "ahu"], vrv: ["vrv"], yoga: ["yoga"] };

/**
 * Every unit of the layout that can have a pop-up dashboard. A unit of the AHU / CSU card can be either. A floor
 * drawn from its design: every AHU, CSU, VRV unit and Yoga location among the tiles of its units cards, whose own
 * reading is the row that carries the settings.
 */
export function popupUnits(layout: Floor4Layout): PopupUnit[] {
  if (layout.design) {
    return layout.design.sections.flatMap((s) =>
      s.items.flatMap((i): PopupUnit[] => {
        const kind = designUnitKind(s, i);
        const kinds = kind ? DESIGN_POPUP[kind] : undefined;
        return kinds ? [{ id: i.id, label: itemName(i), kinds, row: i.id }] : [];
      }),
    );
  }
  return [
    ...layout.ahuCsu.map((u): PopupUnit => ({ id: u.id, label: u.label, kinds: u.id.startsWith("csu-") ? ["csu", "ahu"] : ["ahu", "csu"], row: u.id })),
    ...layout.vrv.map((u): PopupUnit => ({ id: u.id, label: u.label, kinds: ["vrv"], row: `${u.id}-temperature` })),
    ...layout.yoga.map((l): PopupUnit => ({ id: l.id, label: l.label, kinds: ["yoga"], row: `${l.id}-total` })),
  ];
}

/** A sensor ID moved by a number of places ("D32" by 16 is "D48"); empty when the ID does not end in a number. */
export function shiftSensor(sensor: string, by: number): string {
  const match = /^(.*?)(\d+)$/.exec(sensor);
  return match ? `${match[1]}${Number(match[2]) + by}` : "";
}

/**
 * "Fill the rest": from the first sensor of the unit's block (its return air temperature), the other
 * readings in the 5th floor's order. Only sensors the device really has are filled; the rest stay empty.
 */
export function fillAhuSensors(first: string, sensorIds: string[]): Record<string, string> {
  const has = new Set(sensorIds);
  const filled: Record<string, string> = {};
  for (const field of AHU_FIELDS) {
    const id = shiftSensor(first, field.offset);
    if (id && has.has(id)) filled[field.key] = id;
  }
  return filled;
}

/** "Fill": a number of purifiers from a first sensor, each a step further (the 5th floor: D0, D2, D4 …). Stops at a sensor the device does not have. */
export function fillPurifiers(label: string, first: string, count: number, step: number, sensorIds: string[]): { name: string; sensor: string }[] {
  const has = new Set(sensorIds);
  const purifiers: { name: string; sensor: string }[] = [];
  for (let i = 0; i < Math.min(count, YOGA_PURIFIER_MAX); i++) {
    const sensor = i === 0 ? first : shiftSensor(first, i * step);
    if (!sensor || !has.has(sensor)) break;
    purifiers.push({ name: `${label} Air Purifier-${i + 1}`.slice(0, YOGA_NAME_MAX), sensor });
  }
  return purifiers;
}

const mappedLines = (all: Record<string, Record<string, string | undefined>>) => {
  const metrics: Record<string, Record<string, string>> = {};
  for (const [metric, lines] of Object.entries(all)) {
    const mapped = Object.fromEntries(Object.entries(lines).filter((entry): entry is [string, string] => !!entry[1]));
    if (Object.keys(mapped).length) metrics[metric] = mapped;
  }
  return metrics;
};

/**
 * What the chart of an AHU's or the CSU's pop-up can show: the device, and each metric with the sensor
 * of each of its lines (as the 5th floor's). A metric with no mapped line is left out; null: no chart.
 */
export function floor4TrendUnit(config: Floor4PopupConfig): { devID: string; metrics: Record<string, Record<string, string>> } | null {
  const s = config.sensors;
  if (config.kind === "ahu") return { devID: config.devID, metrics: mappedLines({ temperature: { supply: s.supplyAir, return: s.returnAir }, co2: { co2: s.co2 }, valve: { chilledWater: s.chilledWater, freshAirDamper: s.freshAirDamper } }) };
  if (config.kind === "csu" && config.btu) return { devID: config.btu.devID, metrics: mappedLines({ temperature: { supply: config.btu.sensors.temp1, return: config.btu.sensors.temp2 }, flow: { flow: config.btu.sensors.flow } }) };
  return null;
}

/** Every device and sensor a unit's pop-up reads. */
export function popupPairs(config: Floor4PopupConfig): { devID: string; sensor: string }[] {
  return [
    ...Object.values(config.sensors).map((sensor) => ({ devID: config.devID, sensor })),
    ...Object.values(config.btu?.sensors ?? {}).map((sensor) => ({ devID: config.btu!.devID, sensor })),
    ...(config.purifiers ?? []).map((p) => ({ devID: config.devID, sensor: p.sensor })),
  ];
}

export type PopupRead = (devID: string, sensor: string) => { value: number | null; unit: string; time: string | null };

/**
 * An AHU or the CSU in the shape of the 5th floor's pop-up, with the same rules (1 ON / 0 OFF; AHU:
 * 1 AUTO / 0 MANUAL, Delta T = return air minus supply air; CSU: 1 trip, auto / manual from two
 * sensors, Delta T = BTU temperature 2 minus 1). A reading that is not mapped has no value.
 */
export function floor4Run(label: string, config: Floor4PopupConfig, run: { devID: string; sensor: string } | null, read: PopupRead): RunStatusItem {
  const one = (devID: string, sensor: string | undefined) => {
    const r = sensor ? read(devID, sensor) : { value: null, unit: "", time: null };
    return { sensor: sensor ?? "", value: r.value, unit: r.unit, time: r.time };
  };
  const status = run ? read(run.devID, run.sensor) : { value: null, time: null };
  const item: RunStatusItem = { label, devID: run?.devID ?? config.devID, sensor: run?.sensor ?? "", value: status.value, status: runState(status.value), time: status.time };
  if (config.kind === "ahu") {
    const of = (field: AhuField) => one(config.devID, config.sensors[field]);
    const returnAirC = of("returnAir").value;
    const supplyAirC = of("supplyAir").value;
    item.card = { mode: controlMode(of("mode").value), returnAirC, supplyAirC, deltaT: deltaT(returnAirC, supplyAirC), sensors: { mode: of("mode").sensor, returnAir: of("returnAir").sensor, supplyAir: of("supplyAir").sensor } };
    item.parameters = Object.fromEntries(AHU_PARAMETERS.map((key) => [key, { sensor: of(key).sensor, value: of(key).value }])) as NonNullable<RunStatusItem["parameters"]>;
  } else if (config.kind === "csu") {
    const reading = (devID: string, sensor: string | undefined) => {
      const { time: _time, ...rest } = one(devID, sensor);
      void _time;
      return rest;
    };
    const btuDev = config.btu?.devID ?? "";
    const trip = reading(config.devID, config.sensors.trip);
    const auto = reading(config.devID, config.sensors.auto);
    const manual = reading(config.devID, config.sensors.manual);
    const temp1 = one(btuDev, config.btu?.sensors.temp1);
    const temp2 = reading(btuDev, config.btu?.sensors.temp2);
    item.csu = {
      devID: config.devID,
      trip: { ...trip, state: tripState(trip.value) },
      auto,
      manual,
      mode: csuMode(auto.value, manual.value),
      btu: { devID: btuDev, flow: reading(btuDev, config.btu?.sensors.flow), temp1: { sensor: temp1.sensor, value: temp1.value, unit: temp1.unit }, temp2, deltaT: deltaT(temp2.value, temp1.value), time: temp1.time },
    };
  }
  return item;
}

/**
 * A Yoga location in the shape of the 5th floor's card, with the same rules: a purifier is ON above
 * `onAbove` mA and OFF at or below it; a reading older than `realtimeMs` is not real time and counts as none.
 */
export function floor4Yoga(label: string, config: Floor4PopupConfig, read: PopupRead, now: number, onAbove: number, realtimeMs: number): YogaLocation {
  const readings = (config.purifiers ?? []).map((p) => ({ ...p, reading: read(config.devID, p.sensor) }));
  const purifiers = readings.map(({ name, sensor, reading }) => {
    const live = reading.time !== null && now - Date.parse(reading.time) <= realtimeMs;
    const value = live ? reading.value : null;
    return { name, sensor, value, unit: reading.unit, status: purifierStatus(value, onAbove) };
  });
  const times = readings.map((r) => r.reading.time).filter((t): t is string => t !== null);
  const lastReading = times.length ? times.reduce((a, b) => (Date.parse(a) > Date.parse(b) ? a : b)) : null;
  return { label, devID: config.devID, ...yogaCounts(purifiers.map((p) => p.value), onAbove), purifiers, lastReading, stale: lastReading !== null && now - Date.parse(lastReading) > realtimeMs };
}

/** The on / off reading of a VRV unit that has pop-up settings, with its device and its error rule. */
export interface Floor4VrvRead {
  power: number | null;
  devID: string;
  faultRule: "nonZero" | "zeroOne";
}

/** What `GET /api/floor4/equipment` gives: the pop-up settings, and the latest readings of each unit that has them, by unit id. */
export interface Floor4Live {
  equipment: Floor4Equipment;
  runs: Record<string, RunStatusItem>;
  vrv: Record<string, Floor4VrvRead>;
  yoga: Record<string, YogaLocation>;
}
export const NO_FLOOR4_LIVE: Floor4Live = { equipment: {}, runs: {}, vrv: {}, yoga: {} };

/**
 * The VRV units of the 4th floor in the 5th floor's shape, in the layout's order, for the 5th floor's own card
 * and pop-up: room temperature and error from the unit's rows of the EDIT table; on / off, the device and the
 * error rule from its pop-up settings, when it has them (without them on / off is not known). The Automation
 * widget is the 5th floor's sample, tied to no unit.
 */
export function floor4VrvUnits(layout: Floor4Layout, values: Floor4Values, vrv: Record<string, Floor4VrvRead>): VrvUnit[] {
  return layout.vrv.map((u) => ({
    label: u.label,
    title: u.label,
    roomTemperature: values[vrvWidget(u.id, "temperature")]?.value ?? null,
    image: values[vrvWidget(u.id, "temperature")]?.image,
    setPoint: null,
    errorCode: values[vrvWidget(u.id, "error")]?.value ?? null,
    power: vrv[u.id]?.power ?? null,
    devID: vrv[u.id]?.devID ?? "",
    faultRule: vrv[u.id]?.faultRule ?? "nonZero",
    temperatureLabel: "Room Temperature",
    automation: true,
  }));
}

/**
 * A VRV unit of a design's units card in the same shape: its room temperature is the tile's own reading (EDIT);
 * on / off, the device and the error rule come from its pop-up settings, when it has them. A tile has no error row.
 */
export function designVrvUnit(id: string, label: string, values: Floor4Values, vrv: Record<string, Floor4VrvRead>): VrvUnit {
  return {
    label,
    title: label,
    roomTemperature: values[id]?.value ?? null,
    setPoint: null,
    errorCode: null,
    power: vrv[id]?.power ?? null,
    devID: vrv[id]?.devID ?? "",
    faultRule: vrv[id]?.faultRule ?? "nonZero",
    temperatureLabel: "Room Temperature",
    automation: true,
  };
}
