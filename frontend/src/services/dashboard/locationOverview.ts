import "server-only";
import type { Viewer } from "@/security/viewer";
import { can, opens, seesAny } from "@/security/viewer";
import { everyonesAccess } from "@/security/subUsers";
import { grantOf } from "@/security/grants";
import { addKind, equipmentKind, knownKind, sumKinds, type EquipmentKinds } from "./equipmentKinds";
import { floor4EquipmentList, type Floor4Layout } from "./floor4";
import { readFloor4Equipment } from "./floor4EquipmentStore";
import { readFloor4Layout } from "./floor4Layout";
import { readFloor4Mapping } from "./floor4Mapping";
import { floor5ConfigFor } from "./floor5Store";
import { readFloorSettings } from "./floorSettingsStore";
import { readFloors } from "./floorStore";
import { floorHref, floorKey } from "./floors";
import { readLocations } from "./locationStore";
import { BUILT_IN_FLOORS, floorsOf, HOME_STOREYS_MIN, location3dHref, locationHref } from "./locations";

/**
 * What the locations page and the Administration page show of each location and floor: names,
 * and counts taken from what is saved for the floor (its equipment lists and its device mapping).
 * Nothing is asked of IOsense and no device id leaves the server: only how many there are.
 */
export interface FloorOverview {
  /** "4", "5" or the id of an added floor. */
  key: string;
  name: string;
  number: number;
  href: string;
  /** Different IOsense devices mapped on the floor. */
  devices: number;
  /** Equipment in the floor's lists. */
  equipment: number;
  /** The equipment by type (AHU, CSU, VRV, …): the counts add up to `equipment`. */
  kinds: EquipmentKinds;
  zones: number;
  /** Sub-users who may see the floor (the Administration page only). */
  subUsers?: number;
}
export interface LocationOverview {
  id: string;
  name: string;
  href: string;
  href3d: string;
  /** The levels of the building, for its drawing. */
  storeys: number;
  /** The fewest floors the building may be changed to: the highest level that has a floor (Gurgaon: 5 at least). */
  minStoreys: number;
  /** The address of the location's picture, or null for none. */
  image: string | null;
  builtIn: boolean;
  floors: FloorOverview[];
  devices: number;
  equipment: number;
  /** The equipment of the floors the viewer may see, by type, and their zones. */
  kinds: EquipmentKinds;
  zones: number;
  /** The viewer may open the location's dashboards / its 3D view (a sub-user is given each one by one). */
  dashboard: boolean;
  threeD: boolean;
  /** Free levels a floor can still be added on. */
  free: number;
  subUsers?: number;
}

/** Every device id named anywhere in a saved configuration. */
function devicesIn(value: unknown, found: Set<string>, key = ""): Set<string> {
  if (typeof value === "string") {
    if (value && (key === "devID" || key === "CLIMATE_DEVICES" || key === "LEAK_DEVICES")) found.add(value);
  } else if (Array.isArray(value)) {
    for (const item of value) devicesIn(item, found, key);
  } else if (typeof value === "object" && value !== null) {
    // The values of a list of devices by zone are device ids themselves.
    for (const [k, v] of Object.entries(value)) devicesIn(v, found, key === "CLIMATE_DEVICES" || key === "LEAK_DEVICES" ? key : k);
  }
  return found;
}

/** The device ids saved for a floor of the 4th floor's kind (its mapping and its equipment). */
const layoutDevices = (store: string) => devicesIn(readFloor4Equipment(store), devicesIn(readFloor4Mapping(store), new Set<string>()));

/**
 * The equipment of a floor of the 4th floor's kind, by type. A floor drawn from its design: a card of readings
 * (Flow Rate, Totaliser…) is one item, typed by its readings or its title; every tile of another card is one,
 * typed by its own name or else the card's title (an energy card's tiles are energy meters).
 */
function layoutKinds(layout: Floor4Layout): EquipmentKinds {
  const kinds: EquipmentKinds = {};
  const { design } = layout;
  if (!design) {
    for (const item of floor4EquipmentList(layout)) addKind(kinds, equipmentKind(item.category));
    return kinds;
  }
  for (const s of design.sections) {
    if (s.kind === "fields") addKind(kinds, knownKind(s.items.map((i) => i.label).join(" ")) ?? equipmentKind(s.title));
    else if (s.kind === "energy") addKind(kinds, "Energy meter", s.items.length);
    else for (const item of s.items) addKind(kinds, knownKind(item.label) ?? equipmentKind(s.title));
  }
  return kinds;
}

const total = (kinds: EquipmentKinds) => Object.values(kinds).reduce((n, c) => n + c, 0);

function layoutFloor(organisation: string, key: string, name: string, number: number, href: string): FloorOverview {
  const store = key === "4" ? organisation : floorKey(organisation, key);
  const layout = readFloor4Layout(store);
  const devices = layoutDevices(store);
  // A floor drawn from its design: its tiles are its equipment and the names on its plan its zones.
  const kinds = layoutKinds(layout);
  return { key, name, number, href, devices: devices.size, equipment: total(kinds), kinds, zones: layout.design ? layout.design.areas.length : layout.zones.length };
}

function fifthFloor(organisation: string): FloorOverview {
  const config = floor5ConfigFor(organisation);
  const kinds: EquipmentKinds = {};
  addKind(kinds, "Energy meter", config.ENERGY_METERS.length);
  addKind(kinds, "BTU meter", config.BTU_METERS.length);
  addKind(kinds, "VRV", config.VRV_UNITS.length);
  addKind(kinds, "Air purifier", config.YOGA_LOCATIONS.length);
  // The run-status units are the floor's AHUs and CSUs, named so.
  for (const unit of config.RUN_STATUS_UNITS) addKind(kinds, knownKind(unit.label) === "CSU" ? "CSU" : "AHU");
  addKind(kinds, "UPS", config.UPS_UNITS.length);
  return { key: "5", name: "5th Floor", number: 5, href: locationHref("gurgaon"), devices: devicesIn(config, new Set<string>()).size, equipment: total(kinds), kinds, zones: Object.keys(config.CLIMATE_DEVICES).length };
}

/**
 * The locations as the viewer may see them: a sub-user gets only the locations and floors they
 * were given. Signed out (no organisation), the locations are listed with no floor of an
 * organisation and no count. `withSubUsers` adds how many sub-users may see each floor (the master user's page).
 */
export function locationsOverview(organisation: string | undefined, viewer: Viewer, withSubUsers = false): LocationOverview[] {
  const added = readFloors(organisation);
  // Everybody who may be given access: their IOsense role's access, or their own.
  const subs = withSubUsers ? everyonesAccess(organisation).filter((u) => !u.suspended) : [];
  return readLocations(organisation).filter((location) => seesAny(viewer, location.id)).map((location) => {
    const floors: FloorOverview[] = [];
    if (location.builtIn) {
      for (const built of BUILT_IN_FLOORS) {
        if (organisation && readFloorSettings(organisation, built.key).dashboardDeleted) continue;
        if (!organisation) floors.push({ key: built.key, name: built.name, number: built.number, href: built.key === "4" ? `${locationHref(location.id)}?floor=4` : locationHref(location.id), devices: 0, equipment: 0, kinds: {}, zones: 0 });
        else floors.push(built.key === "5" ? fifthFloor(organisation) : layoutFloor(organisation, "4", built.name, 4, `${locationHref(location.id)}?floor=4`));
      }
    }
    if (organisation) for (const floor of floorsOf(added, location.id)) floors.push(layoutFloor(organisation, floor.id, floor.name, floor.number, floorHref(floor)));
    const seen = floors.filter((f) => can(viewer, location.id, f.key, "view")).sort((a, b) => a.number - b.number);
    if (withSubUsers) for (const f of seen) f.subUsers = subs.filter((u) => grantOf(u.access, location.id, f.key).view).length;
    return {
      id: location.id,
      name: location.name,
      href: locationHref(location.id),
      href3d: location3dHref(location.id),
      storeys: location.storeys,
      minStoreys: Math.max(location.builtIn ? HOME_STOREYS_MIN : 1, ...floorsOf(added, location.id).map((f) => f.number)),
      image: location.image,
      builtIn: location.builtIn,
      dashboard: opens(viewer, location.id, "dashboard"),
      threeD: opens(viewer, location.id, "threeD"),
      floors: seen,
      devices: seen.reduce((n, f) => n + f.devices, 0),
      equipment: seen.reduce((n, f) => n + f.equipment, 0),
      kinds: sumKinds(seen.map((f) => f.kinds)),
      zones: seen.reduce((n, f) => n + f.zones, 0),
      free: location.levels.length - floorsOf(added, location.id).length,
      ...(withSubUsers ? { subUsers: subs.filter((u) => seen.some((f) => grantOf(u.access, location.id, f.key).view)).length } : {}),
    };
  });
}

/**
 * The device ids saved in this application for each location of an organisation (every floor that
 * still has a dashboard). The master user's account check compares them with the account's own devices.
 */
export function mappedDevicesByLocation(organisation: string): Record<string, string[]> {
  const added = readFloors(organisation);
  const result: Record<string, string[]> = {};
  for (const location of readLocations(organisation)) {
    const ids = new Set<string>();
    if (location.builtIn) {
      for (const built of BUILT_IN_FLOORS) {
        if (readFloorSettings(organisation, built.key).dashboardDeleted) continue;
        for (const id of built.key === "5" ? devicesIn(floor5ConfigFor(organisation), new Set<string>()) : layoutDevices(organisation)) ids.add(id);
      }
    }
    for (const floor of floorsOf(added, location.id)) for (const id of layoutDevices(floorKey(organisation, floor.id))) ids.add(id);
    result[location.id] = [...ids].sort();
  }
  return result;
}
