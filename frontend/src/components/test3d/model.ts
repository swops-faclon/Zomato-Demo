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
import { BUILT_IN_ZONES, FLOOR5_ZONE_BOX, sameArea, type Floor5Zone } from "@/services/dashboard/floor5Plan";
import type { CalloutId, DashboardData, VrvUnit } from "@/services/dashboard/types";
import type { EquipmentKind } from "@/services/dashboard/floorTree";
import type { Ground } from "./ground";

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

export const centre = (points: Vec2[]): Vec2 => {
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

/**
 * The same for the 4th floor: the corridors its own plan picture marks between the rows of
 * workstations and along the meeting rooms. Decoration only.
 */
export const WALKS_4: Vec2[][] = [
  [toWorld(392, 391.5), toWorld(912, 391.5)],
  [toWorld(928, 495.5), toWorld(537, 495.5)],
  [toWorld(310, 639.5), toWorld(918, 639.5)],
  [toWorld(912, 741), toWorld(445, 741)],
  [toWorld(934, 694), toWorld(1072, 694)],
];

export type Kind = "zone" | "room" | "wld" | "vrv" | "ups" | "meter" | "ahu" | "yoga";
/** A card of a floor drawn from its design is a system of its own: "sec:" and the card's id. */
export type CardSystem = `sec:${string}`;
export type SystemId = "overview" | "zones" | "energy" | "vrv" | "hvac" | "ups" | "yoga" | "wld" | CardSystem;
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
  shape: "zone" | "room" | "detector" | "cassette" | "cabinet" | "meter" | "ahu" | "csu" | "purifier" | "panel" | "generator" | "btu" | "box";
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
  /** A floor drawn from its layout: the dashboard's elements behind it (their settings and pop-ups are its own). */
  elements?: string[];
  /** The zone it stands in, by the zone's id. */
  zone?: string | null;
  /** A floor drawn from its design: what kind of equipment it is. */
  equip?: EquipmentKind;
}

export const num = (v: number | null | undefined, unit: string, d = 1) =>
  v === null || v === undefined || !Number.isFinite(v) ? "" : `${v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })} ${unit}`.trim();

export const onOff = (status: "on" | "off" | null | undefined): Pick<Item, "tone" | "state"> =>
  status === "on" ? { tone: "good", state: "ON" } : status === "off" ? { tone: "off", state: "OFF" } : { tone: "none", state: "N/A" };

/** The room a VRV unit is in, from its own name. */
// A unit that EDIT LAYOUT renamed keeps its place: it is found by its built-in name.
const vrvRoom = (unit: VrvUnit) => ROOMS.find((r) => (unit.origin ?? unit.label).startsWith(r.label)) ?? null;

export function vrvTone(unit: VrvUnit): Pick<Item, "tone" | "state"> {
  if (faultStatus(unit.errorCode, unit.faultRule) === "malfunction") return { tone: "bad", state: "Malfunction" };
  const power = powerStatus(unit.power);
  return power === "on" ? { tone: "good", state: "ON" } : power === "off" ? { tone: "off", state: "OFF" } : { tone: "none", state: "N/A" };
}

export const upsAlarms = (detail: UpsDetail | undefined) => (detail ? detail.alarms.filter((a) => alarmState(a.value) === "alarm") : []);

/** Places on the strip in front of the floor, for equipment whose place on the plan is not known. */
const DOCK_Z = FLOOR.depth / 2 + 2.1;
export const dock = (index: number, count: number, z = DOCK_Z): Vec2 => [(index - (count - 1) / 2) * 1.28, z];
export const DOCK = { z: DOCK_Z };
const ST_NOTE = "Drawn in this AHU room on the assumption that ST-1 is the left staircase and ST-3 the right one. Please confirm.";

/** Every thing that can be selected, with its live status. */
export function buildItems(data: DashboardData, live: boolean, ups: Record<string, UpsDetail>): Item[] {
  const items: Item[] = [];
  const unknown = { tone: "none" as const, state: "" };
  // The organisation's own zones (EDIT FLOOR LAYOUT of the main dashboard); null while the plan is the built-in one.
  const plan = data.plan?.zones ?? null;
  const own = (id: string) => plan?.find((z) => z.id === id);
  const gone = (id: string) => !!plan && !own(id);
  const first = (id: string) => BUILT_IN_ZONES.find((f) => f.id === id);
  // A zone's own boundary; one without a boundary is drawn as its box of the plan.
  const cornersOf = (z: Floor5Zone): Vec2[] =>
    (z.area.length >= 3 ? z.area : ([[z.x, z.y], [z.x + FLOOR5_ZONE_BOX.width, z.y], [z.x + FLOOR5_ZONE_BOX.width, z.y + FLOOR5_ZONE_BOX.height], [z.x, z.y + FLOOR5_ZONE_BOX.height]] as [number, number][])).map(([x, y]) => toWorld(x, y));
  const climate = (id: string) => {
    const c = (data.callouts as Record<string, DashboardData["callouts"][CalloutId] | undefined>)[id];
    return { value: num(c?.temperature?.value, c?.temperature?.unit || "°C"), humidity: c?.humidity ? num(c.humidity.value, c.humidity.unit || "%") : undefined, hydrogen: c?.hydrogen ? num(c.hydrogen.value, c.hydrogen.unit, 2) : undefined };
  };
  for (const z of ZONES) {
    if (gone(z.id)) continue;
    const mine = own(z.id);
    // A changed boundary is drawn as saved; an unchanged one is the drawn one. A changed name or colour is shown.
    const points = mine && !sameArea(mine.area, first(z.id)?.area) ? cornersOf(mine) : undefined;
    const { humidity } = climate(z.id);
    const value = num(data.callouts[z.id]?.temperature?.value, "°C");
    items.push({ key: `zone:${z.id}`, kind: "zone", system: "zones", name: mine && mine.title !== first(z.id)?.title ? mine.title : z.label, tone: "none", state: "", value, humidity, at: points ? centre(points) : z.centre, placed: true, shape: "zone", color: mine && mine.color !== first(z.id)?.color ? mine.color : z.color, ...(points ? { points } : {}) });
  }
  // A room stands where the picture draws it; one that was given a boundary stands inside that boundary.
  const rooms = ROOMS.map((r) => {
    const mine = own(r.id);
    if (!mine || mine.area.length < 3) return { ...r, label: mine?.title ?? r.label };
    const points = cornersOf(mine);
    const [xs, zs] = [points.map((p) => p[0]), points.map((p) => p[1])];
    return { ...r, label: mine.title, at: centre(points), size: [Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)] as Vec2 };
  });
  for (const r of rooms) {
    if (gone(r.id)) continue;
    items.push({ key: `room:${r.id}`, kind: "room", system: "zones", name: r.label, tone: "none", state: "", ...climate(r.id), at: r.at, size: r.size, placed: true, shape: "room" });
  }
  for (const d of DETECTORS) {
    if (gone(d.id)) continue;
    const status = leakStatus(data.callouts[d.id]?.leakZones?.[0] ?? null);
    const tone: Tone = status === "healthy" ? "good" : status === "alarm" ? "bad" : status === "isolate" || status === "disable" ? "warn" : "none";
    const state = status ? status[0].toUpperCase() + status.slice(1) : "N/A";
    const r = rooms.find((x) => x.id === d.room)!;
    items.push({
      key: `wld:${d.id}`, kind: "wld", system: "wld", name: own(d.id)?.title ?? d.label, tone, state, value: "",
      at: [r.at[0] - r.size[0] / 2 + 0.22, r.at[1] + r.size[1] / 2 - 0.2], placed: true, shape: "detector", scale: 0.6,
      note: "Drawn in a corner of its room; the detector's exact spot is not on the plan.",
    });
  }
  // A zone that was added to the plan: its boundary (or its box), its two readings once it is mapped.
  for (const z of data.plan?.zones ?? []) {
    if (first(z.id)) continue;
    const points = cornersOf(z);
    const { value, humidity } = climate(z.id);
    items.push({ key: `zone:${z.id}`, kind: "zone", system: "zones", name: z.title, tone: "none", state: "", value, humidity: humidity ?? "-- %", at: centre(points), placed: true, shape: "zone", color: z.color, points, mapped: z.mapped, ...(z.mapped ? {} : { note: "Not mapped to a device yet." }) });
  }

  const inRoom: Record<string, number> = {};
  for (const unit of data.vrv) {
    const drawn = vrvRoom(unit);
    const r = drawn ? rooms.find((x) => x.id === drawn.id)! : null;
    const base = { key: `vrv:${unit.label}`, kind: "vrv" as const, system: "vrv" as const, name: unit.label, ...(live ? vrvTone(unit) : unknown), value: num(unit.roomTemperature, "°C"), shape: "cassette" as const, placed: true };
    if (r) {
      const n = (inRoom[r.id] = (inRoom[r.id] ?? 0) + 1);
      items.push({ ...base, at: [r.at[0] + (n === 1 ? -1 : 1) * r.size[0] * 0.24, r.at[1] - r.size[1] * 0.18], scale: 0.62 });
    } else if ((unit.origin ?? unit.label) === "Meeting Room-13") items.push({ ...base, at: MEETING_ROOM_13, scale: 0.8 });
    else items.push({ ...base, at: [0, 0], placed: false });
  }
  data.ups.forEach((u, i) => {
    const id = UPS_ID(i);
    const alarms = upsAlarms(ups[id]);
    const r = rooms[1];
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
    const ahuRoom = AHU_ROOMS.find((r) => (unit.origin ?? unit.label).includes(r.key.replace("-", "")));
    if (run?.csu || !ahuRoom) items.push({ ...base, at: CAFETERIA, shape: "csu", scale: 0.8, note: "Drawn in the cafeteria; the CSU's exact spot is not on the plan." });
    else items.push({ ...base, at: [ahuRoom.at[0], ahuRoom.at[1] - ahuRoom.size[1] * 0.25], shape: "ahu", note: ST_NOTE });
  });
  for (const location of data.yoga) {
    const r = AHU_ROOMS.find((x) => (location.origin ?? location.label).includes(x.key.replace("-", "")));
    location.purifiers.forEach((p, i) => {
      const base = { key: `yoga:${location.label}:${i}`, kind: "yoga" as const, system: "yoga" as const, name: p.name, ...(live ? onOff(p.status) : unknown), value: num(p.value, p.unit, 0), shape: "purifier" as const };
      if (r) items.push({ ...base, at: [r.at[0] + ((i % 3) - 1) * 0.38, r.at[1] + r.size[1] * (i < 3 ? 0.12 : 0.32)], placed: true, scale: 0.8, note: ST_NOTE });
      else items.push({ ...base, at: [0, 0], placed: false });
    });
  }
  // The energy meters: the plan does not show where they are, so they stand on the strip.
  for (const row of data.energy.rows) {
    items.push({ key: `meter:${row.devID || row.label}`, kind: "meter", system: "energy", name: row.label, tone: "none", state: "", value: num(row.ebKwh, "kWh"), at: [0, 0], placed: false, shape: "meter" });
  }
  const unplaced = items.filter((i) => !i.placed);
  unplaced.forEach((u, i) => (u.at = dock(i, unplaced.length)));
  return items;
}

/**
 * Where the 4th floor's equipment is drawn, from its own name and the rooms the first plan picture
 * (public/dashboard/floorplan-4.svg) names: the cafeteria, the meeting rooms (MR 01 … MR 21), the
 * board room (MR 6) and the two staircase cores. As on the 5th floor, ST-1 is taken as the left
 * staircase and ST-3 as the right one. A name that gives no room has no place here.
 */
const K4 = 1229 / 2540;
/** A point of the 4th-floor picture (its own pixels) as world [x, z]. */
const px4 = (x: number, y: number): Vec2 => toWorld(9 + x * K4, 319 + y * K4);
const MR4: Record<number, Vec2> = {
  1: px4(915, 745), 2: px4(1222, 745), 3: px4(1617, 570), 4: px4(1708, 570), 5: px4(2038, 690), 6: px4(2385, 810), 7: px4(1982, 260),
  8: px4(1835, 522), 9: px4(1835, 430), 10: px4(1717, 455), 11: px4(1390, 297), 12: px4(1262, 297), 13: px4(670, 112), 14: px4(670, 200),
  15: px4(670, 290), 16: px4(778, 455), 17: px4(657, 450), 18: px4(805, 575), 20: px4(133, 775), 21: px4(133, 890),
};
const stair = (label: string): "left" | "right" | null => (/ST[-\s]?0?1(?!\d)/i.test(label) ? "left" : /ST[-\s]?0?3(?!\d)/i.test(label) ? "right" : null);
const place4 = {
  room(label: string): { key: string; name: string; at: Vec2 } | null {
    if (/board\s*room/i.test(label)) return { key: "board", name: "the board room (MR 6)", at: MR4[6] };
    const m = label.match(/(?:meeting\s*room|MR)[-\s]*0?(\d+)/i);
    const at = m ? MR4[Number(m[1])] : undefined;
    return m && at ? { key: `mr${Number(m[1])}`, name: `meeting room MR ${m[1]}`, at } : null;
  },
  ahu(label: string): Vec2 | null {
    if (/cafeteria/i.test(label)) return px4(112, 252);
    const side = stair(label);
    return side === "left" ? px4(462, 428) : side === "right" ? px4(2035, 595) : null;
  },
  /** Air purifiers of a staircase location: in a row along the corridor beside that staircase. */
  purifier(label: string, index: number): Vec2 | null {
    const side = stair(label);
    if (!side) return null;
    return px4((side === "left" ? 575 : 1925) - Math.floor(index / 8) * 22, 410 + (index % 8) * 30);
  },
  why(label: string): string {
    if (/cafeteria/i.test(label)) return "Drawn in the cafeteria; its exact spot is not on the plan.";
    return stair(label) ? "Drawn beside this staircase on the assumption that ST-1 is the left staircase and ST-3 the right one. Please confirm." : "";
  },
};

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
  /** True while the floor shows its first plan picture: equipment is then drawn in the room its name gives. */
  drawn = true,
  /** The floor it stands on when it is not the first-drawn one: a floor of its own picture, or of its 3D model. */
  ground?: Ground,
): Item[] {
  const world = ground ? ground.world : toWorld;
  /** The place of a thing on the plan, when its name gives a room of the first picture; else it stands on the strip. */
  const spot = (at: Vec2 | null, why: string, scale = 0.7): Partial<Item> => (drawn && at ? { at, placed: true, scale, note: why } : {});
  /**
   * The place a thing was given on the plan in EDIT FLOOR LAYOUT of the main dashboard: it stands there, whatever
   * the picture is. A thing with no saved place stands where its name gives a room of the first picture, or on the strip.
   */
  const saved = (id: string, scale: number, shift: Vec2 = [0, 0]): Partial<Item> | null => {
    const known = ground?.places?.[id];
    const p = layout.places?.[id];
    const at = known ? known.at : p ? world(p.x, p.y) : null;
    if (!at) return null;
    const note = known?.how === "named" ? { note: "Drawn in the room its name gives; its exact spot is not on the plan." } : {};
    return { at: [at[0] + shift[0], at[1] + shift[1]], placed: true, scale, ...note };
  };
  /** Its zone on the model, when it is known. */
  const inZone = (id: string): Partial<Item> => (ground?.places?.[id] ? { zone: ground.places[id].zone } : {});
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
    const points = corners.map(([x, y]) => world(x, y));
    const [t, h] = [zoneWidget(z.id, "temperature"), zoneWidget(z.id, "humidity")];
    return { key: `zone:${F4}${z.id}`, kind: "zone", system: "zones", name: z.title, tone: "none", state: "", value: text(t, "°C") || "-- °C", humidity: text(h, "%") || "-- %", at: centre(points), placed: true, shape: "zone", color: z.areaColor ?? z.color, points, elements: [t, h], zone: z.id, ...rows([["Temperature", t, "°C"], ["Humidity", h, "%"]]) };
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
    items.push({ ...none, ...status, key: `ahu:${F4}${u.label}`, ref: u.id, elements: [u.id], ...inZone(u.id), popup: !!set, kind: "ahu", system: "hvac", name: u.label, value, shape: set?.csu || (!set && /csu/i.test(u.label)) ? "csu" : "ahu", mapped, info: mapped ? info : NOT_MAPPED, ...note(mapped), ...(saved(u.id, 0.8) ?? spot(place4.ahu(u.label), mapped ? place4.why(u.label) : `Not mapped to a device yet. ${place4.why(u.label)}`, 0.8)) });
  });
  // VRV, as on the 5th floor: Malfunction from the error row, or else ON or OFF from the pop-up settings.
  const units = floor4VrvUnits(layout, Object.fromEntries(Object.entries(values).filter(([id]) => mapping[id])), equipment.vrv);
  const inRoom: Record<string, number> = {};
  layout.vrv.forEach((u, i) => {
    const [t, e] = [vrvWidget(u.id, "temperature"), vrvWidget(u.id, "error")];
    const set = equipment.vrv[u.id];
    const room = place4.room(u.label);
    // Units of one room stand in a row along it.
    const nth = room ? (inRoom[room.key] = (inRoom[room.key] ?? 0) + 1) - 1 : 0;
    const among = room ? layout.vrv.filter((o) => place4.room(o.label)?.key === room.key).length : 1;
    const vrvAt: Vec2 | null = room ? [room.at[0], room.at[1] + (nth - (among - 1) / 2) * 0.72] : null;
    const mapped = !!mapping[t] || !!mapping[e] || !!set;
    const unit = units[i];
    const fault = faultStatus(unit.errorCode, unit.faultRule);
    const info: [string, string][] = [];
    if (set) info.push(["Device", set.devID], ["Power", unit.power === 1 ? "ON" : unit.power === 0 ? "OFF" : "N/A"]);
    if (mapping[t]) info.push(["Room temperature", text(t, "°C") || "No data"]);
    if (mapping[e]) info.push(["Fault", fault === "normal" ? "Normal" : fault === "malfunction" ? "Malfunction" : "Unknown"]);
    items.push({ ...none, ...(mapped ? vrvTone(unit) : {}), key: `vrv:${F4}${u.label}`, ref: u.id, elements: [t, e], ...inZone(u.id), popup: mapped, kind: "vrv", system: "vrv", name: u.label, value: text(t, "°C"), shape: "cassette", mapped, info: mapped ? info : NOT_MAPPED, ...note(mapped), ...(saved(u.id, 0.5) ?? spot(vrvAt, `${mapped ? "" : "Not mapped to a device yet. "}Drawn in ${room?.name ?? "its room"}; the unit's exact spot is not on the plan.`, 0.5)) });
  });
  // Yoga, as on the 5th floor: with pop-up settings, each air purifier of the location is a thing of its own
  // (ON or OFF from its current). A location without settings is one thing with its mapped Total.
  layout.yoga.forEach((l) => {
    const set = equipment.yoga[l.id];
    if (set && set.purifiers.length) {
      set.purifiers.forEach((p, i) => {
        items.push({ ...none, ...onOff(p.status), key: `yoga:${F4}${l.label}:${i}`, ref: l.id, elements: [yogaWidget(l.id)], ...inZone(l.id), popup: true, kind: "yoga", system: "yoga", name: p.name, value: num(p.value, p.unit, 0), shape: "purifier", mapped: true, info: [["Location", l.label], ["Device", `${set.devID} · ${p.sensor}`], ["Reading", num(p.value, p.unit, 0) || "--"], ["Status", p.status ? p.status.toUpperCase() : "N/A"]], ...(saved(l.id, 0.8, [(i % 6) * 0.34, Math.floor(i / 6) * 0.34]) ?? spot(place4.purifier(l.label, i), place4.why(l.label), 0.8)) });
      });
      return;
    }
    const r = rows([["Total", yogaWidget(l.id), "", 0]]);
    items.push({ ...none, key: `yoga:${F4}${l.label}`, ref: l.id, elements: [yogaWidget(l.id)], ...inZone(l.id), kind: "yoga", system: "yoga", name: l.label, value: text(yogaWidget(l.id), "", 0), shape: "purifier", ...r, ...note(r.mapped), ...(saved(l.id, 0.8) ?? {}) });
  });
  layout.energy.rows.forEach((row) => {
    const [eb, dg] = [rowWidget(row.id, "eb"), rowWidget(row.id, "dg")];
    const r = rows([["EB", eb, "kWh"], ["DG", dg, "kWh"]]);
    items.push({ ...none, key: `meter:${F4}${row.label}`, ref: row.id, elements: [eb, dg], ...inZone(row.id), kind: "meter", system: "energy", name: row.label, value: text(eb, "kWh"), shape: "meter", ...r, ...note(r.mapped), ...(saved(row.id, 0.8) ?? {}) });
  });
  // A BTU meter and a piece of other equipment are drawn only where EDIT FLOOR LAYOUT placed them: their place is
  // the only thing known of them here. They are part of the layout and open nothing.
  layout.hvac.meters.forEach((m) => {
    const at = saved(m.id, 0.8);
    if (!at) return;
    const r = rows([["Consumption", m.id, "kWh"]]);
    items.push({ ...none, key: `meter:${F4}btu:${m.label}`, elements: [m.id], ...inZone(m.id), kind: "meter", system: "hvac", name: m.label, value: text(m.id, "kWh"), shape: "meter", ...r, ...note(r.mapped), ...at });
  });
  (layout.extras ?? []).forEach((e) => {
    const at = saved(e.id, 0.8);
    if (at) items.push({ ...none, key: `meter:${F4}extra:${e.id}`, kind: "meter", system: "overview", name: e.label, value: "", shape: "cabinet", mapped: false, info: [["Kind", e.category], ["Status", "On the layout only: no data is mapped to it"]], ...at });
  });
  const unplaced = items.filter((i) => !i.placed);
  unplaced.forEach((u, i) => (u.at = dock(i, unplaced.length, ground?.dockZ)));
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
