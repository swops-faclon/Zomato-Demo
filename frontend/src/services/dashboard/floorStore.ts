import "server-only";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { forgetFloor4Equipment } from "./floor4EquipmentStore";
import { forgetFloor4Layout, LayoutError, saveFloor4Image, startFloorFromStandard } from "./floor4Layout";
import { forgetFloor4Mapping } from "./floor4Mapping";
import { forgetFloorSettings } from "./floorSettingsStore";
import { FLOOR_ID, FLOOR_NAME_MAX, floorKey, type FloorRecord } from "./floors";
import { findLocationFor, readLocations } from "./locationStore";
import { floorsOf, HOME_LOCATION, locationIn, locationOf } from "./locations";

/**
 * The list of the floors an organisation added. Kept on the server (data/, out of git), apart for
 * every organisation: an organisation reads and writes only its own list, and a user whose
 * organisation is not known has none and cannot add one. A floor's configuration is kept by the
 * 4th floor's stores under the floor's own key (floors.ts), so no two floors share any of it.
 */
const file = () => process.env.FLOORS_FILE || path.join(process.cwd(), "data", "floors.json");

export class FloorError extends Error {}

/** The names of the built-in pages: an added floor cannot take one of them. */
const BUILT_IN_NAMES = ["4th floor", "5th floor"];

function readAll(): Record<string, FloorRecord[]> {
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return {};
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { organisations?: Record<string, unknown> } | null;
    const all: Record<string, FloorRecord[]> = {};
    for (const [organisation, list] of Object.entries(parsed?.organisations ?? {})) {
      if (!Array.isArray(list)) continue;
      // The organisation's own locations: a floor of a location it does not have is not read.
      const places = readLocations(organisation);
      // A level holds one floor in its own location; the same level of another location is another floor.
      const levels = new Set<string>();
      all[organisation] = list.filter((f): f is FloorRecord => {
        if (typeof f !== "object" || f === null || typeof f.id !== "string" || !FLOOR_ID.test(f.id) || typeof f.name !== "string" || !f.name) return false;
        const location = locationIn(places, locationOf(f));
        if (!location || (f.location !== undefined && f.location !== location.id)) return false;
        const place = `${location.id}:${f.number}`;
        const ok = location.levels.includes(f.number) && !levels.has(place);
        if (ok) levels.add(place);
        return ok;
      }).map((f) => ({ id: f.id, number: f.number, name: f.name, ...(locationOf(f) !== HOME_LOCATION ? { location: locationOf(f) } : {}) }));
    }
    return all;
  } catch (e) {
    console.error("[floors] could not read the list of floors:", (e as Error)?.message);
    return {};
  }
}

function write(organisation: string, floors: FloorRecord[]) {
  const target = file();
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ organisations: { ...readAll(), [organisation]: floors } }, null, 1), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
}

/** The floors an organisation added, in every location, from the lowest level up. */
export function readFloors(organisation: string | undefined): FloorRecord[] {
  if (!organisation) return [];
  return [...(readAll()[organisation] ?? [])].sort((a, b) => a.number - b.number);
}

/** The floors an organisation added in one location. */
export const readLocationFloors = (organisation: string | undefined, location: string): FloorRecord[] => floorsOf(readFloors(organisation), location);

export const findFloor = (organisation: string | undefined, id: unknown): FloorRecord | undefined => (typeof id === "string" && FLOOR_ID.test(id) ? readFloors(organisation).find((f) => f.id === id) : undefined);

/** A name as typed: one line of plain text, checked against the names in use. */
function nameOf(raw: unknown, others: FloorRecord[]): string {
  const name = typeof raw === "string" ? raw.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim() : "";
  if (!name) throw new FloorError("Give the floor a name.");
  if (name.length > FLOOR_NAME_MAX) throw new FloorError(`A floor name can have at most ${FLOOR_NAME_MAX} characters.`);
  if (BUILT_IN_NAMES.includes(name.toLowerCase()) || others.some((f) => f.name.toLowerCase() === name.toLowerCase())) throw new FloorError(`There is a floor named “${name}” already. Give this floor another name.`);
  return name;
}

const known = (session: { organisation?: string }, what: string): string => {
  if (!session.organisation) throw new FloorError(`Your organisation is not known, so ${what}. Sign in again with a new SSO token.`);
  return session.organisation;
};

/**
 * Adds a floor: its name, its level in the building and the picture of its plan. The floor starts
 * with no zone, no equipment and nothing mapped. If the picture cannot be used, nothing is kept.
 */
export function createFloor(session: { organisation?: string }, sent: { name?: unknown; number?: unknown; location?: unknown }, image: Buffer | "standard" | null): FloorRecord {
  const organisation = known(session, "a floor cannot be added");
  const location = findLocationFor(organisation, sent.location === undefined || sent.location === null || sent.location === "" ? HOME_LOCATION : sent.location);
  if (!location) throw new FloorError("This location is not known.");
  const every = readFloors(organisation);
  // A floor's name and level are its own within its location; another location has its own.
  const floors = floorsOf(every, location.id);
  const name = nameOf(sent.name, floors);
  const number = Number(sent.number);
  if (!location.levels.includes(number)) throw new FloorError(`Choose the floor’s level in the building: ${location.levels.join(", ")}.`);
  if (floors.some((f) => f.number === number)) throw new FloorError(`Level ${number} of the building has a floor already (“${floors.find((f) => f.number === number)!.name}”). Choose another level.`);
  if (!image) throw new FloorError("Upload the picture of the floor’s layout.");
  const floor: FloorRecord = { id: `fl${randomBytes(5).toString("hex")}`, number, name, ...(location.id !== HOME_LOCATION ? { location: location.id } : {}) };
  const key = floorKey(organisation, floor.id);
  try {
    // "standard": the floor starts from the standard dashboard layout (its drawing, zones and lists), with nothing mapped.
    if (image === "standard") startFloorFromStandard({ organisation: key });
    else saveFloor4Image({ organisation: key }, image);
  } catch (e) {
    forgetFloor4Layout(key);
    if (e instanceof LayoutError) throw new FloorError(e.message);
    throw e;
  }
  try {
    write(organisation, [...every, floor]);
  } catch (e) {
    forgetFloor4Layout(key);
    throw e;
  }
  return floor;
}

/**
 * Sets a location up in one step: a floor on every free level of its building, each with the
 * standard dashboard layout and nothing mapped. Only for a location other than Gurgaon that has no
 * floor yet. Returns the floors made.
 */
export function setUpLocation(session: { organisation?: string }, locationId: unknown): FloorRecord[] {
  const organisation = known(session, "the location cannot be set up");
  const location = findLocationFor(organisation, locationId);
  if (!location || location.builtIn) throw new FloorError("This location cannot be set up in one step.");
  if (floorsOf(readFloors(organisation), location.id).length) throw new FloorError(`${location.name} has a floor already. Add another floor with the + button.`);
  return location.levels.map((number) => createFloor(session, { name: `Floor ${number}`, number, location: location.id }, "standard"));
}

/** Gives an added floor another name. Its id, level and configuration stay. */
export function renameFloor(session: { organisation?: string }, id: unknown, sent: unknown): FloorRecord {
  const organisation = known(session, "the floor cannot be changed");
  const floors = readFloors(organisation);
  const floor = floors.find((f) => f.id === id);
  if (!floor) throw new FloorError("This floor is not in your list of floors.");
  const renamed = { ...floor, name: nameOf(sent, floorsOf(floors, locationOf(floor)).filter((f) => f.id !== floor.id)) };
  write(organisation, floors.map((f) => (f.id === floor.id ? renamed : f)));
  return renamed;
}

/** Takes an added floor away, with everything kept for it. No other floor is changed. */
export function removeFloor(session: { organisation?: string }, id: unknown) {
  const organisation = known(session, "the floor cannot be removed");
  const floors = readFloors(organisation);
  const floor = floors.find((f) => f.id === id);
  if (!floor) throw new FloorError("This floor is not in your list of floors.");
  write(organisation, floors.filter((f) => f.id !== floor.id));
  const key = floorKey(organisation, floor.id);
  forgetFloor4Layout(key);
  forgetFloor4Mapping(key);
  forgetFloor4Equipment(key);
  forgetFloorSettings(organisation, floor.id);
}
