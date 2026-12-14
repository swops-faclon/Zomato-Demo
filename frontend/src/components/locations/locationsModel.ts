import { orderedKinds, type EquipmentKinds } from "@/services/dashboard/equipmentKinds";
import type { FloorOverview, LocationOverview } from "@/services/dashboard/locationOverview";

/**
 * What the locations page works out from the locations this login may see: the state of each floor of each
 * building, what needs attention, the colour of each type of equipment and which cards a search keeps.
 * Everything follows the data: a building with more floors gets more floors in every drawing, a new location
 * a new building, card and line. Client-safe, no reading of its own.
 */

/** live: a dashboard with devices. warn: a dashboard, no device. none: no dashboard. dashboard: a dashboard, counts unknown (signed out of IOsense). */
export type FloorState = "live" | "warn" | "none" | "dashboard";

export interface Level {
  level: number;
  floor?: FloorOverview;
  state: FloorState;
}

/** The floor the person picked in the Portfolio drawing or on a card: the top cards show it. */
export interface Selection {
  location: string;
  floor: string;
}

export function floorState(floor: FloorOverview | undefined, signedIn: boolean): FloorState {
  if (!floor) return "none";
  if (!signedIn) return "dashboard";
  return floor.devices > 0 ? "live" : "warn";
}

/** The colour of a floor's state in the floor blocks and meters (the Portfolio drawing shades the same hues). */
export const STATE_COLOR: Record<FloorState, string> = { live: "#0aac23", warn: "#fbb315", dashboard: "#6d8bff", none: "#1C2843" };
export const STATE_TEXT: Record<FloorState, string> = { live: "Live", warn: "Dashboard, no device", dashboard: "Dashboard", none: "No dashboard" };

/** What a floor is, in words: "Live · 30 devices", "Dashboard, no device", "No dashboard". */
export function stateWords(level: Pick<Level, "state" | "floor">): string {
  return level.state === "live" && level.floor ? `Live · ${plural(level.floor.devices, "device")}` : STATE_TEXT[level.state];
}

/** The building's floors in the drawings, as many as it has (`storeys`). */
export const storeysOf = (location: LocationOverview) => Math.max(location.storeys, 1);

/** Every level of the building, the ground floor first, with its floor (if it has a dashboard) and its state. */
export function levelsOf(location: LocationOverview, signedIn: boolean): Level[] {
  const byLevel = new Map(location.floors.map((f) => [f.number, f]));
  const top = Math.max(storeysOf(location), ...location.floors.map((f) => f.number));
  return Array.from({ length: top }, (_, i) => {
    const floor = byLevel.get(i + 1);
    return { level: i + 1, floor, state: floorState(floor, signedIn) };
  });
}

export type LocationStatus = "live" | "nodevice" | "empty";
export const locationStatus = (l: LocationOverview): LocationStatus => (l.floors.length === 0 ? "empty" : l.devices > 0 ? "live" : "nodevice");

/** Floors that have devices. */
export const liveFloors = (l: LocationOverview) => l.floors.filter((f) => f.devices > 0).length;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The selected floor and its location, or null when nothing (or something no longer listed) is selected. */
export function selected(locations: LocationOverview[], selection: Selection | null): { location: LocationOverview; floor: FloorOverview } | null {
  if (!selection) return null;
  const location = locations.find((l) => l.id === selection.location);
  const floor = location?.floors.find((f) => f.key === selection.floor);
  return location && floor ? { location, floor } : null;
}

export const floorLabel = (location: LocationOverview, floor: FloorOverview) => `${location.name} · ${floor.name}`;

/* ---- Needs attention ---- */

export interface AttentionItem {
  id: string;
  /** device: floors with a dashboard and no device. dashboard: floors with no dashboard, or a location with no floor. */
  kind: "device" | "dashboard";
  location: string;
  title: string;
  note: string;
  action?: { label: string; href: string };
}

/**
 * What to do before every floor is live: the floors whose dashboard has no device (known only when signed in to
 * IOsense), then a location with no floor, then the floors with no dashboard (only the master user adds floors).
 */
export function attentionItems(locations: LocationOverview[], signedIn: boolean, edit: boolean): AttentionItem[] {
  const device: AttentionItem[] = [];
  const dashboard: AttentionItem[] = [];
  for (const l of locations) {
    if (l.floors.length === 0) {
      dashboard.push({
        id: `setup-${l.id}`,
        kind: "dashboard",
        location: l.id,
        title: `${l.name}: no floor yet`,
        note: "Set the location up with its first floor.",
        action: l.dashboard ? { label: "Set up", href: l.href } : undefined,
      });
      continue;
    }
    if (signedIn) {
      const idle = l.floors.filter((f) => f.devices === 0).sort((a, b) => a.number - b.number);
      if (idle.length) {
        const others = l.floors.length - idle.length;
        device.push({
          id: `device-${l.id}`,
          kind: "device",
          location: l.id,
          title: idle.length === 1 ? `${l.name} · ${idle[0].name}: no device` : `${l.name}: no device on ${idle.length} floors`,
          note: others ? `${others === 1 ? "1 other floor is" : `${others} other floors are`} live.` : idle.length === 1 ? "Its dashboard shows no live data yet." : "Their dashboards show no live data yet.",
          action: l.dashboard ? { label: edit ? "Map devices" : "Open floor", href: idle[0].href } : undefined,
        });
      }
    }
    const without = storeysOf(l) - l.floors.length;
    if (edit && without > 0 && l.free > 0) {
      dashboard.push({
        id: `dashboard-${l.id}`,
        kind: "dashboard",
        location: l.id,
        title: `${l.name}: ${without} of ${storeysOf(l)} floors have no dashboard`,
        note: "Add a floor and upload its layout.",
        action: { label: "Add floor", href: l.href },
      });
    }
  }
  return [...device, ...dashboard];
}

/* ---- Equipment colours ---- */

/**
 * One colour for each usual type, always the same whatever is shown (checked for colour-blind separation and
 * contrast on the dark cards); any other type is counted under Other, in grey.
 */
export const KIND_COLOR: Record<string, string> = {
  AHU: "#338ced",
  CSU: "#e76624",
  VRV: "#00a888",
  "BTU meter": "#d28e05",
  "Energy meter": "#e24d8b",
  UPS: "#0aac23",
  "Air purifier": "#9887ef",
};
export const OTHER_KIND = "Other";
export const OTHER_COLOR = "#8b97ab";

export interface KindShare {
  kind: string;
  count: number;
  color: string;
  /** The types counted under Other, with their counts. */
  parts?: [string, number][];
}

/** The types in the page's order, each with its colour; the unusual ones together under Other, last. */
export function kindShares(kinds: EquipmentKinds): KindShare[] {
  const shares: KindShare[] = [];
  const other: [string, number][] = [];
  for (const [kind, count] of orderedKinds(kinds)) {
    if (Object.hasOwn(KIND_COLOR, kind)) shares.push({ kind, count, color: KIND_COLOR[kind] });
    else other.push([kind, count]);
  }
  if (other.length) shares.push({ kind: OTHER_KIND, count: other.reduce((n, [, c]) => n + c, 0), color: OTHER_COLOR, parts: other });
  return shares;
}

/* ---- Search and filter ---- */

export type StatusFilter = "all" | "live" | "nodevice";

/** The locations a search (a location's name or one of its floors') and the status filter keep. */
export function visibleLocations(locations: LocationOverview[], query: string, filter: StatusFilter): LocationOverview[] {
  const q = query.trim().toLowerCase();
  return locations.filter(
    (l) =>
      (filter === "all" || (filter === "live" ? l.devices > 0 : l.devices === 0)) &&
      (!q || l.name.toLowerCase().includes(q) || l.floors.some((f) => f.name.toLowerCase().includes(q))),
  );
}

/* ---- Portfolio drawing ---- */

/**
 * The height of one floor in the Portfolio drawing: 24 px up to ten floors; a taller building makes every floor
 * thinner, so the tallest building still fits (6 px at the least, 50 floors).
 */
export const floorHeightFor = (maxStoreys: number) => Math.max(6, Math.min(24, Math.floor(252 / Math.max(1, maxStoreys))));
