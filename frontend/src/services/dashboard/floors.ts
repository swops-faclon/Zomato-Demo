/**
 * Floors added from the main dashboard (the + button). Plain data, read by the pages and the server.
 *
 * An added floor uses the same dashboard, editors and 3D view as the 4th floor (one common set of
 * functions), with a configuration of its own: its picture, zones, lists of elements, device and
 * sensor mapping and pop-up settings are saved apart from every other floor's, and it starts with
 * none of another floor's. Nothing of a new floor is mapped until a user maps it.
 */
export interface FloorRecord {
  /** Never changes, also when the floor is renamed. */
  id: string;
  /** The floor's level in the building of the 3D page. */
  number: number;
  name: string;
  /** The location (building) the floor belongs to; left out, Gurgaon (locations.ts). */
  location?: string;
}

export const FLOOR_NAME_MAX = 30;
export const FLOOR_ID = /^fl[a-f0-9]{10}$/;

/** Where an added floor's data is read and saved; the 4th floor keeps its own address. */
export const floorApi = (floor: Pick<FloorRecord, "id"> | null | undefined) => (floor ? `/api/floors/${floor.id}` : "/api/floor4");
/** The page of an added floor, in its own location. */
export const floorHref = (floor: Pick<FloorRecord, "id" | "location">) => `/${floor.location || "gurgaon"}?floor=${floor.id}`;

/** A floor's configuration is kept under this key: the organisation, then the floor. */
const MARK = "::floor:";
export const floorKey = (organisation: string, floorId: string) => `${organisation}${MARK}${floorId}`;
/** The floor id of such a key; null for the 4th floor's own key (the organisation alone). */
export const floorOfKey = (key: string | undefined): string | null => {
  const at = key?.lastIndexOf(MARK) ?? -1;
  return key && at >= 0 ? key.slice(at + MARK.length) : null;
};
/** The organisation of such a key. */
export const organisationOfKey = (key: string): string => {
  const at = key.lastIndexOf(MARK);
  return at >= 0 ? key.slice(0, at) : key;
};

/** The level a name asks for ("6th Floor" asks for 6), when it names one. */
export const levelInName = (name: string): number | null => {
  const found = name.match(/\d+/);
  return found ? Number(found[0]) : null;
};
