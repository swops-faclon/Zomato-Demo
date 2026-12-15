import type { FloorRecord } from "./floors";

/**
 * The locations (buildings) of the BMS. Plain data, read by the pages and the server.
 *
 * Gurgaon, Mumbai and Bangalore are the locations every organisation starts with. The master user
 * can add a location and change a location's name, its number of floors and its picture on the
 * locations page; those changes are kept for the organisation (locationStore.ts, server only) and
 * reach the pages as LocationInfo. A location's id (its address: /gurgaon) never changes, also
 * when it is renamed, so its floors, grants and links stay.
 *
 * Gurgaon is the first building: its 4th and 5th floor are built in, and the floors that were
 * added before the locations came belong to it. Every other location has added floors only. A
 * floor belongs to one location and is never shown in another; nothing of a floor (picture,
 * zones, equipment, device mapping) is shared between locations.
 */
export interface LocationInfo {
  /** The location's part of the address: /gurgaon, /mumbai, /bangalore. */
  id: string;
  name: string;
  /** How many floors (levels) the building has, the ground floor counted. */
  storeys: number;
  /** The levels of the building an added floor may take. */
  levels: number[];
  /** True for the building whose 4th and 5th floor are built-in pages. */
  builtIn: boolean;
  /** The address of the location's picture, or null for none. */
  image: string | null;
}

export const HOME_LOCATION = "gurgaon";

/** A location's id: lower-case letters, digits and single dashes, as it stands in the address. */
export const LOCATION_ID = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
export const LOCATION_NAME_MAX = 40;
/** The most floors a building may have, the ground floor counted. */
export const STOREYS_MAX = 50;
/** Gurgaon has its reception on level 1 and the built-in 4th and 5th floor, so at least 5 levels. */
export const HOME_STOREYS_MIN = 5;
/** The building drawing on a location's card shows this many floors; a taller building scrolls. */
export const CARD_STOREYS_SHOWN = 10;
/** A location's picture: PNG, JPG or WebP, up to 5 MB. */
export const LOCATION_IMAGE_MAX = 5 * 1024 * 1024;

/**
 * The levels an added floor may take in a building of `storeys` floors. In Gurgaon level 1 is the
 * reception and levels 4 and 5 are the built-in floors; in another location every level is free.
 */
export function levelsOf(id: string, storeys: number): number[] {
  const all = Array.from({ length: Math.max(0, Math.floor(storeys)) }, (_, i) => i + 1);
  return id === HOME_LOCATION ? all.filter((n) => n !== 1 && n !== 4 && n !== 5) : all;
}

const start = (id: string, name: string, storeys: number): LocationInfo => ({ id, name, storeys, levels: levelsOf(id, storeys), builtIn: id === HOME_LOCATION, image: null });

/** The locations every organisation starts with, before anything is changed. */
export const DEFAULT_LOCATIONS: LocationInfo[] = [start(HOME_LOCATION, "Gurgaon", 9), start("mumbai", "Mumbai", 1), start("bangalore", "Bangalore", 3)];

export const homeLocation = (): LocationInfo => DEFAULT_LOCATIONS[0];
/** A location of the list given, by its id. */
export const locationIn = (list: LocationInfo[], id: unknown): LocationInfo | undefined => (typeof id === "string" ? list.find((l) => l.id === id) : undefined);

/** The location a floor belongs to: a floor saved before the locations came (no location) is Gurgaon's. */
export const locationOf = (floor: Pick<FloorRecord, "location">): string => (typeof floor.location === "string" && LOCATION_ID.test(floor.location) ? floor.location : HOME_LOCATION);
export const floorsOf = <T extends Pick<FloorRecord, "location">>(floors: T[], location: string): T[] => floors.filter((f) => locationOf(f) === location);

/** A location's first page, its 3D page, and the page of one of its floors. */
export const locationHref = (location: string) => `/${location}`;
export const location3dHref = (location: string) => (location === HOME_LOCATION ? "/test" : `/test?location=${location}`);

/** The built-in floors of Gurgaon, as the keys their settings and access are kept under. */
export const BUILT_IN_FLOORS = [
  { key: "4", number: 4, name: "4th Floor" },
  { key: "5", number: 5, name: "5th Floor" },
];

/**
 * Whether a floor of this location has the name already (capital and small letters are the same). A name is its own
 * within its location: another location can use it again, "4th Floor" and "5th Floor" too, which only Gurgaon has built in.
 */
export const floorNameTaken = (name: string, location: Pick<LocationInfo, "builtIn">, floors: Pick<FloorRecord, "name">[]): boolean =>
  [...(location.builtIn ? BUILT_IN_FLOORS : []), ...floors].some((f) => f.name.toLowerCase() === name.toLowerCase());
