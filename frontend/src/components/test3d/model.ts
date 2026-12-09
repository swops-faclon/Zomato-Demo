/**
 * What the 3D test page draws and where. Places come from the floor plan of the
 * main dashboard (zone outlines and callout boxes); nothing here reads or changes data.
 */
import { VIEW, ZONE_AREAS } from "@/components/dashboard/FloorPlan";
import { FLOOR4_ZONE_AREAS } from "@/components/floor4/plan";
import { FLOOR4_LAYOUT, FLOOR4_ZONE_BOX, rowWidget, vrvWidget, yogaWidget, zoneWidget, type Floor4Layout, type Floor4Mapping, type Floor4Values } from "@/services/dashboard/floor4";
import { CSU_MODE_TEXT } from "@/services/dashboard/csu";
import { floor4VrvUnits, NO_FLOOR4_LIVE, type Floor4Live } from "@/services/dashboard/floor4Equipment";
import { alarmState, type UpsDetail } from "@/services/dashboard/ups";
import { faultStatus, powerStatus } from "@/services/dashboard/vrv";
import { leakStatus } from "@/services/dashboard/zone";
import type { CalloutId, DashboardData, VrvUnit } from "@/services/dashboard/types";

/** Plan pixels per world unit, and the plan's centre. */
const PX = 40;
const CX = VIEW.x + VIEW.width / 2;
const CY = VIEW.y + VIEW.height / 2;
export const FLOOR = { width: VIEW.width / PX, depth: VIEW.height / PX };

export type Vec2 = [number, number];
/** A point of the plan drawing as world [x, z]. */
export const toWorld = (px: number, py: number): Vec2 => [(px - CX) / PX, (py - CY) / PX];

/** Corner points of an outline path made of M, L, H, V and Z commands (as the plan's zones are). */
export function outline(d: string): Vec2[] {
  const points: Vec2[] = [];
  let x = 0;
  let y = 0;
  for (const [, cmd, rest] of d.matchAll(/([MLHVZ])([^MLHVZ]*)/g)) {
    const n = rest.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (cmd === "M" || cmd === "L") for (let i = 0; i + 1 < n.length; i += 2) points.push(toWorld((x = n[i]), (y = n[i + 1])));
    else if (cmd === "H") for (const v of n) points.push(toWorld((x = v), y));
    else if (cmd === "V") for (const v of n) points.push(toWorld(x, (y = v)));
  }
  // A closing point equal to the first is dropped.
  const [first, last] = [points[0], points[points.length - 1]];
  if (points.length > 1 && first[0] === last[0] && first[1] === last[1]) points.pop();
  return points;
}

const centre = (points: Vec2[]): Vec2 => {
  const xs = points.map((p) => p[0]);
  const zs = points.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
};

const zonesOf = (areas: typeof ZONE_AREAS) =>
  areas.map((z) => {
    const points = outline(z.d);
    return { id: z.id, label: z.label, color: z.color, points, centre: centre(points) };
  });
export const ZONES = zonesOf(ZONE_AREAS);
/** The zones of the 4th floor, from its own drawing (the same drawing area as the 5th floor's). */
export const ZONES_4 = zonesOf(FLOOR4_ZONE_AREAS);
/** Start of the key of every thing of the 4th floor, so none is taken for a thing of the 5th. */
const F4 = "f4-";
const ZONE_BY_KEY = new Map<string, (typeof ZONES)[number]>([...ZONES.map((z) => [`zone:${z.id}`, z] as const), ...ZONES_4.map((z) => [`zone:${F4}${z.id}`, z] as const)]);
/** The outline of a zone item, of either floor. */
export const zoneOf = (key: string) => ZONE_BY_KEY.get(key);

/**
 * Rooms as they are drawn and named on the plan picture (read from the drawing:
 * "SERVER ROOM", "UPS ROOM", "BATTERY ROOM", the two "AHU" rooms, "MR 13", "CAFETERIA").
 * Each is [left, top, right, bottom] in the plan's coordinates.
 */
type Box = [number, number, number, number];
const room = ([x0, y0, x1, y1]: Box) => ({ at: toWorld((x0 + x1) / 2, (y0 + y1) / 2), size: [(x1 - x0) / PX, (y1 - y0) / PX] as Vec2 });
export const ROOMS: { id: CalloutId; label: string; at: Vec2; size: Vec2 }[] = [
  { id: "serverRoom", label: "Server Room", ...room([343.6, 540.7, 429.9, 614.7]) },
  { id: "upsRoom", label: "UPS Room", ...room([802.5, 511.9, 861.2, 568.6]) },
  { id: "batteryRoom", label: "Battery Room", ...room([802.5, 569.4, 861.2, 596.2]) },
];
/**
 * The two AHU rooms of the plan. The plan does not say which is ST-1 and which is ST-3:
 * taken as left to right (the left staircase's room is ST-1), to be confirmed.
 */
export const AHU_ROOMS: { key: string; label: string; at: Vec2; size: Vec2 }[] = [
  { key: "ST-1", label: "AHU room (ST-1)", ...room([99.2, 573.5, 152.6, 655.8]) },
  { key: "ST-3", label: "AHU room (ST-3)", ...room([1060.5, 485.2, 1118, 565.3]) },
];
const MEETING_ROOM_13 = toWorld(369.5, 463.4);
const CAFETERIA = toWorld(171, 401);
/** Leak detectors stand in a corner of their own room; the exact spot is not on the plan. */
export const DETECTORS: { id: CalloutId; label: string; room: CalloutId }[] = [
  { id: "serverWld", label: "Server WLD", room: "serverRoom" },
  { id: "upsWld", label: "UPS WLD", room: "upsRoom" },
];
export const ROOM_HEIGHT = 0.9;

/** Paths the walking people follow: the corridors marked on the plan. Decoration only. */
export const WALKS: Vec2[][] = [
  [toWorld(430, 397), toWorld(810, 397)],
  [toWorld(800, 397), toWorld(440, 397)],
  [toWorld(600, 497), toWorld(760, 497)],
  [toWorld(280, 500), toWorld(280, 640), toWorld(640, 640)],
  [toWorld(630, 640), toWorld(285, 640)],
  [toWorld(445, 743), toWorld(600, 743)],
  [toWorld(935, 520), toWorld(935, 640)],
];

export type Kind = "zone" | "room" | "wld" | "vrv" | "ups" | "meter" | "ahu" | "yoga";
export type SystemId = "overview" | "zones" | "energy" | "vrv" | "hvac" | "ups" | "yoga" | "wld";
/** Status colours of the page: green normal, red alarm, grey off, orange warning, slate "no status reading". */
export type Tone = "good" | "bad" | "off" | "warn" | "none";
export const TONE_COLOR: Record<Tone, string> = { good: "#22C55E", bad: "#EF4444", off: "#8A96A3", warn: "#F59E0B", none: "#5B7A89" };
export const SELECTED_COLOR = "#3B82F6";

export interface Item {
  /** kind:id, unique on the page. */
  key: string;
  kind: Kind;
  system: SystemId;
  name: string;
  tone: Tone;
  /** Short state text, e.g. ON, OFF, Alarm. */
  state: string;
  /** One value beside the name in lists; empty when there is none. */
  value: string;
  /** Humidity of a zone or room, shown in its pop-up under the temperature; absent when there is no reading. */
  humidity?: string;
  /** Hydrogen of a room, shown in its pop-up; absent when there is no reading. */
  hydrogen?: string;
  /** World place [x, z]; on the plan when known, else on the strip in front of the floor. */
  at: Vec2;
  /** True when the place on the plan is known. */
  placed: boolean;
  /** 3D shape to draw. */
  shape: "zone" | "room" | "detector" | "cassette" | "cabinet" | "meter" | "ahu" | "csu" | "purifier";
  /** Zones only. */
  color?: string;
  /** A zone whose outline is not one of the drawn ones (the 4th floor's, from its saved layout): its corner points. */
  points?: Vec2[];
  /** The 4th floor: the rows of the thing's card, from the values of its mapped elements. */
  info?: [string, string][];
  /** The 4th floor: true when at least one reading of the thing is mapped. */
  mapped?: boolean;
  /** The 4th floor: the id of the thing on the main dashboard's layout (unit, location or table row). */
  ref?: string;
  /** The 4th floor: true when the thing opens the 5th floor's own pop-up (it has pop-up settings, or is a VRV unit with a reading). */
  popup?: boolean;
  /** Rooms only: width and depth. */
  size?: Vec2;
  /** Drawn smaller to fit its room. */
  scale?: number;
  /** What is not certain about the place it is drawn at. */
  note?: string;
}

const num = (v: number | null | undefined, unit: string, d = 1) =>
  v === null || v === undefined || !Number.isFinite(v) ? "" : `${v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })} ${unit}`.trim();

const onOff = (status: "on" | "off" | null | undefined): Pick<Item, "tone" | "state"> =>
  status === "on" ? { tone: "good", state: "ON" } : status === "off" ? { tone: "off", state: "OFF" } : { tone: "none", state: "N/A" };

/** The room a VRV unit is in, from its own name. */
const vrvRoom = (unit: VrvUnit) => ROOMS.find((r) => unit.label.startsWith(r.label)) ?? null;

export function vrvTone(unit: VrvUnit): Pick<Item, "tone" | "state"> {
  if (faultStatus(unit.errorCode, unit.faultRule) === "malfunction") return { tone: "bad", state: "Malfunction" };
  const power = powerStatus(unit.power);
  return power === "on" ? { tone: "good", state: "ON" } : power === "off" ? { tone: "off", state: "OFF" } : { tone: "none", state: "N/A" };
}

export const upsAlarms = (detail: UpsDetail | undefined) => (detail ? detail.alarms.filter((a) => alarmState(a.value) === "alarm") : []);

/** Places on the strip in front of the floor, for equipment whose place on the plan is not known. */
const DOCK_Z = FLOOR.depth / 2 + 2.1;
const dock = (index: number, count: number): Vec2 => [(index - (count - 1) / 2) * 1.28, DOCK_Z];
export const DOCK = { z: DOCK_Z };
const ST_NOTE = "Drawn in this AHU room on the assumption that ST-1 is the left staircase and ST-3 the right one. Please confirm.";

/** Every thing that can be selected, with its live status. */
export function buildItems(data: DashboardData, live: boolean, ups: Record<string, UpsDetail>): Item[] {
  const items: Item[] = [];
  const unknown = { tone: "none" as const, state: "" };
  for (const z of ZONES) {
    const c = data.callouts[z.id];
    items.push({ key: `zone:${z.id}`, kind: "zone", system: "zones", name: z.label, tone: "none", state: "", value: num(c?.temperature?.value, "°C"), humidity: c?.humidity ? num(c.humidity.value, c.humidity.unit || "%") : undefined, at: z.centre, placed: true, shape: "zone", color: z.color });
  }
  for (const r of ROOMS) {
    const c = data.callouts[r.id];
    items.push({ key: `room:${r.id}`, kind: "room", system: "zones", name: r.label, tone: "none", state: "", value: num(c?.temperature?.value, c?.temperature?.unit || "°C"), humidity: c?.humidity ? num(c.humidity.value, c.humidity.unit || "%") : undefined, hydrogen: c?.hydrogen ? num(c.hydrogen.value, c.hydrogen.unit, 2) : undefined, at: r.at, size: r.size, placed: true, shape: "room" });
  }
  for (const d of DETECTORS) {
    const status = leakStatus(data.callouts[d.id]?.leakZones?.[0] ?? null);
    const tone: Tone = status === "healthy" ? "good" : status === "alarm" ? "bad" : status === "isolate" || status === "disable" ? "warn" : "none";
    const state = status ? status[0].toUpperCase() + status.slice(1) : "N/A";
    const r = ROOMS.find((x) => x.id === d.room)!;
    items.push({
      key: `wld:${d.id}`, kind: "wld", system: "wld", name: d.label, tone, state, value: "",
      at: [r.at[0] - r.size[0] / 2 + 0.22, r.at[1] + r.size[1] / 2 - 0.2], placed: true, shape: "detector", scale: 0.6,
      note: "Drawn in a corner of its room; the detector's exact spot is not on the plan.",
    });
  }

  const inRoom: Record<string, number> = {};
  for (const unit of data.vrv) {
    const r = vrvRoom(unit);
    const base = { key: `vrv:${unit.label}`, kind: "vrv" as const, system: "vrv" as const, name: unit.label, ...(live ? vrvTone(unit) : unknown), value: num(unit.roomTemperature, "°C"), shape: "cassette" as const, placed: true };
    if (r) {
      const n = (inRoom[r.id] = (inRoom[r.id] ?? 0) + 1);
      items.push({ ...base, at: [r.at[0] + (n === 1 ? -1 : 1) * r.size[0] * 0.24, r.at[1] - r.size[1] * 0.18], scale: 0.62 });
    } else if (unit.label === "Meeting Room-13") items.push({ ...base, at: MEETING_ROOM_13, scale: 0.8 });
    else items.push({ ...base, at: [0, 0], placed: false });
  }
  data.ups.forEach((u, i) => {
    const id = UPS_ID(i);
    const alarms = upsAlarms(ups[id]);
    const r = ROOMS[1];
    items.push({
      key: `ups:${id}`, kind: "ups", system: "ups", name: u.label,
      ...(alarms.length ? { tone: "bad" as const, state: "Alarm" } : live ? onOff(u.status) : unknown),
      value: num(ups[id]?.loadPercent, "%"), at: [r.at[0] + (i - 1.5) * 0.33, r.at[1] + r.size[1] * 0.2], placed: true, shape: "cabinet", scale: 0.7,
    });
  });
  data.ahuCsu.forEach((unit, i) => {
    const run = data.runStatus[i];
    const tripped = run?.csu?.trip.state === "TRIP";
    const base = {
      key: `ahu:${i}`, kind: "ahu" as const, system: "hvac" as const, name: unit.label, placed: true,
      ...(tripped ? { tone: "bad" as const, state: "Trip" } : live ? onOff(run?.status) : unknown),
      value: run?.card ? num(run.card.supplyAirC, "°C") : run?.csu ? num(run.csu.btu.flow.value, run.csu.btu.flow.unit) : "",
    };
    const ahuRoom = AHU_ROOMS.find((r) => unit.label.includes(r.key.replace("-", "")));
    if (run?.csu || !ahuRoom) items.push({ ...base, at: CAFETERIA, shape: "csu", scale: 0.8, note: "Drawn in the cafeteria; the CSU's exact spot is not on the plan." });
    else items.push({ ...base, at: [ahuRoom.at[0], ahuRoom.at[1] - ahuRoom.size[1] * 0.25], shape: "ahu", note: ST_NOTE });
  });
  for (const location of data.yoga) {
    const r = AHU_ROOMS.find((x) => location.label.includes(x.key.replace("-", "")));
    location.purifiers.forEach((p, i) => {
      const base = { key: `yoga:${location.label}:${i}`, kind: "yoga" as const, system: "yoga" as const, name: p.name, ...(live ? onOff(p.status) : unknown), value: num(p.value, p.unit, 0), shape: "purifier" as const };
      if (r) items.push({ ...base, at: [r.at[0] + ((i % 3) - 1) * 0.38, r.at[1] + r.size[1] * (i < 3 ? 0.12 : 0.32)], placed: true, scale: 0.8, note: ST_NOTE });
      else items.push({ ...base, at: [0, 0], placed: false });
    });
  }
  // The energy meters: the plan does not show where they are, so they stand on the strip.
  for (const row of data.energy.rows) {
    items.push({ key: `meter:${row.devID}`, kind: "meter", system: "energy", name: row.label, tone: "none", state: "", value: num(row.ebKwh, "kWh"), at: [0, 0], placed: false, shape: "meter" });
  }
  const unplaced = items.filter((i) => !i.placed);
  unplaced.forEach((u, i) => (u.at = dock(i, unplaced.length)));
  return items;
}

/**
 * Every thing of the 4th floor that can be selected, from the layout of the main dashboard's
 * 4th-floor page (its zones with their boundaries, and the elements of its cards) and the values
 * of the elements mapped there. An element that is not mapped has no status and no value. The
 * equipment (whose places are not on the drawing) stands on the strip.
 */
export function buildFloor4Items(
  layout: Floor4Layout = FLOOR4_LAYOUT,
  values: Floor4Values = {},
  mapping: Floor4Mapping = {},
  /** The pop-up settings made in the main dashboard's EDIT, and the readings of the units that have them. */
  equipment: Floor4Live = NO_FLOOR4_LIVE,
): Item[] {
  const NOT_MAPPED: [string, string][] = [["Status", "No data mapped"]];
  const text = (id: string, unit: string, d = 1) => (mapping[id] && values[id] ? num(values[id].value, values[id].unit || unit, d) : "");
  /** The card rows of a thing: one for each of its mapped readings. */
  const rows = (readings: [string, string, string, number?][]): Pick<Item, "info" | "mapped"> => {
    const mapped = readings.filter(([, id]) => mapping[id]);
    return { mapped: mapped.length > 0, info: mapped.length ? mapped.map(([name, id, unit, d]): [string, string] => [name, text(id, unit, d) || "No data"]) : NOT_MAPPED };
  };
  const none = { tone: "none" as const, state: "", placed: false, at: [0, 0] as Vec2 };
  const note = (mapped: boolean | undefined) => (mapped ? {} : { note: "Not mapped to a device yet." });
  // The zone bar lists the zones from the last of the layout to the first, as it did for the first drawing (F to A).
  const items: Item[] = [...layout.zones].reverse().map((z) => {
    const corners: [number, number][] = z.area.length >= 3 ? z.area : [[z.x, z.y], [z.x + FLOOR4_ZONE_BOX.width, z.y], [z.x + FLOOR4_ZONE_BOX.width, z.y + FLOOR4_ZONE_BOX.height], [z.x, z.y + FLOOR4_ZONE_BOX.height]];
    const points = corners.map(([x, y]) => toWorld(x, y));
    const [t, h] = [zoneWidget(z.id, "temperature"), zoneWidget(z.id, "humidity")];
    return { key: `zone:${F4}${z.id}`, kind: "zone", system: "zones", name: z.title, tone: "none", state: "", value: text(t, "°C") || "-- °C", humidity: text(h, "%") || "-- %", at: centre(points), placed: true, shape: "zone", color: z.areaColor ?? z.color, points, ...rows([["Temperature", t, "°C"], ["Humidity", h, "%"]]) };
  });
  // AHU / CSU, as on the 5th floor: ON or OFF from the unit's run-status row; with pop-up settings, its card
  // also has the readings of its pop-up dashboard, and a CSU that has tripped is shown as a fault.
  layout.ahuCsu.forEach((u) => {
    const run = mapping[u.id] ? values[u.id]?.value : undefined;
    const set = equipment.equipment[u.id] ? equipment.runs[u.id] : undefined;
    const tripped = set?.csu?.trip.state === "TRIP";
    const status = tripped ? { tone: "bad" as const, state: "Trip" } : run === undefined ? (set ? onOff(set.status) : { tone: "none" as const, state: "" }) : onOff(run === 1 ? "on" : run === 0 ? "off" : null);
    const info: [string, string][] = [];
    if (mapping[u.id] || set) info.push(["Run status", tripped ? onOff(set?.status).state : status.state]);
    if (set?.card) info.push(["Device", set.devID], ["Control mode", set.card.mode ?? "N/A"], ["Return air", num(set.card.returnAirC, "°C", 2) || "--"], ["Supply air", num(set.card.supplyAirC, "°C", 2) || "--"], ["Delta T", num(set.card.deltaT, "°C", 2) || "--"]);
    if (set?.csu) {
      const { csu } = set;
      info.push(
        ["Device", set.devID],
        ["Trip", csu.trip.state ?? "N/A"],
        ["Control mode", csu.mode ? CSU_MODE_TEXT[csu.mode] : "N/A"],
        ["Flow rate", num(csu.btu.flow.value, csu.btu.flow.unit, 2) || "--"],
        ["BTU temperature 1", num(csu.btu.temp1.value, csu.btu.temp1.unit || "°C", 2) || "--"],
        ["BTU temperature 2", num(csu.btu.temp2.value, csu.btu.temp2.unit || "°C", 2) || "--"],
        ["Delta T", num(csu.btu.deltaT, "°C", 2) || "--"],
      );
    }
    const mapped = !!mapping[u.id] || !!set;
    const value = set?.card ? num(set.card.supplyAirC, "°C") : set?.csu ? num(set.csu.btu.flow.value, set.csu.btu.flow.unit) : "";
    items.push({ ...none, ...status, key: `ahu:${F4}${u.label}`, ref: u.id, popup: !!set, kind: "ahu", system: "hvac", name: u.label, value, shape: set?.csu || (!set && /csu/i.test(u.label)) ? "csu" : "ahu", mapped, info: mapped ? info : NOT_MAPPED, ...note(mapped) });
  });
  // VRV, as on the 5th floor: Malfunction from the error row, or else ON or OFF from the pop-up settings.
  const units = floor4VrvUnits(layout, Object.fromEntries(Object.entries(values).filter(([id]) => mapping[id])), equipment.vrv);
  layout.vrv.forEach((u, i) => {
    const [t, e] = [vrvWidget(u.id, "temperature"), vrvWidget(u.id, "error")];
    const set = equipment.vrv[u.id];
    const mapped = !!mapping[t] || !!mapping[e] || !!set;
    const unit = units[i];
    const fault = faultStatus(unit.errorCode, unit.faultRule);
    const info: [string, string][] = [];
    if (set) info.push(["Device", set.devID], ["Power", unit.power === 1 ? "ON" : unit.power === 0 ? "OFF" : "N/A"]);
    if (mapping[t]) info.push(["Room temperature", text(t, "°C") || "No data"]);
    if (mapping[e]) info.push(["Fault", fault === "normal" ? "Normal" : fault === "malfunction" ? "Malfunction" : "Unknown"]);
    items.push({ ...none, ...(mapped ? vrvTone(unit) : {}), key: `vrv:${F4}${u.label}`, ref: u.id, popup: mapped, kind: "vrv", system: "vrv", name: u.label, value: text(t, "°C"), shape: "cassette", mapped, info: mapped ? info : NOT_MAPPED, ...note(mapped) });
  });
  // Yoga, as on the 5th floor: with pop-up settings, each air purifier of the location is a thing of its own
  // (ON or OFF from its current). A location without settings is one thing with its mapped Total.
  layout.yoga.forEach((l) => {
    const set = equipment.yoga[l.id];
    if (set && set.purifiers.length) {
      set.purifiers.forEach((p, i) => {
        items.push({ ...none, ...onOff(p.status), key: `yoga:${F4}${l.label}:${i}`, ref: l.id, popup: true, kind: "yoga", system: "yoga", name: p.name, value: num(p.value, p.unit, 0), shape: "purifier", mapped: true, info: [["Location", l.label], ["Device", `${set.devID} · ${p.sensor}`], ["Reading", num(p.value, p.unit, 0) || "--"], ["Status", p.status ? p.status.toUpperCase() : "N/A"]] });
      });
      return;
    }
    const r = rows([["Total", yogaWidget(l.id), "", 0]]);
    items.push({ ...none, key: `yoga:${F4}${l.label}`, ref: l.id, kind: "yoga", system: "yoga", name: l.label, value: text(yogaWidget(l.id), "", 0), shape: "purifier", ...r, ...note(r.mapped) });
  });
  layout.energy.rows.forEach((row) => {
    const [eb, dg] = [rowWidget(row.id, "eb"), rowWidget(row.id, "dg")];
    const r = rows([["EB", eb, "kWh"], ["DG", dg, "kWh"]]);
    items.push({ ...none, key: `meter:${F4}${row.label}`, ref: row.id, kind: "meter", system: "energy", name: row.label, value: text(eb, "kWh"), shape: "meter", ...r, ...note(r.mapped) });
  });
  const unplaced = items.filter((i) => !i.placed);
  unplaced.forEach((u, i) => (u.at = dock(i, unplaced.length)));
  return items;
}

/** Id of the UPS at a place in the dashboard's list (ups-1 … ups-4). */
function UPS_ID(index: number) {
  return `ups-${index + 1}`;
}

export const SYSTEMS: { id: SystemId; label: string }[] = [
  { id: "overview", label: "Floor Overview" },
  { id: "zones", label: "Zones & Rooms" },
  { id: "energy", label: "Energy Meters" },
  { id: "hvac", label: "AHU / CSU" },
  { id: "vrv", label: "VRV System" },
  { id: "ups", label: "UPS" },
  { id: "yoga", label: "Yoga Air Purifiers" },
  { id: "wld", label: "Water Leak Detection" },
];
