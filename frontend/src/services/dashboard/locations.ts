import { FLOOR_LEVELS, type FloorRecord } from "./floors";

/**
 * The locations (buildings) of the BMS. Plain data, read by the pages and the server.
 *
 * All locations belong to the same IOsense account. Gurgaon is the first building: its 4th and 5th
 * floor are built in, and the floors that were added before the locations came belong to it.
 * Every other location has added floors only. A floor belongs to one location and is never shown
 * in another; nothing of a floor (picture, zones, equipment, device mapping) is shared between
 * locations.
 */
export interface LocationInfo {
  /** The location's part of the address: /gurgaon, /mumbai, /bangalore. */
  id: string;
  name: string;
  /** The levels of the building an added floor may take. */
  levels: number[];
  /** True for the building whose 4th and 5th floor are built-in pages. */
  builtIn: boolean;
}

export const HOME_LOCATION = "gurgaon";

export const LOCATIONS: LocationInfo[] = [
  { id: HOME_LOCATION, name: "Gurgaon", levels: FLOOR_LEVELS, builtIn: true },
  { id: "mumbai", name: "Mumbai", levels: [1], builtIn: false },
  { id: "bangalore", name: "Bangalore", levels: [1, 2, 3], builtIn: false },
];

export const findLocation = (id: unknown): LocationInfo | undefined => (typeof id === "string" ? LOCATIONS.find((l) => l.id === id) : undefined);
export const homeLocation = (): LocationInfo => LOCATIONS[0];

/** The location a floor belongs to: a floor saved before the locations came is Gurgaon's. */
export const locationOf = (floor: Pick<FloorRecord, "location">): string => (findLocation(floor.location) ? (floor.location as string) : HOME_LOCATION);
export const floorsOf = <T extends Pick<FloorRecord, "location">>(floors: T[], location: string): T[] => floors.filter((f) => locationOf(f) === location);

/** A location's first page, its 3D page, and the page of one of its floors. */
export const locationHref = (location: string) => `/${location}`;
export const location3dHref = (location: string) => (location === HOME_LOCATION ? "/test" : `/test?location=${location}`);

/** The built-in floors of Gurgaon, as the keys their settings and access are kept under. */
export const BUILT_IN_FLOORS = [
  { key: "4", number: 4, name: "4th Floor" },
  { key: "5", number: 5, name: "5th Floor" },
];
