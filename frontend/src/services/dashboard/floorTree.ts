/**
 * What is on a floor, read from the floor's own dashboard: Location → Floor → Zone → Equipment → Device → Sensor →
 * Parameter. Plain data, used by the 3D view and its editor for every floor drawn from a saved layout (the standard
 * layout, or a design read from an uploaded picture).
 *
 * The dashboard is the one source: an element added to, renamed in, mapped in or taken from the dashboard is so here
 * with no other step, because nothing of it is kept a second time. Every zone, equipment and parameter is known by the
 * id it has on the dashboard, never by its name.
 */
import { areaHumidityWidget, areaWidget, designUnitKind, itemName, type DesignItem, type DesignSection } from "./design";
import { FLOOR4_PLAN_VIEW as VIEW, rowWidget, vrvWidget, yogaWidget, zoneWidget, type Floor4Layout, type Floor4Mapping, type Floor4Source } from "./floor4";
import { insidePoints, areaOf, MODEL_W, type FloorModel, type ModelPlace, type Pt } from "./floorModel";
import { zoneAccent } from "./zoneColors";

export interface TreeParameter {
  /** The id of the dashboard's element. */
  id: string;
  name: string;
  /** The unit it has until its sensor gives one. */
  unit: string;
  /** The device and sensor, or the cluster, it is mapped to; null: not mapped. */
  source: Floor4Source | null;
}
export type EquipmentKind = "meter" | "ahu" | "csu" | "ups" | "vrv" | "yoga" | "btu" | "other";
export interface TreeEquipment {
  id: string;
  label: string;
  kind: EquipmentKind;
  /** The card of the dashboard it is on. */
  card: string;
  cardTitle: string;
  parameters: TreeParameter[];
}
export interface TreeZone {
  id: string;
  name: string;
  color: string;
  /** Its boundary on the dashboard's plan (the layout's units); empty: it has a name but no boundary yet. */
  outline: Pt[];
  /** Where its name is written: the middle of it. */
  at: Pt;
  parameters: TreeParameter[];
}
export interface TreeCard {
  id: string;
  title: string;
  kind: "energy" | "units" | "fields";
  equipment: string[];
  /** An energy card with its own totals among its elements: they are not added up again. */
  noTotal?: true;
}
export interface FloorTree {
  zones: TreeZone[];
  equipment: TreeEquipment[];
  /** The cards of the dashboard, in its order. */
  cards: TreeCard[];
}

export function floorTree(layout: Floor4Layout, mapping: Floor4Mapping = {}): FloorTree {
  const parameter = (id: string, name: string, unit = ""): TreeParameter => ({ id, name, unit, source: mapping[id] ?? null });
  const { design } = layout;
  if (design) {
    const equipment: TreeEquipment[] = [];
    const cards: TreeCard[] = [];
    for (const s of design.sections) {
      const of = { card: s.id, cardTitle: s.title };
      // A card of readings is one piece of equipment, or one for each unit it names (FM 1, FM 2); a row of an energy
      // table is one meter with a reading for each column; a tile of any other card is one for itself.
      const groups = s.kind === "units" ? [] : groupsOf(s);
      const mine: TreeEquipment[] =
        groups.length
          ? groups.map((g) => ({ id: g.items[0].id, label: g.name, kind: s.kind === "energy" ? ("meter" as const) : /btu|flow|water/i.test(s.title) ? ("btu" as const) : ("other" as const), ...of, parameters: g.items.map((i) => (s.kind === "energy" ? parameter(i.id, g.named ? i.label : "Energy used", "kWh") : parameter(i.id, i.label))) }))
          : s.kind === "fields"
          ? [{ id: s.id, label: s.title, kind: /btu|flow|water/i.test(s.title) ? "btu" : "other", ...of, parameters: s.items.map((i) => parameter(i.id, i.label)) }]
          : s.items.map((i) => ({ id: i.id, label: itemName(i), kind: s.kind === "energy" ? ("meter" as const) : (designUnitKind(s, i) ?? ("other" as const)), ...of, parameters: [s.kind === "energy" ? parameter(i.id, "Energy used", "kWh") : parameter(i.id, READING[designUnitKind(s, i) ?? "other"])] }));
      equipment.push(...mine);
      cards.push({ id: s.id, title: s.title, kind: s.kind, equipment: mine.map((e) => e.id), ...(s.noTotal ? { noTotal: true as const } : {}) });
    }
    return {
      zones: design.areas.map((a) => ({ id: a.id, name: a.name, color: zoneAccent(a.zone?.color ?? "#2BB8B0"), outline: a.zone?.outline ?? [], at: [a.box.x + a.box.w / 2, a.box.y + a.box.h / 2], parameters: [parameter(areaWidget(a.id), "Temperature", "°C"), parameter(areaHumidityWidget(a.id), "Humidity", "%")] })),
      equipment,
      cards,
    };
  }
  const card = (id: string, title: string, kind: TreeCard["kind"], list: Omit<TreeEquipment, "card" | "cardTitle">[]) => ({ card: { id, title, kind, equipment: list.map((e) => e.id) }, list: list.map((e) => ({ ...e, card: id, cardTitle: title })) });
  const all = [
    card("energy", layout.energy.title, "energy", layout.energy.rows.map((r) => ({ id: r.id, label: r.label, kind: "meter" as const, parameters: [parameter(rowWidget(r.id, "eb"), "EB", "kWh"), parameter(rowWidget(r.id, "dg"), "DG", "kWh")] }))),
    card("hvac", layout.hvac.title, "units", layout.hvac.meters.map((m) => ({ id: m.id, label: m.label, kind: "btu" as const, parameters: [parameter(m.id, "Consumption", "kWh")] }))),
    card("ahuCsu", "AHU / CSU", "units", layout.ahuCsu.map((u) => ({ id: u.id, label: u.label, kind: /csu/i.test(u.label) ? ("csu" as const) : ("ahu" as const), parameters: [parameter(u.id, "Run status")] }))),
    card("vrv", "VRV System", "units", layout.vrv.map((u) => ({ id: u.id, label: u.label, kind: "vrv" as const, parameters: [parameter(vrvWidget(u.id, "temperature"), "Room temperature", "°C"), parameter(vrvWidget(u.id, "error"), "Error")] }))),
    card("yoga", "Yoga Air Purifiers", "units", layout.yoga.map((l) => ({ id: l.id, label: l.label, kind: "yoga" as const, parameters: [parameter(yogaWidget(l.id), "Total")] }))),
    card("extras", "Other equipment", "units", (layout.extras ?? []).map((e) => ({ id: e.id, label: e.label, kind: "other" as const, parameters: [] }))),
  ].filter((c) => c.list.length);
  return {
    zones: layout.zones.map((z) => ({ id: z.id, name: z.title, color: z.areaColor ?? z.color, outline: z.area.length >= 3 ? z.area : [], at: [z.x + 60, z.y + 46], parameters: [parameter(zoneWidget(z.id, "temperature"), "Temperature", "°C"), parameter(zoneWidget(z.id, "humidity"), "Humidity", "%")] })),
    equipment: all.flatMap((c) => c.list),
    cards: all.map((c) => c.card),
  };
}
const READING: Record<string, string> = { ahu: "Run status", csu: "Run status", ups: "Run status", vrv: "Room temperature", yoga: "Reading", other: "Reading" };

/** The places of a card that has groups (the rows of its table, the units over its readings), by group; a place with none is for itself. No group: none. */
function groupsOf(s: DesignSection): { name: string; named: boolean; items: DesignItem[] }[] {
  if (!s.items.some((i) => i.group)) return [];
  const out: { name: string; named: boolean; items: DesignItem[] }[] = [];
  for (const i of s.items) {
    const same = i.group ? out.find((g) => g.named && g.name === i.group) : undefined;
    if (same) same.items.push(i);
    else out.push({ name: i.group ?? i.label, named: !!i.group, items: [i] });
  }
  return out;
}

/** How the dashboard's plan lies on the model: the plan of a design fills its box; a standard layout's picture is drawn whole in its view. */
export interface PlanMap {
  toModel: (x: number, y: number) => Pt;
  toPlan: (x: number, y: number) => Pt;
}
export function planMap(layout: Pick<Floor4Layout, "design">, height: number): PlanMap {
  const plan = layout.design?.plan;
  if (plan) {
    const [kx, ky] = [plan.w / MODEL_W, plan.h / height];
    return { toModel: (x, y) => [(x - plan.x) / kx, (y - plan.y) / ky], toPlan: (x, y) => [plan.x + x * kx, plan.y + y * ky] };
  }
  const k = Math.min(VIEW.width / MODEL_W, VIEW.height / height);
  const ox = VIEW.x + (VIEW.width - MODEL_W * k) / 2;
  const oy = VIEW.y + (VIEW.height - height * k) / 2;
  return { toModel: (x, y) => [(x - ox) / k, (y - oy) / k], toPlan: (x, y) => [ox + x * k, oy + y * k] };
}

/** A zone with its boundary in the model's units. */
export interface ModelZone extends TreeZone {
  shape: Pt[];
  middle: Pt;
  /** drawn: its own boundary. room: the room it names. pad: neither is known yet. */
  by: "drawn" | "room" | "pad";
}
/**
 * The zones on the model. A zone with no boundary yet stands where its name is written: on the room it names when the
 * plan has one, else as a small pad, so it can still be selected.
 */
export function modelZones(tree: FloorTree, map: PlanMap, model: Pick<FloorModel, "rooms" | "seat"> | null): ModelZone[] {
  return tree.zones.map((z) => {
    const middle = map.toModel(...z.at);
    if (z.outline.length >= 3) return { ...z, shape: z.outline.map(([x, y]) => map.toModel(x, y)), middle, by: "drawn" };
    const room = roomNamed(model?.rooms ?? [], z.name) ?? (model?.rooms ?? []).filter((r) => insidePoints(r.outline, ...middle)).sort((a, b) => areaOf(a.outline) - areaOf(b.outline))[0];
    if (room) return { ...z, shape: room.outline, middle, by: "room" };
    const s = 14;
    return { ...z, shape: [[middle[0] - s, middle[1] - s], [middle[0] + s, middle[1] - s], [middle[0] + s, middle[1] + s], [middle[0] - s, middle[1] + s]], middle, by: "pad" };
  });
}

const plain = (name: string) => name.toLowerCase().replace(/meeting\s*room/g, "mr").replace(/[^a-z0-9]+/g, " ").replace(/\b0+(\d)/g, "$1").trim();
/** The room a name speaks of ("MR 13 VRV" speaks of the room "MR 13"); none when no room, or more than one, fits. */
export function roomNamed(rooms: FloorModel["rooms"], name: string): FloorModel["rooms"][number] | undefined {
  const text = ` ${plain(name)} `;
  const hits = rooms.filter((r) => r.name && text.includes(` ${plain(r.name)} `));
  const longest = Math.max(0, ...hits.map((r) => plain(r.name).length));
  const best = hits.filter((r) => plain(r.name).length === longest);
  return best.length === 1 ? best[0] : undefined;
}

/** The zone a place is in: the smallest one whose boundary holds it. */
export const zoneAt = (zones: ModelZone[], x: number, y: number): ModelZone | undefined => zones.filter((z) => z.by !== "pad" && insidePoints(z.shape, x, y)).sort((a, b) => areaOf(a.shape) - areaOf(b.shape))[0];

/** Where a piece of equipment stands, and how that is known. */
export interface EquipmentPlace {
  at: Pt | null;
  zone: string | null;
  /** given: an administrator put it there. named: in the room its name speaks of. none: its place is not known. */
  how: "given" | "named" | "none";
}
/** The place and the zone of every piece of equipment. A place or zone that is not known stays unknown. */
export function placesOf(tree: FloorTree, zones: ModelZone[], model: Pick<FloorModel, "rooms" | "equipment"> | null): Record<string, EquipmentPlace> {
  const out: Record<string, EquipmentPlace> = {};
  const inRoom = new Map<string, number>();
  for (const e of tree.equipment) {
    const given: ModelPlace | undefined = model?.equipment[e.id];
    if (given) {
      const own = given.zone && zones.some((z) => z.id === given.zone) ? given.zone : undefined;
      out[e.id] = { at: [given.x, given.y], zone: own ?? zoneAt(zones, given.x, given.y)?.id ?? null, how: "given" };
      continue;
    }
    const room = roomNamed(model?.rooms ?? [], e.label);
    if (room) {
      const b = room.outline;
      const n = inRoom.get(room.id) ?? 0;
      inRoom.set(room.id, n + 1);
      const [x0, x1] = [Math.min(...b.map((p) => p[0])), Math.max(...b.map((p) => p[0]))];
      const [y0, y1] = [Math.min(...b.map((p) => p[1])), Math.max(...b.map((p) => p[1]))];
      const at: Pt = [x0 + (x1 - x0) * (0.3 + (n % 3) * 0.2), y0 + (y1 - y0) * 0.28];
      out[e.id] = { at, zone: zoneAt(zones, ...at)?.id ?? null, how: "named" };
    } else out[e.id] = { at: null, zone: zones.find((z) => plain(z.name).length > 1 && ` ${plain(e.label)} `.includes(` ${plain(z.name)} `))?.id ?? null, how: "none" };
  }
  return out;
}
