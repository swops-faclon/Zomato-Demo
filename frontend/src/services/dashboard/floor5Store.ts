import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { applyFloor5Changes, BUILT_IN_CLUSTERS, BUILT_IN_LISTS, FLOOR5_GROUPS, FLOOR5_LABEL_MAX, floor5Lists, floor5Units, NO_CHANGES, withFloor5Layout, type ClusterKey, type Floor5Changes, type Floor5Config, type Floor5Group, type Floor5Item, type Floor5Layout, type Floor5Unit } from "./floor5Config";
import { BUILT_IN_ZONES, FLOOR5_AREA_MAX, FLOOR5_ZONE_BOX, FLOOR5_ZONE_MAX, FLOOR5_ZONE_NAME_MAX, sameArea, VIEW, type Floor5Zone } from "./floor5Plan";
import { planImageKind, PLAN_IMAGE_KINDS, FLOOR4_IMAGE_MAX } from "./floor4Layout";
import { NO_DELETE_STATUS, refusedDeletion, type Saver } from "./keptElements";
import { runSlug } from "./runStatus";
import { yogaSlug } from "./yoga";
import { floor4Options, MappingError } from "./floor4Mapping";

/**
 * The saved changes of the 5th floor's data mapping. Kept in a file on the server (data/, out of
 * git), apart for every organisation: an organisation reads and writes only its own, and a user
 * whose organisation is not known has none (the built-in configuration is read).
 */
const file = () => process.env.FLOOR5_MAPPING_FILE || path.join(process.cwd(), "data", "floor5-mapping.json");

const ID = /^[\w .:()\/-]{1,120}$/;
const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const CLUSTER_KEYS = Object.keys(BUILT_IN_CLUSTERS) as ClusterKey[];

function readAll(): Record<string, unknown> {
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return {};
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { organisations?: Record<string, unknown> } | null;
    return parsed?.organisations && typeof parsed.organisations === "object" ? parsed.organisations : {};
  } catch (e) {
    console.error("[floor5] could not read the saved mapping changes:", (e as Error)?.message);
    return {};
  }
}

export class Floor5LayoutError extends Error {
  constructor(
    message: string,
    /** The status of the answer: 403 when the person may not delete (keptElements.ts). */
    readonly status = 400,
  ) {
    super(message);
  }
}

const ITEM_ID = /^[a-z0-9-]{1,80}$/;
/** A name as typed: one line of plain text. */
const label = (raw: unknown) => (typeof raw === "string" ? raw.replace(/[\u0000-\u001F\u007F<>]/g, " ").replace(/\s+/g, " ").trim() : "");
const sameList = (a: Floor5Item[], b: Floor5Item[]) => a.length === b.length && a.every((item, i) => item.id === b[i].id && item.label === b[i].label);

/**
 * The lists as they may be kept. `known` is the lists in use: an element sent with an id of its own
 * list (or of the built-in list) keeps that id, and so everything it reads; any other element is new
 * and gets a new id. A list equal to the built-in one is not kept.
 * With `strict`, a list that cannot be used is refused; without, a damaged saved list is left out.
 */
function cleanLayout(raw: unknown, known: Record<Floor5Group, Floor5Item[]>, strict: boolean): Floor5Layout {
  const layout: Floor5Layout = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    if (strict) throw new Floor5LayoutError("Send the layout as an object with a list for each card.");
    return layout;
  }
  for (const group of FLOOR5_GROUPS) {
    const list = (raw as Record<string, unknown>)[group.key];
    // A saved file keeps only the lists that differ; a list that is sent must be there.
    if (list === undefined && !strict) continue;
    const fail = (message: string): null => {
      if (strict) throw new Floor5LayoutError(`${group.title}: ${message}`);
      return null;
    };
    const items = ((): Floor5Item[] | null => {
      if (!Array.isArray(list)) return fail("the list is missing.");
      if (list.length < 1) return fail(`keep at least one ${group.one}.`);
      if (list.length > group.max) return fail(`at most ${group.max} ${group.many} fit on the page.`);
      const names = new Set<string>();
      const used = new Set<string>();
      const out: Floor5Item[] = [];
      for (const entry of list) {
        const e = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>;
        const name = label(e.label);
        if (!name) return fail("give every element a name.");
        if (name.length > FLOOR5_LABEL_MAX) return fail(`a name can have at most ${FLOOR5_LABEL_MAX} characters.`);
        if (names.has(name.toLowerCase())) return fail(`“${name}” is there two times. Give each element its own name.`);
        names.add(name.toLowerCase());
        const free = typeof e.id === "string" && ITEM_ID.test(e.id) && !used.has(e.id) ? e.id : "";
        const old = free ? (known[group.key].find((k) => k.id === free) ?? BUILT_IN_LISTS[group.key].find((k) => k.id === free)) : undefined;
        const id = old?.id ?? (!strict && free.startsWith(group.prefix) ? free : `${group.prefix}x${randomBytes(5).toString("hex")}`);
        used.add(id);
        out.push({ id, label: name });
      }
      return out;
    })();
    if (items && !sameList(items, BUILT_IN_LISTS[group.key])) layout[group.key] = items;
  }
  return layout;
}

/** Names that the pages and the APIs tell apart by a short form of the name must stay apart in that form too. */
function checkSlugs(config: Floor5Config) {
  const twice = (title: string, slugs: string[]) => {
    if (new Set(slugs).size !== slugs.length) throw new Floor5LayoutError(`${title}: two names are too much alike. Give each element a clearly different name.`);
  };
  twice("AHU / CSU Status", [...config.RUN_STATUS_UNITS.map((u) => runSlug(u.label)), ...config.UPS_UNITS.map((u) => u.id)]);
  twice("YOGA (Air Purifier) Devices", config.YOGA_LOCATIONS.map((l) => yogaSlug(l.label)));
}

const ZONE_ID = /^[A-Za-z0-9-]{1,40}$/;
const COLOR = /^#[0-9A-Fa-f]{6}$/;
const IMAGE_FILE = /^[a-f0-9]{32}\.(png|jpg|svg)$/;
const sameZones = (a: Floor5Zone[], b: Floor5Zone[]) => a.length === b.length && a.every((z, i) => z.id === b[i].id && z.title === b[i].title && z.color === b[i].color && z.x === b[i].x && z.y === b[i].y && sameArea(z.area, b[i].area));

/**
 * The zones of the plan as they may be kept; the same rules for ids as the lists. A box is kept
 * inside the drawing. A built-in zone that comes back exactly as drawn is the built-in zone.
 */
function cleanZones(raw: unknown, known: Floor5Zone[], strict: boolean): Floor5Zone[] | null {
  const fail = (message: string): null => {
    if (strict) throw new Floor5LayoutError(`Floor plan: ${message}`);
    return null;
  };
  if (!Array.isArray(raw)) return fail("send the zones as a list.");
  if (raw.length < 1) return fail("keep at least one zone.");
  if (raw.length > FLOOR5_ZONE_MAX) return fail(`at most ${FLOOR5_ZONE_MAX} zones fit on the plan.`);
  const names = new Set<string>();
  const used = new Set<string>();
  const zones: Floor5Zone[] = [];
  const within = (value: number, low: number, high: number) => Math.round(Math.min(high, Math.max(low, value)) * 10) / 10;
  for (const entry of raw) {
    const e = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>;
    const title = label(e.title);
    if (!title) return fail("give every zone a name.");
    if (title.length > FLOOR5_ZONE_NAME_MAX) return fail(`a zone name can have at most ${FLOOR5_ZONE_NAME_MAX} characters.`);
    if (names.has(title.toLowerCase())) return fail(`“${title}” is there two times. Give each zone its own name.`);
    names.add(title.toLowerCase());
    if (typeof e.color !== "string" || !COLOR.test(e.color)) return fail(`${title}: the colour cannot be used.`);
    if (typeof e.x !== "number" || typeof e.y !== "number" || !Number.isFinite(e.x) || !Number.isFinite(e.y)) return fail(`${title}: the place of the box cannot be used.`);
    const free = typeof e.id === "string" && ZONE_ID.test(e.id) && !used.has(e.id) ? e.id : "";
    const first = BUILT_IN_ZONES.find((k) => k.id === free);
    const old = free ? (known.find((k) => k.id === free) ?? first) : undefined;
    const id = old?.id ?? (!strict && /^zx[a-f0-9]{10}$/.test(free) ? free : `zx${randomBytes(5).toString("hex")}`);
    used.add(id);
    // The boundary: left out, a zone keeps the one it has; else no corner, or 3 and more, each inside the drawing.
    let area: [number, number][] = old?.area ?? [];
    if (e.area !== undefined) {
      if (!Array.isArray(e.area) || (e.area.length !== 0 && e.area.length < 3) || e.area.length > FLOOR5_AREA_MAX) return fail(`${title}: a boundary has 3 to ${FLOOR5_AREA_MAX} corners.`);
      area = [];
      for (const corner of e.area) {
        if (!Array.isArray(corner) || corner.length !== 2 || !corner.every((n) => typeof n === "number" && Number.isFinite(n))) return fail(`${title}: a corner of the boundary cannot be used.`);
        area.push([within(corner[0], VIEW.x, VIEW.x + VIEW.width), within(corner[1], VIEW.y, VIEW.y + VIEW.height)]);
      }
    }
    // A built-in boundary or box that comes back as it was is kept exactly (the drawing is finer than the rounding).
    if (first && first.area.length === area.length && first.area.every((p, i) => Math.abs(p[0] - area[i][0]) <= 0.06 && Math.abs(p[1] - area[i][1]) <= 0.06)) area = first.area;
    const x = within(e.x, VIEW.x, VIEW.x + VIEW.width - FLOOR5_ZONE_BOX.width);
    const y = within(e.y, VIEW.y, VIEW.y + VIEW.height - FLOOR5_ZONE_BOX.height);
    const near = (a: number, b: number) => Math.abs(a - b) <= 0.5;
    zones.push({ id, title, color: first && first.color.toUpperCase() === e.color.toUpperCase() ? first.color : e.color.toUpperCase(), x: first && near(x, first.x) ? first.x : x, y: first && near(y, first.y) ? first.y : y, area });
  }
  return zones;
}

/** The changes as they may be kept: the lists, and for known units, readings and clusters a plain short id that differs from what the floor reads without it. */
function clean(raw: unknown, over: { layout?: Floor5Layout; zones?: Floor5Zone[] | null } = {}): Floor5Changes {
  const sent = (typeof raw === "object" && raw !== null ? raw : {}) as { layout?: unknown; zones?: unknown; image?: unknown; units?: unknown; clusters?: unknown };
  const changes: Floor5Changes = { layout: over.layout ?? cleanLayout(sent.layout ?? {}, BUILT_IN_LISTS, false), units: {}, clusters: {} };
  const zones = over.zones !== undefined ? over.zones : sent.zones === undefined ? null : cleanZones(sent.zones, BUILT_IN_ZONES, false);
  if (zones && !sameZones(zones, BUILT_IN_ZONES)) changes.zones = zones;
  const image = sent.image as { file?: unknown; type?: unknown; at?: unknown } | undefined;
  if (image && typeof image.file === "string" && IMAGE_FILE.test(image.file) && typeof image.type === "string" && typeof image.at === "number") changes.image = { file: image.file, type: image.type, at: image.at };
  const units = typeof sent.units === "object" && sent.units !== null ? (sent.units as Record<string, { devID?: unknown; sensors?: unknown } | null>) : {};
  const laid = withFloor5Layout(changes.layout, changes.zones);
  for (const unit of floor5Units(laid, laid)) {
    const one = units[unit.id];
    if (typeof one !== "object" || one === null) continue;
    const change: { devID?: string; sensors?: Record<string, string> } = {};
    if (isId(one.devID) && one.devID !== unit.builtInDevID) change.devID = one.devID;
    const sensors = typeof one.sensors === "object" && one.sensors !== null ? (one.sensors as Record<string, unknown>) : {};
    for (const field of unit.fields) {
      const sensor = sensors[field.key];
      if (isId(sensor) && sensor !== field.builtIn) (change.sensors ??= {})[field.key] = sensor;
    }
    if (change.devID || change.sensors) changes.units[unit.id] = change;
  }
  const clusters = typeof sent.clusters === "object" && sent.clusters !== null ? (sent.clusters as Record<string, unknown>) : {};
  for (const key of CLUSTER_KEYS) {
    const id = clusters[key];
    if (isId(id) && id !== BUILT_IN_CLUSTERS[key].id) changes.clusters[key] = id;
  }
  return changes;
}

export function readFloor5Changes(organisation: string | undefined): Floor5Changes {
  if (!organisation) return NO_CHANGES;
  return clean(readAll()[organisation]);
}

/** The 5th floor's configuration for an organisation: the built-in one, with that organisation's saved changes. */
export function floor5ConfigFor(organisation: string | undefined): Floor5Config {
  const changes = readFloor5Changes(organisation);
  const config = applyFloor5Changes(changes);
  if (!changes.zones && !changes.image) return config;
  return { ...config, PLAN: { zones: changes.zones ?? null, image: imageUrl(changes) } };
}

/** The address of the organisation's own picture (with the time it was saved, so a new one is not read from a cache), or null. */
const imageUrl = (changes: Floor5Changes) => (changes.image ? `/api/floor5/image?v=${changes.image.at}` : null);

/** What the EDIT table of the 5th floor shows. */
/** Refuses a save that would take an element off the floor when the person has not the Delete right. */
function keep(session: Saver, before: { id: string; name: string }[], after: { id: string }[]) {
  const why = refusedDeletion(session, new Map(before.map((e) => [e.id, e.name])), new Set(after.map((e) => e.id)));
  if (why) throw new Floor5LayoutError(why, NO_DELETE_STATUS);
}
const listed = (layout: Floor5Layout) => Object.values(floor5Lists(withFloor5Layout(layout))).flatMap((list) => list.map((i) => ({ id: i.id, name: i.label })));

export interface Floor5View {
  units: Floor5Unit[];
  clusters: { key: ClusterKey; label: string; id: string; builtIn: { id: string; name: string } }[];
  /** How many units and clusters differ from the built-in configuration. */
  changed: number;
  /** The lists of the floor's cards, as EDIT LAYOUT shows them. */
  lists: Record<Floor5Group, Floor5Item[]>;
  /** How many of the lists are the organisation's own. */
  ownLists: number;
  /** The zones of the plan as they are now, whether they are the organisation's own, and its own picture (null: the built-in one). */
  plan: { zones: Floor5Zone[]; own: boolean; image: string | null };
}

export function floor5View(organisation: string | undefined): Floor5View {
  const changes = readFloor5Changes(organisation);
  const laid = withFloor5Layout(changes.layout, changes.zones);
  return {
    plan: { zones: changes.zones ?? BUILT_IN_ZONES, own: !!changes.zones, image: imageUrl(changes) },
    lists: floor5Lists(laid),
    ownLists: Object.keys(changes.layout).length,
    units: floor5Units(applyFloor5Changes(changes), laid),
    clusters: CLUSTER_KEYS.map((key) => ({ key, label: BUILT_IN_CLUSTERS[key].label, id: changes.clusters[key] ?? BUILT_IN_CLUSTERS[key].id, builtIn: { id: BUILT_IN_CLUSTERS[key].id, name: BUILT_IN_CLUSTERS[key].name } })),
    changed: Object.keys(changes.units).length + Object.keys(changes.clusters).length,
  };
}

/**
 * Saves the mapping an organisation's user sent for the 5th floor: per unit its device and sensors,
 * and the clusters. What is equal to the built-in configuration is not kept, so sending the built-in
 * values puts a unit back. A changed device, sensor or cluster must be in that user's own IOsense
 * lists: nothing of another organisation can be mapped. It writes this app's own settings; nothing
 * is sent to a device.
 */
export async function saveFloor5Changes(session: { token: string; organisation?: string }, sent: unknown): Promise<Floor5View> {
  if (!session.organisation) throw new MappingError("Your organisation is not known, so the mapping cannot be saved. Sign in again with a new SSO token.");
  if (typeof sent !== "object" || sent === null || Array.isArray(sent)) throw new MappingError("Send the mapping as an object of units and clusters.");
  const raw = sent as { units?: Record<string, { devID?: unknown; sensors?: Record<string, unknown> } | null>; clusters?: Record<string, unknown> };
  // Anything sent that cannot be an id is refused, not dropped without a word.
  const old = readFloor5Changes(session.organisation);
  const layout = old.layout;
  const laid = withFloor5Layout(layout, old.zones);
  for (const unit of floor5Units(laid, laid)) {
    const one = raw.units?.[unit.id];
    if (!one) continue;
    if (one.devID !== undefined && one.devID !== "" && !isId(one.devID)) throw new MappingError(`${unit.name}: the device sent cannot be used.`);
    for (const field of unit.fields) {
      const sensor = one.sensors?.[field.key];
      if (sensor !== undefined && sensor !== "" && !isId(sensor)) throw new MappingError(`${unit.name}, ${field.label}: the sensor sent cannot be used.`);
    }
  }
  const changes = clean({ ...(sent as object), image: old.image }, { layout, zones: old.zones ?? null });
  if (Object.keys(changes.units).length + Object.keys(changes.clusters).length > 0) {
    const options = await floor4Options(session.token);
    const sensorsOf = new Map(options.devices.map((d) => [d.devID, new Set(d.sensors.map((s) => s.sensorId))]));
    const effective = new Map(floor5Units(applyFloor5Changes(changes), laid).map((u) => [u.id, u]));
    for (const [id, change] of Object.entries(changes.units)) {
      const unit = effective.get(id)!;
      const has = sensorsOf.get(unit.devID);
      if (!has) throw new MappingError(`${unit.name}: device ${unit.devID || "(none)"} is not in your IOsense account.`);
      // A new device must carry every reading of the unit; on the same device only the changed readings are checked.
      for (const field of unit.fields) {
        // A reading with no sensor (of a unit that was added) stays unmapped.
        if (!field.sensor || (!change.devID && !change.sensors?.[field.key])) continue;
        if (!has.has(field.sensor)) throw new MappingError(`${unit.name}, ${field.label}: sensor ${field.sensor} is not on device ${unit.devID}.`);
      }
    }
    const clusters = new Set(options.clusters.map((c) => c.id));
    for (const [key, id] of Object.entries(changes.clusters)) {
      if (!clusters.has(id)) throw new MappingError(`${BUILT_IN_CLUSTERS[key as ClusterKey].label}: that cluster is not in your IOsense account.`);
    }
  }
  write(session.organisation, changes);
  return floor5View(session.organisation);
}

function write(organisation: string, changes: Floor5Changes) {
  const target = file();
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ organisations: { ...readAll(), [organisation]: changes } }, null, 1), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
}

/**
 * Saves the lists an organisation's user sent for the cards of the 5th floor (EDIT LAYOUT). An
 * element that stays keeps its id, and so its mapping; the saved mapping of an element that was
 * removed is taken away with it. It writes this app's own settings; nothing is sent to a device.
 */
export function saveFloor5Layout(session: Saver, sent: unknown): Floor5View {
  if (!session.organisation) throw new Floor5LayoutError("Your organisation is not known, so the layout cannot be saved. Sign in again with a new SSO token.");
  const old = readFloor5Changes(session.organisation);
  const layout = cleanLayout(sent, floor5Lists(withFloor5Layout(old.layout)), true);
  checkSlugs(withFloor5Layout(layout));
  keep(session, listed(old.layout), listed(layout));
  // The mapping is kept for the units that are still on the floor.
  write(session.organisation, clean({ units: old.units, clusters: old.clusters, image: old.image }, { layout, zones: old.zones ?? null }));
  return floor5View(session.organisation);
}

/**
 * Saves the zones of the floor plan an organisation's user sent (EDIT FLOOR LAYOUT). A zone that
 * stays keeps its id, and so what it reads; the saved mapping of a zone that was removed is taken
 * away with it. Zones equal to the built-in ones are not kept.
 */
export function saveFloor5Zones(session: Saver, sent: unknown): Floor5View {
  if (!session.organisation) throw new Floor5LayoutError("Your organisation is not known, so the floor plan cannot be saved. Sign in again with a new SSO token.");
  const old = readFloor5Changes(session.organisation);
  const zones = cleanZones(sent, old.zones ?? BUILT_IN_ZONES, true) as Floor5Zone[];
  keep(session, (old.zones ?? BUILT_IN_ZONES).map((z) => ({ id: z.id, name: z.title })), zones);
  write(session.organisation, clean({ units: old.units, clusters: old.clusters, image: old.image }, { layout: old.layout, zones }));
  return floor5View(session.organisation);
}

/** Delete Dashboard: takes away the saved lists and the saved data mapping of an organisation's 5th floor. The zones and the picture of its plan stay. */
export function forgetFloor5Dashboard(organisation: string) {
  const old = readFloor5Changes(organisation);
  if (!Object.keys(old.layout).length && !Object.keys(old.units).length && !Object.keys(old.clusters).length) return;
  write(organisation, clean({ image: old.image }, { layout: {}, zones: old.zones ?? null }));
}

/* The picture of the floor plan: kept beside the saved changes, one file for each organisation. */
const imageDir = () => path.join(path.dirname(file()), "floor5-images");

/** The bytes of an organisation's own picture, or null. */
export function readFloor5Image(organisation: string | undefined): { bytes: Buffer; type: string } | null {
  const image = readFloor5Changes(organisation).image;
  if (!image) return null;
  try {
    return { bytes: readFileSync(/* turbopackIgnore: true */ path.join(imageDir(), image.file)), type: image.type };
  } catch (e) {
    console.error("[floor5] could not read the plan picture:", (e as Error)?.message);
    return null;
  }
}

/** Saves a new picture for the organisation. The built-in picture is part of the app and is never changed. */
export function saveFloor5Image(session: { organisation?: string }, bytes: Buffer): string {
  if (!session.organisation) throw new Floor5LayoutError("Your organisation is not known, so the image cannot be saved. Sign in again with a new SSO token.");
  if (bytes.length === 0) throw new Floor5LayoutError("The file is empty.");
  if (bytes.length > FLOOR4_IMAGE_MAX) throw new Floor5LayoutError("The image is larger than 5 MB.");
  const kind = planImageKind(bytes);
  if (!kind) throw new Floor5LayoutError("Use a PNG, JPG or SVG image.");
  const stem = createHash("sha256").update(session.organisation).digest("hex").slice(0, 32);
  const dir = imageDir();
  mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true });
  const name = `${stem}.${kind.ext}`;
  const draft = path.join(dir, `${name}.${process.pid}.tmp`);
  writeFileSync(/* turbopackIgnore: true */ draft, bytes, { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, path.join(dir, name));
  // An earlier picture of another kind is not kept.
  for (const other of PLAN_IMAGE_KINDS) if (other.ext !== kind.ext) rmSync(/* turbopackIgnore: true */ path.join(dir, `${stem}.${other.ext}`), { force: true });
  const old = readFloor5Changes(session.organisation);
  write(session.organisation, { ...old, image: { file: name, type: kind.type, at: Date.now() } });
  return floor5View(session.organisation).plan.image as string;
}

/** Back to the built-in picture: the organisation's own is taken away. */
export function resetFloor5Image(session: { organisation?: string }) {
  if (!session.organisation) throw new Floor5LayoutError("Your organisation is not known, so the image cannot be changed. Sign in again with a new SSO token.");
  const old = readFloor5Changes(session.organisation);
  if (!old.image) return;
  write(session.organisation, { ...old, image: undefined });
  rmSync(/* turbopackIgnore: true */ path.join(imageDir(), old.image.file), { force: true });
}

/** Takes away everything kept for the 5th floor, its zones and picture too: its building is deleted. */
export function forgetFloor5(organisation: string) {
  if (!(organisation in readAll())) return;
  resetFloor5Image({ organisation });
  write(organisation, clean({}, { layout: {}, zones: null }));
}
