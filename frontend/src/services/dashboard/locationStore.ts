import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_LOCATIONS, HOME_LOCATION, HOME_STOREYS_MIN, levelsOf, LOCATION_ID, LOCATION_IMAGE_MAX, LOCATION_NAME_MAX, locationIn, STOREYS_MAX, type LocationInfo } from "./locations";

/**
 * The locations of each organisation: the ones every organisation starts with (Gurgaon, Mumbai,
 * Bangalore) as the master user changed them, and the ones the master user added. Kept on the
 * server (data/, out of git), apart for every organisation: an organisation reads and writes only
 * its own list. A location's picture is kept next to the list, one file for each location.
 * The route guard (proxy.ts) reads this list too, so this module has no "server-only" mark; it uses
 * the file system and cannot reach a browser.
 */
const file = () => process.env.LOCATIONS_FILE || path.join(process.cwd(), "data", "locations.json");
const imageDir = () => path.join(path.dirname(file()), "location-images");

export class LocationError extends Error {
  constructor(
    message: string,
    /** The status of the answer. */
    readonly status = 400,
  ) {
    super(message);
  }
}

interface StoredImage {
  file: string;
  type: string;
  at: number;
}
/** One location as it is saved: a location every organisation starts with is saved only once it is changed. */
interface Stored {
  id: string;
  name: string;
  storeys: number;
  image?: StoredImage;
  /** It was deleted: it is in no list, and its address is free again. Kept so that its old address still leads somewhere. */
  deleted?: true;
}

/**
 * The addresses a new location cannot take: the application's own pages, and the home building's. That one has
 * built-in floors, so a new location named Gurgaon, after Gurgaon was deleted, is a building of its own (/gurgaon-2).
 */
const RESERVED = new Set([HOME_LOCATION, "api", "admin", "signin", "login", "logout", "test", "ups", "locations", "new", "favicon-ico"]);
const IMAGE_FILE = /^[a-f0-9]{32}\.(png|jpg|webp)$/;
const IMAGE_KINDS = [
  { ext: "png", type: "image/png" },
  { ext: "jpg", type: "image/jpeg" },
  { ext: "webp", type: "image/webp" },
];

const minStoreys = (id: string) => (id === HOME_LOCATION ? HOME_STOREYS_MIN : 1);
const okStoreys = (id: string, n: unknown): n is number => Number.isInteger(n) && (n as number) >= minStoreys(id) && (n as number) <= STOREYS_MAX;

function readAll(): Record<string, Stored[]> {
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return {};
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { organisations?: Record<string, unknown> } | null;
    const all: Record<string, Stored[]> = {};
    for (const [organisation, list] of Object.entries(parsed?.organisations ?? {})) {
      if (!Array.isArray(list)) continue;
      const ids = new Set<string>();
      all[organisation] = [];
      for (const raw of list as Partial<Stored>[]) {
        if (typeof raw !== "object" || raw === null || typeof raw.id !== "string" || !LOCATION_ID.test(raw.id) || ids.has(raw.id)) continue;
        if (typeof raw.name !== "string" || !raw.name.trim() || raw.name.length > LOCATION_NAME_MAX || !okStoreys(raw.id, raw.storeys)) continue;
        const image = raw.image && typeof raw.image.file === "string" && IMAGE_FILE.test(raw.image.file) && IMAGE_KINDS.some((k) => k.type === raw.image?.type) && Number.isFinite(raw.image.at) ? { file: raw.image.file, type: raw.image.type, at: raw.image.at } : undefined;
        ids.add(raw.id);
        all[organisation].push({ id: raw.id, name: raw.name, storeys: raw.storeys as number, ...(image ? { image } : {}), ...(raw.deleted === true ? { deleted: true } : {}) });
      }
    }
    return all;
  } catch (e) {
    console.error("[locations] could not read the list of locations:", (e as Error)?.message);
    return {};
  }
}

function write(organisation: string, list: Stored[]) {
  const target = file();
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ organisations: { ...readAll(), [organisation]: list } }, null, 1), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
}

const infoOf = (s: Stored): LocationInfo => ({
  id: s.id,
  name: s.name,
  storeys: s.storeys,
  levels: levelsOf(s.id, s.storeys),
  builtIn: s.id === HOME_LOCATION,
  // The time it was saved is in the address, so a new picture is not read from a cache.
  image: s.image ? `/api/locations/${s.id}/image?v=${s.image.at}` : null,
});

/**
 * The locations of an organisation, in the order they were made: Gurgaon, Mumbai and Bangalore
 * first (as the master user changed them), then the added ones, without the ones that were deleted.
 * No organisation: the three as they start.
 */
export function readLocations(organisation: string | undefined): LocationInfo[] {
  const saved = organisation ? (readAll()[organisation] ?? []) : [];
  const list = DEFAULT_LOCATIONS.flatMap((d) => {
    const own = saved.find((s) => s.id === d.id);
    return own?.deleted ? [] : own ? infoOf(own) : d;
  });
  for (const own of saved) if (!own.deleted && !locationIn(DEFAULT_LOCATIONS, own.id)) list.push(infoOf(own));
  return list;
}

export const findLocationFor = (organisation: string | undefined, id: unknown): LocationInfo | undefined => locationIn(readLocations(organisation), id);

/** Was this a location of the organisation that has been deleted (and not added again)? */
export const wasDeleted = (organisation: string | undefined, id: string): boolean => !!organisation && (readAll()[organisation] ?? []).some((s) => s.id === id && s.deleted);

/** Is this the id of a location of any organisation? The route guard's quick check; the page checks the organisation's own list. */
export function isLocationId(id: string): boolean {
  if (!LOCATION_ID.test(id)) return false;
  if (locationIn(DEFAULT_LOCATIONS, id)) return true;
  return Object.values(readAll()).some((list) => list.some((s) => s.id === id));
}

const known = (session: { organisation?: string }, what: string): string => {
  if (!session.organisation) throw new LocationError(`Your organisation is not known, so ${what}. Sign in again with a new SSO token.`);
  return session.organisation;
};

/** A name as typed: one line of plain text, not the name of another location. */
function nameOf(raw: unknown, others: LocationInfo[]): string {
  const name = typeof raw === "string" ? raw.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim() : "";
  if (!name) throw new LocationError("Give the location a name.");
  if (name.length > LOCATION_NAME_MAX) throw new LocationError(`A location name can have at most ${LOCATION_NAME_MAX} characters.`);
  if (others.some((l) => l.name.toLowerCase() === name.toLowerCase())) throw new LocationError(`There is a location named “${name}” already. Give this location another name.`);
  return name;
}

/** The number of floors as typed, at least `min`. */
function storeysOf(raw: unknown, min: number, why: string): number {
  const text = typeof raw === "string" ? raw.trim() : typeof raw === "number" ? String(raw) : "";
  const n = Number(text);
  if (!text || !Number.isInteger(n) || n < 1) throw new LocationError("Give the total number of floors as a whole number, 1 or more.");
  if (n > STOREYS_MAX) throw new LocationError(`A location can have at most ${STOREYS_MAX} floors.`);
  if (n < min) throw new LocationError(why);
  return n;
}

/** The address of a new location, made from its name: /pune, /new-delhi. */
function idFor(name: string, taken: LocationInfo[]): string {
  const stem =
    name
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32)
      .replace(/-+$/g, "") || "location";
  const free = (id: string) => !RESERVED.has(id) && !taken.some((l) => l.id === id);
  if (free(stem)) return stem;
  for (let n = 2; ; n++) if (free(`${stem}-${n}`)) return `${stem}-${n}`;
}

/** What the bytes are, whatever the file was called: PNG, JPG or WebP; else nothing. */
function imageKind(bytes: Buffer) {
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return IMAGE_KINDS[0];
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return IMAGE_KINDS[1];
  if (bytes.length > 12 && bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return IMAGE_KINDS[2];
  return null;
}

const stemOf = (organisation: string, id: string) => createHash("sha256").update(`${organisation}\u0000${id}`).digest("hex").slice(0, 32);

/** Checks a picture and saves it as the location's one picture (an earlier one of another kind is taken away). */
function saveImage(organisation: string, id: string, bytes: Buffer): StoredImage {
  if (bytes.length === 0) throw new LocationError("The image file is empty.");
  if (bytes.length > LOCATION_IMAGE_MAX) throw new LocationError("The image is larger than 5 MB.");
  const kind = imageKind(bytes);
  if (!kind) throw new LocationError("Use a PNG, JPG or WebP image.");
  const dir = imageDir();
  mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true });
  const stem = stemOf(organisation, id);
  const name = `${stem}.${kind.ext}`;
  const draft = path.join(dir, `${name}.${process.pid}.tmp`);
  writeFileSync(/* turbopackIgnore: true */ draft, bytes, { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, path.join(dir, name));
  for (const other of IMAGE_KINDS) if (other.ext !== kind.ext) rmSync(/* turbopackIgnore: true */ path.join(dir, `${stem}.${other.ext}`), { force: true });
  return { file: name, type: kind.type, at: Date.now() };
}

function forgetImage(image: StoredImage | undefined) {
  if (image && IMAGE_FILE.test(image.file)) rmSync(/* turbopackIgnore: true */ path.join(imageDir(), image.file), { force: true });
}

/** The bytes of a location's picture, or null when it has none. */
export function readLocationImage(organisation: string | undefined, id: string): { bytes: Buffer; type: string } | null {
  if (!organisation) return null;
  const image = (readAll()[organisation] ?? []).find((s) => s.id === id)?.image;
  if (!image) return null;
  try {
    return { bytes: readFileSync(/* turbopackIgnore: true */ path.join(imageDir(), image.file)), type: image.type };
  } catch (e) {
    console.error("[locations] could not read a location picture:", (e as Error)?.message);
    return null;
  }
}

/**
 * Adds a location: its name, its number of floors and (when one is sent) its picture. It starts
 * with no floor; its floors are added on its dashboard page. Nothing is sent to IOsense.
 */
export function addLocation(session: { organisation?: string }, sent: { name?: unknown; storeys?: unknown }, image: Buffer | null): LocationInfo {
  const organisation = known(session, "a location cannot be added");
  const list = readLocations(organisation);
  const name = nameOf(sent.name, list);
  const storeys = storeysOf(sent.storeys, 1, "");
  const id = idFor(name, list);
  const saved = readAll()[organisation] ?? [];
  const location: Stored = { id, name, storeys };
  if (image) location.image = saveImage(organisation, id, image);
  try {
    // (The address of a location that was deleted is free again.)
    write(organisation, [...saved.filter((s) => s.id !== id), location]);
  } catch (e) {
    forgetImage(location.image);
    throw e;
  }
  return infoOf(location);
}

/**
 * Changes a location's name, its number of floors and its picture. Its id (the address), floors,
 * grants and everything saved for its floors stay. A building cannot be made lower than a floor
 * that has a dashboard: `inUse` are the location's added floors.
 */
export function editLocation(
  session: { organisation?: string },
  id: unknown,
  sent: { name?: unknown; storeys?: unknown; removeImage?: unknown },
  image: Buffer | null,
  inUse: { number: number; name: string }[],
): LocationInfo {
  const organisation = known(session, "the location cannot be changed");
  const list = readLocations(organisation);
  const location = locationIn(list, id);
  if (!location) throw new LocationError("This location is not in your list of locations.");
  const name = nameOf(sent.name, list.filter((l) => l.id !== location.id));
  const highest = [...inUse].sort((a, b) => b.number - a.number)[0];
  const min = Math.max(minStoreys(location.id), highest?.number ?? 0);
  const why =
    highest && highest.number >= minStoreys(location.id)
      ? `Level ${highest.number} has the floor “${highest.name}”, so ${location.name} needs at least ${highest.number} floors. Remove that floor first to make the building lower.`
      : `${location.name} has its reception on level 1 and the 4th and 5th floor, so it needs at least ${HOME_STOREYS_MIN} floors.`;
  const storeys = storeysOf(sent.storeys, min, why);
  const saved = readAll()[organisation] ?? [];
  const old = saved.find((s) => s.id === location.id);
  const next: Stored = { id: location.id, name, storeys, ...(old?.image ? { image: old.image } : {}) };
  if (image) next.image = saveImage(organisation, location.id, image);
  else if (sent.removeImage === "1" || sent.removeImage === true) delete next.image;
  write(organisation, old ? saved.map((s) => (s.id === location.id ? next : s)) : [...saved, next]);
  if (old?.image && !next.image) forgetImage(old.image);
  return infoOf(next);
}

/** Takes a location out of the organisation's list, with its picture. Its floors and grants go first: locationRemoval.ts. */
export function forgetLocation(organisation: string, location: LocationInfo) {
  const saved = readAll()[organisation] ?? [];
  write(organisation, [...saved.filter((s) => s.id !== location.id), { id: location.id, name: location.name, storeys: location.storeys, deleted: true }]);
  forgetImage(saved.find((s) => s.id === location.id)?.image);
}
