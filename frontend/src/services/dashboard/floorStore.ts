import "server-only";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { forgetFloor4Equipment } from "./floor4EquipmentStore";
import { forgetFloor4Layout, LayoutError, saveFloor4Image } from "./floor4Layout";
import { forgetFloor4Mapping } from "./floor4Mapping";
import { forgetFloorSettings } from "./floorSettingsStore";
import { FLOOR_ID, FLOOR_LEVELS, FLOOR_NAME_MAX, floorKey, type FloorRecord } from "./floors";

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
      const levels = new Set<number>();
      all[organisation] = list.filter((f): f is FloorRecord => {
        const ok = typeof f === "object" && f !== null && typeof f.id === "string" && FLOOR_ID.test(f.id) && typeof f.name === "string" && !!f.name && FLOOR_LEVELS.includes(f.number) && !levels.has(f.number);
        if (ok) levels.add(f.number);
        return ok;
      }).map((f) => ({ id: f.id, number: f.number, name: f.name }));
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

/** The floors an organisation added, from the lowest level up. */
export function readFloors(organisation: string | undefined): FloorRecord[] {
  if (!organisation) return [];
  return [...(readAll()[organisation] ?? [])].sort((a, b) => a.number - b.number);
}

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
export function createFloor(session: { organisation?: string }, sent: { name?: unknown; number?: unknown }, image: Buffer | null): FloorRecord {
  const organisation = known(session, "a floor cannot be added");
  const floors = readFloors(organisation);
  const name = nameOf(sent.name, floors);
  const number = Number(sent.number);
  if (!FLOOR_LEVELS.includes(number)) throw new FloorError(`Choose the floor’s level in the building: ${FLOOR_LEVELS.join(", ")}.`);
  if (floors.some((f) => f.number === number)) throw new FloorError(`Level ${number} of the building has a floor already (“${floors.find((f) => f.number === number)!.name}”). Choose another level.`);
  if (!image) throw new FloorError("Upload the picture of the floor’s layout.");
  const floor: FloorRecord = { id: `fl${randomBytes(5).toString("hex")}`, number, name };
  const key = floorKey(organisation, floor.id);
  try {
    saveFloor4Image({ organisation: key }, image);
  } catch (e) {
    if (e instanceof LayoutError) throw new FloorError(e.message);
    throw e;
  }
  try {
    write(organisation, [...floors, floor]);
  } catch (e) {
    forgetFloor4Layout(key);
    throw e;
  }
  return floor;
}

/** Gives an added floor another name. Its id, level and configuration stay. */
export function renameFloor(session: { organisation?: string }, id: unknown, sent: unknown): FloorRecord {
  const organisation = known(session, "the floor cannot be changed");
  const floors = readFloors(organisation);
  const floor = floors.find((f) => f.id === id);
  if (!floor) throw new FloorError("This floor is not in your list of floors.");
  const renamed = { ...floor, name: nameOf(sent, floors.filter((f) => f.id !== floor.id)) };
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
