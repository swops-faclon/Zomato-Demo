/**
 * The types of equipment the locations page counts (AHU, CSU, VRV, …), named from what each floor keeps: the
 * category or name of an item of its lists, or the title of a card of its uploaded design. Client-safe.
 */

/** How many of each type: { AHU: 9, VRV: 22, … }. */
export type EquipmentKinds = Record<string, number>;

/** The usual types, in the order the page lists them; any other type follows, the most numerous first. */
export const EQUIPMENT_KIND_ORDER = ["AHU", "CSU", "VRV", "BTU meter", "Energy meter", "UPS", "Air purifier", "Water meter"] as const;

/** The type of an item, from its category, name or card title; null when none of the usual types matches. */
export function knownKind(text: string): string | null {
  const t = text.toLowerCase();
  if (/\bcsu\b/.test(t)) return "CSU";
  if (/\bahu\b/.test(t)) return "AHU";
  if (/\bvr[vf]\b/.test(t)) return "VRV";
  if (/\bbtu\b/.test(t)) return "BTU meter";
  if (/\bups\b/.test(t)) return "UPS";
  if (/yoga|purifier/.test(t)) return "Air purifier";
  if (/water|flow|totali[sz]er/.test(t)) return "Water meter";
  if (/energy|\beb\b|\bdg\b|consumption|kwh|\bmeter/.test(t)) return "Energy meter";
  return null;
}

/** The type of an item: a usual one, or else the text itself (an extra's own category, a card's title). */
export function equipmentKind(text: string): string {
  const own = text.replace(/\s+/g, " ").trim().slice(0, 40);
  return knownKind(own) ?? (own ? own[0].toUpperCase() + own.slice(1) : "Other");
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
