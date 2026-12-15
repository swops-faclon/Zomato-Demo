/**
 * The things of a floor drawn from its uploaded design, as the 3D view selects and lists them: its zones and the
 * equipment of its dashboard's cards (floorTree.ts). Every reading is the dashboard's own element, by the element's
 * own device and sensor mapping; an element with no mapping has no value, and nothing is made up for it.
 */
import { runState, upsState } from "@/services/dashboard/runStatus";
import { designVrvUnit, type Floor4Live } from "@/services/dashboard/floor4Equipment";
import type { Floor4Layout, Floor4Mapping, Floor4Values } from "@/services/dashboard/floor4";
import type { EquipmentKind, TreeEquipment, TreeParameter } from "@/services/dashboard/floorTree";
import { faultStatus } from "@/services/dashboard/vrv";
import type { Ground } from "./ground";
import { centre, dock, num, onOff, vrvTone, type Item, type Kind, type SystemId, type Vec2 } from "./model";

const KIND: Record<EquipmentKind, Kind> = { meter: "meter", ahu: "ahu", csu: "ahu", ups: "ups", vrv: "vrv", yoga: "yoga", btu: "meter", other: "meter" };
/** The 3D shape of a piece of equipment: from its kind, and for a meter from what its name says it measures. */
function shapeOf(e: TreeEquipment): Item["shape"] {
  if (e.kind === "ahu" || e.kind === "csu" || e.kind === "btu") return e.kind;
  if (e.kind === "ups") return "cabinet";
  if (e.kind === "vrv") return "cassette";
  if (e.kind === "yoga") return "purifier";
  if (/\bd\.?g\b|generator|genset|diesel/i.test(e.label)) return "generator";
  if (e.kind === "meter") return /\b(sdb|ldb|pdb|mdb|db|panel|lt|ht|eb|transformer|incomer|feeder)\b/i.test(e.label) ? "panel" : "meter";
  return "box";
}

/** The text of an element's reading: "" when it is not mapped, "No data" when it is mapped and gave none. */
export function readingText(p: TreeParameter, mapping: Floor4Mapping, values: Floor4Values, digits?: number): string {
  if (!mapping[p.id]) return "";
  const v = values[p.id];
  if (!v || v.value === null) return "No data";
  // A unit with no letter, digit or sign (IOsense keeps "." or "-" for a sensor with no unit) is not shown.
  const unit = /[\p{L}\p{N}%°]/u.test(v.unit) ? v.unit : p.unit;
  return num(v.value, unit, digits ?? (Math.abs(v.value) >= 1000 ? 0 : 2));
}

export const cardSystem = (card: string): SystemId => `sec:${card}`;

export function buildDesignItems(layout: Floor4Layout, values: Floor4Values, mapping: Floor4Mapping, equipment: Floor4Live, ground: Ground): Item[] {
  const items: Item[] = ground.zones.map((z) => {
    const points = z.shape.map(([x, y]) => ground.frame.at(x, y));
    const [t, h] = z.parameters;
    const mapped = z.parameters.filter((p) => mapping[p.id]);
    return {
      key: `zone:f4-${z.id}`,
      kind: "zone",
      system: "zones",
      name: z.name,
      tone: "none",
      state: "",
      // As on the 5th floor, a zone shows its temperature and humidity; a reading that is not mapped is not shown.
      value: mapping[t.id] ? readingText(t, mapping, values, 1) : mapped.length ? "" : "No sensor mapped",
      humidity: mapping[h.id] ? readingText(h, mapping, values, 1) : "",
      at: centre(points),
      placed: true,
      shape: "zone",
      color: z.color,
      points,
      zone: z.id,
      elements: z.parameters.map((p) => p.id),
      mapped: mapped.length > 0,
      info: mapped.map((p): [string, string] => [p.name, readingText(p, mapping, values, 1)]),
    };
  });
  for (const e of ground.tree.equipment) {
    const [first] = e.parameters;
    const reading = first && mapping[first.id] ? (values[first.id]?.value ?? null) : null;
    const set = equipment.equipment[e.id];
    const run = set ? equipment.runs[e.id] : undefined;
    const yoga = equipment.yoga[e.id];
    const on = first && !!mapping[first.id];
    const rows = e.parameters.filter((p) => mapping[p.id]).map((p): [string, string] => [p.name, readingText(p, mapping, values)]);
    let mapped = rows.length > 0;
    let status: Pick<Item, "tone" | "state"> = { tone: "none", state: "" };
    let value = first ? readingText(first, mapping, values) : "";
    const info: [string, string][] = [["On the dashboard", e.cardTitle]];
    if (e.kind === "ahu" || e.kind === "csu") {
      mapped = mapped || !!run;
      const tripped = run?.csu?.trip.state === "TRIP";
      status = tripped ? { tone: "bad", state: "Trip" } : on ? onOff(runState(reading)) : run ? onOff(run.status) : status;
      if (mapped) info.push(["Run status", status.state]);
      if (run) info.push(["Device", run.devID]);
      value = run?.card ? num(run.card.supplyAirC, "°C") : "";
    } else if (e.kind === "ups") {
      if (on) status = reading === null ? onOff(null) : onOff(upsState(reading));
      if (mapped) info.push(["Run status", status.state]);
      value = "";
    } else if (e.kind === "vrv") {
      const unit = designVrvUnit(e.id, e.label, on ? values : {}, equipment.vrv);
      mapped = mapped || !!equipment.vrv[e.id];
      if (mapped) status = vrvTone(unit);
      if (equipment.vrv[e.id]) info.push(["Device", equipment.vrv[e.id].devID], ["Power", unit.power === 1 ? "ON" : unit.power === 0 ? "OFF" : "N/A"]);
      info.push(...rows);
      if (faultStatus(unit.errorCode, unit.faultRule) === "malfunction") info.push(["Fault", "Malfunction"]);
    } else if (e.kind === "yoga" && yoga) {
      mapped = true;
      status = yoga.on === null || yoga.off === null ? status : yoga.on > 0 ? { tone: "good", state: "ON" } : { tone: "off", state: "OFF" };
      info.push(...rows, ["Purifiers ON", String(yoga.on ?? "--")], ["Purifiers OFF", String(yoga.off ?? "--")]);
    } else info.push(...rows);
    for (const p of e.parameters) {
      const source = mapping[p.id];
      if (source?.mode === "sensor" && e.parameters.length === 1 && !info.some(([name]) => name === "Device")) info.push(["Device", `${source.devID} · ${source.sensor}`]);
    }
    const place = ground.places?.[e.id];
    const zone = ground.zones.find((z) => z.id === place?.zone);
    if (zone) info.push(["Zone", zone.name]);
    if (!mapped) info.push(["Status", "Not mapped to a device yet"]);
    const at = place?.at ?? null;
    items.push({
      key: `eq:${e.id}`,
      kind: KIND[e.kind],
      equip: e.kind,
      system: cardSystem(e.card),
      name: e.label,
      ...status,
      value: value === "No data" ? "" : value,
      at: at ?? ([0, 0] as Vec2),
      placed: at !== null,
      shape: shapeOf(e),
      mapped,
      ref: e.id,
      popup: !!set || !!yoga || e.kind === "vrv",
      elements: e.parameters.map((p) => p.id),
      zone: zone?.id ?? null,
      info,
      scale: 0.8,
      ...(place?.how === "named" ? { note: "Drawn in the room its name gives; its exact spot is not on the plan." } : {}),
    });
  }
  const unplaced = items.filter((i) => !i.placed);
  unplaced.forEach((u, i) => (u.at = dock(i, unplaced.length, ground.dockZ)));
  return items;
}
