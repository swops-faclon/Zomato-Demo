/**
 * The equipment of a floor while EDIT FLOOR LAYOUT is open: what it is called, what kind it is,
 * where it stands on the plan and which zone it is in. Layout information only: no device,
 * sensor or mapping is part of it.
 */
import { FLOOR4_EXTRA_MAX, FLOOR4_GROUPS, FLOOR4_PLAN_VIEW as VIEW, floor4Custom, floor4EquipmentList, type Floor4Custom, type Floor4Group, type Floor4Layout, type Floor4Place } from "@/services/dashboard/floor4";

export type EquipGroup = Exclude<Floor4Group, "kpis"> | "extras";

export interface EquipDraft {
  key: string;
  /** Empty for a piece of a dashboard card that was added in this window (the server gives its id). */
  id: string;
  group: EquipGroup;
  label: string;
  /** Other equipment only: its own category. */
  category: string;
  /** Where it stands on the plan; null when it is not placed. */
  x: number | null;
  y: number | null;
  /** The key of the zone draft it is in; empty for none. */
  zone: string;
  /** Read from the picture and not certain: the user checks it. */
  review?: boolean;
}

/** The kinds of equipment the window can add, with the colour and letters of their marker on the plan. */
export const EQUIP_KINDS: { group: EquipGroup; name: string; short: string; color: string; max: number }[] = [
  { group: "energyRows", name: "Energy source (EB / DG)", short: "E", color: "#B07703", max: FLOOR4_GROUPS.find((g) => g.key === "energyRows")!.max },
  { group: "btuMeters", name: "BTU meter", short: "B", color: "#0E8C9A", max: FLOOR4_GROUPS.find((g) => g.key === "btuMeters")!.max },
  { group: "ahuCsu", name: "AHU / CSU", short: "A", color: "#1A76F9", max: FLOOR4_GROUPS.find((g) => g.key === "ahuCsu")!.max },
  { group: "vrv", name: "VRV", short: "V", color: "#8501EB", max: FLOOR4_GROUPS.find((g) => g.key === "vrv")!.max },
  { group: "yoga", name: "Yoga Air Purifier", short: "Y", color: "#0A8A26", max: FLOOR4_GROUPS.find((g) => g.key === "yoga")!.max },
  { group: "extras", name: "Other equipment", short: "O", color: "#40566D", max: FLOOR4_EXTRA_MAX },
];
export const equipKind = (group: string) => EQUIP_KINDS.find((k) => k.group === group) ?? EQUIP_KINDS[EQUIP_KINDS.length - 1];

/** A new id for a piece of other equipment (the server keeps an id of this form). */
export const extraId = () => `extra-${Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(16).padStart(2, "0")).join("")}`;

/** A place kept inside the drawing. */
export const onPlan = (x: number, y: number) => ({ x: Math.round(Math.min(VIEW.x + VIEW.width, Math.max(VIEW.x, x))), y: Math.round(Math.min(VIEW.y + VIEW.height, Math.max(VIEW.y, y))) });

/** The equipment of a saved layout, as drafts. The zone of a draft is the zone's id (a saved zone's draft key is its id). */
export const equipDraftsOf = (layout: Floor4Layout): EquipDraft[] =>
  floor4EquipmentList(layout).map((e) => {
    const place: Floor4Place | undefined = layout.places[e.id];
    return { key: e.id, id: e.id, group: e.group as EquipGroup, label: e.label, category: e.group === "extras" ? e.category : "", x: place?.x ?? null, y: place?.y ?? null, zone: place?.zone ?? "" };
  });

/** The lists of the dashboard cards with the drafts' equipment; the headline cards stay as they are. */
export function listsOf(layout: Floor4Layout, drafts: EquipDraft[]): Floor4Custom {
  const lists = floor4Custom(layout);
  for (const group of ["energyRows", "btuMeters", "ahuCsu", "vrv", "yoga"] as const) lists[group] = drafts.filter((d) => d.group === group).map((d) => ({ ...(d.id ? { id: d.id } : {}), label: d.label.trim() }) as Floor4Custom[typeof group][number]);
  return lists;
}

/** True when the drafts changed a dashboard card's list (a piece added, renamed or taken away). */
export const listsChanged = (layout: Floor4Layout, drafts: EquipDraft[]) => JSON.stringify(listsOf(layout, drafts)) !== JSON.stringify(floor4Custom(layout));

/** The equipment of a layout by kind, for a summary: no id of any sort. */
export function equipmentSummary(layout: Floor4Layout) {
  const zoneName = (id: string | undefined) => layout.zones.find((z) => z.id === id)?.title ?? "";
  const list = floor4EquipmentList(layout).map((e) => ({ label: e.label, category: e.category, placed: !!layout.places[e.id], zone: zoneName(layout.places[e.id]?.zone) }));
  const categories: { category: string; items: typeof list }[] = [];
  for (const item of list) {
    const found = categories.find((c) => c.category === item.category);
    if (found) found.items.push(item);
    else categories.push({ category: item.category, items: [item] });
  }
  return { total: list.length, categories };
}
