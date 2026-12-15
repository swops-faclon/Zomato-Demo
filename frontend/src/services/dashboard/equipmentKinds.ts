import { itemName, type DesignSection, type FloorDesign } from "./design";

/**
 * The types of equipment the locations page counts (AHU, CSU, VRV, …), named from what each floor keeps: the
 * category or name of an item of its lists, or the title of a card of its uploaded design. Client-safe.
 * Water (flow meters, totalisers) and the cards of an uploaded design that are no equipment (Average Temperature,
 * Fire Alarm, Peak Demand…) are not counted: the user's rule.
 */

/** How many of each type: { AHU: 9, VRV: 22, … }. */
export type EquipmentKinds = Record<string, number>;

/** The usual types, in the order the page lists them; any other type follows, the most numerous first. */
export const EQUIPMENT_KIND_ORDER = ["AHU", "CSU", "VRV", "BTU meter", "Energy meter", "UPS", "Air purifier"] as const;

/** Water: flow meters and totalisers, not counted as equipment. */
const WATER = /water|flow|totali[sz]er/i;

/** The type of an item, from its category, name or card title; null when none of the usual types matches (water included). */
export function knownKind(text: string): string | null {
  const t = text.toLowerCase();
  if (/\bcsu\b/.test(t)) return "CSU";
  if (/\bahu\b/.test(t)) return "AHU";
  if (/\bvr[vf]\b/.test(t)) return "VRV";
  if (/\bbtu\b/.test(t)) return "BTU meter";
  if (/\bups\b/.test(t)) return "UPS";
  if (/yoga|purifier/.test(t)) return "Air purifier";
  if (WATER.test(t)) return null;
  if (/energy|\beb\b|\bdg\b|consumption|kwh|\bmeter/.test(t)) return "Energy meter";
  return null;
}

/** The type of an item: a usual one, or else the text itself (an extra's own category, a card's title). */
export function equipmentKind(text: string): string {
  const own = text.replace(/\s+/g, " ").trim().slice(0, 40);
  return knownKind(own) ?? (own ? own[0].toUpperCase() + own.slice(1) : "Other");
}

/**
 * The equipment of a floor drawn from its uploaded design, by type. Only equipment is counted: a tile of a card
 * by its own name or else the card's title (AHU 1 in "AHU", "AHU Status"); every tile of an energy card is an
 * energy meter; a card of readings is one item, typed by its title or else its readings (a "BTU" card of Flow
 * Rate, Volume… is a BTU meter; a card of Flow Rate and Totaliser is water). A card of no equipment type (Average
 * Temperature, Fire Alarm, Peak Demand, water) is left out.
 */
export function designKinds(design: FloorDesign): EquipmentKinds {
  const kinds: EquipmentKinds = {};
  for (const s of design.sections) {
    if (s.kind === "energy") {
      if (!WATER.test(s.title)) addKind(kinds, "Energy meter", metersOf(s));
    } else if (s.kind === "fields") {
      // A BTU meter reads a flow too; any other card of water readings (Flow Rate, Totaliser) is water, whatever
      // its title ("AHU No.3": the water meter at an AHU).
      const title = knownKind(s.title);
      const readings = s.items.map((i) => i.label).join(" ");
      const kind = WATER.test(s.title) ? null : title === "BTU meter" ? title : WATER.test(readings) ? null : title ?? knownKind(readings);
      if (kind) addKind(kinds, kind);
    } else {
      for (const item of s.items) {
        const kind = knownKind(item.label) ?? knownKind(s.title);
        if (kind) addKind(kinds, kind);
      }
    }
  }
  return kinds;
}

/**
 * The meters of an energy card: every tile, but in a card that has its own totals (a table of meters, one figure) the
 * rows of the table, once each, and never a total.
 */
function metersOf(s: DesignSection): number {
  if (!s.noTotal) return s.items.length;
  const rows = new Set(s.items.flatMap((i) => (i.group ? [i.group] : [])));
  const names = rows.size ? [...rows] : s.items.length > 1 ? s.items.map(itemName) : [];
  return names.filter((n) => !/\btotal\b/i.test(n)).length;
}

/** Adds `count` items of `kind`. */
export function addKind(kinds: EquipmentKinds, kind: string, count = 1): EquipmentKinds {
  if (count > 0) kinds[kind] = (kinds[kind] ?? 0) + count;
  return kinds;
}

/** The sum of several counts by type. */
export function sumKinds(all: EquipmentKinds[]): EquipmentKinds {
  const total: EquipmentKinds = {};
  for (const kinds of all) for (const [kind, count] of Object.entries(kinds)) addKind(total, kind, count);
  return total;
}

/** The types in the page's order: the usual ones first, then the others, the most numerous first. */
export function orderedKinds(kinds: EquipmentKinds): [kind: string, count: number][] {
  const rank = (k: string) => {
    const i = (EQUIPMENT_KIND_ORDER as readonly string[]).indexOf(k);
    return i < 0 ? EQUIPMENT_KIND_ORDER.length : i;
  };
  return Object.entries(kinds)
    .filter(([, n]) => n > 0)
    .sort(([a, n], [b, m]) => rank(a) - rank(b) || m - n || a.localeCompare(b));
}
