import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { floorOfKey } from "./floors";
import { layoutElements, NO_DELETE_STATUS, refusedDeletion, type Saver } from "./keptElements";
import { DESIGN_AREA_MAX, DESIGN_KINDS, DESIGN_LABEL_MAX, DESIGN_OUTLINE_MAX, DESIGN_READINGS, legendAfter, type DesignArea, type DesignBox, type DesignSlot, type DesignZone, type FloorDesign } from "./design";
import { applyFloor4Custom, floor4Custom, floor4EquipmentList, FLOOR4_CATEGORY_MAX, FLOOR4_EXTRA_MAX, FLOOR4_AREA_MAX, FLOOR4_GROUPS, FLOOR4_LABEL_MAX, FLOOR4_LAYOUT, FLOOR4_PLAN_VIEW, FLOOR4_ZONE_BOX, FLOOR4_ZONE_MAX, FLOOR4_ZONE_NAME_MAX, type Floor4Custom, type Floor4Extra, type Floor4Item, type Floor4Layout, type Floor4Place, type Floor4Zone } from "./floor4";

/**
 * What an organisation changed on the 4th floor's page: its own lists of elements (EDIT LAYOUT)
 * and its own picture of the floor plan (LAYOUT, in the EDIT table). Kept on the server (data/,
 * out of git), apart for every organisation: an organisation reads and writes only its own, and
 * a user whose organisation is not known has the first-drawn layout and cannot save.
 */
const file = () => process.env.FLOOR4_LAYOUT_FILE || path.join(process.cwd(), "data", "floor4-layout.json");
const imageDir = () => path.join(path.dirname(file()), "floor4-images");

interface SavedImage {
  file: string;
  type: string;
  at: number;
}
interface SavedOrg {
  custom?: Floor4Custom;
  /** The zones of the floor plan: their names, colours and where their boxes are. */
  zones?: Floor4Zone[];
  image?: SavedImage;
  /** Where the equipment stands on the plan, and the equipment with no dashboard card (EDIT FLOOR LAYOUT). */
  places?: Record<string, Floor4Place>;
  extras?: Floor4Extra[];
  /** What the last reading of the picture found (floorDetect.ts), kept for the summary. */
  detected?: unknown;
  /** An added floor drawn from its uploaded design (design.ts, designReader.ts). */
  design?: FloorDesign;
}

function readAll(): Record<string, SavedOrg> {
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return {};
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { organisations?: Record<string, SavedOrg> } | null;
    return parsed?.organisations && typeof parsed.organisations === "object" ? parsed.organisations : {};
  } catch (e) {
    console.error("[floor4] could not read the saved layout:", (e as Error)?.message);
    return {};
  }
}

function writeOrg(organisation: string, change: (old: SavedOrg) => SavedOrg) {
  const target = file();
  const all = readAll();
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ organisations: { ...all, [organisation]: change(all[organisation] ?? {}) } }, null, 1), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
}

export class LayoutError extends Error {
  constructor(
    message: string,
    /** The status of the answer: 403 when the person may not delete (keptElements.ts). */
    readonly status = 400,
  ) {
    super(message);
  }
}

const FIRST = floor4Custom();
/**
 * A floor added from the main dashboard is kept under a key of its own (floors.ts). It starts with
 * the headline cards only: no zone and no equipment of the 4th floor, and any of its lists can be
 * empty, because a floor has only the equipment that is installed on it.
 */
const added = (key: string | undefined) => floorOfKey(key) !== null;
const BLANK: Floor4Custom = { energyRows: [], btuMeters: [], kpis: FIRST.kpis, ahuCsu: [], vrv: [], yoga: [] };
const ITEM_ID = /^[a-z0-9-]{1,80}$/;

/** A name as typed: one line of plain text. */
const label = (raw: unknown) => (typeof raw === "string" ? raw.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim() : "");

/**
 * The lists as they may be saved. `known` is the layout in use: an element sent with an id of
 * its own list (or of the first-drawn list) keeps that id, and so its mapping; any other element
 * is new and gets a new id.
 * With `strict`, a list that cannot be used is refused; without, a saved file that was damaged gives null.
 */
function clean(raw: unknown, known: Floor4Custom, strict: boolean, blank = false): Floor4Custom | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    if (strict) throw new LayoutError("Send the layout as an object with a list for each card.");
    return null;
  }
  const out = {} as Floor4Custom;
  const used = new Set<string>();
  for (const group of FLOOR4_GROUPS) {
    const list = (raw as Record<string, unknown>)[group.key];
    const fail = (message: string) => {
      if (strict) throw new LayoutError(`${group.title}: ${message}`);
      return null;
    };
    if (!Array.isArray(list)) return fail("the list is missing.");
    if (list.length < 1 && !(blank && group.key !== "kpis")) return fail(`keep at least one ${group.one}.`);
    if (list.length > group.max) return fail(`at most ${group.max} ${group.many} fit on the page.`);
    const names = new Set<string>();
    const items: Floor4Item[] = [];
    for (const entry of list) {
      const e = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>;
      const name = label(e.label);
      if (!name) return fail("give every element a name.");
      if (name.length > FLOOR4_LABEL_MAX) return fail(`a name can have at most ${FLOOR4_LABEL_MAX} characters.`);
      if (names.has(name.toLowerCase())) return fail(`“${name}” is there two times. Give each element its own name.`);
      names.add(name.toLowerCase());
      const old = typeof e.id === "string" && ITEM_ID.test(e.id) && !used.has(e.id) ? (known[group.key].find((k) => k.id === e.id) ?? FIRST[group.key].find((k) => k.id === e.id)) : undefined;
      // A saved file is read with its own ids; a list that is sent can only keep ids of the layout in use.
      const id = old?.id ?? (!strict && typeof e.id === "string" && ITEM_ID.test(e.id) && e.id.startsWith(group.prefix) && !used.has(e.id) ? e.id : `${group.prefix}x${randomBytes(5).toString("hex")}`);
      used.add(id);
      const item: Floor4Item = { id, label: name };
      if (group.key === "kpis") item.kind = old?.kind ?? (e.kind === "energy" ? "energy" : "average");
      items.push(item);
    }
    out[group.key] = items;
  }
  return out;
}

function customOf(organisation: string | undefined): Floor4Custom | null {
  if (!organisation) return null;
  const saved = readAll()[organisation]?.custom;
  if (added(organisation)) return (saved ? clean(saved, BLANK, false, true) : null) ?? BLANK;
  return saved ? clean(saved, floor4Custom(), false) : null;
}

const ZONE_ID = /^[A-Za-z0-9-]{1,40}$/;
const COLOR = /^#[0-9A-Fa-f]{6}$/;

/** The zones as they may be saved; the same rules for ids as the lists. A box is kept inside the drawing. */
function cleanZones(raw: unknown, known: Floor4Zone[], strict: boolean, blank = false): Floor4Zone[] | null {
  const fail = (message: string) => {
    if (strict) throw new LayoutError(`Floor plan: ${message}`);
    return null;
  };
  if (!Array.isArray(raw)) return fail("send the zones as a list.");
  if (raw.length < 1 && !blank) return fail("keep at least one zone.");
  if (raw.length > FLOOR4_ZONE_MAX) return fail(`at most ${FLOOR4_ZONE_MAX} zones fit on the plan.`);
  // An added floor has no first-drawn zones.
  const first: Floor4Zone[] = blank ? [] : FLOOR4_LAYOUT.zones;
  const names = new Set<string>();
  const used = new Set<string>();
  const zones: Floor4Zone[] = [];
  for (const entry of raw) {
    const e = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>;
    const title = label(e.title);
    if (!title) return fail("give every zone a name.");
    if (title.length > FLOOR4_ZONE_NAME_MAX) return fail(`a zone name can have at most ${FLOOR4_ZONE_NAME_MAX} characters.`);
    if (names.has(title.toLowerCase())) return fail(`“${title}” is there two times. Give each zone its own name.`);
    names.add(title.toLowerCase());
    if (typeof e.color !== "string" || !COLOR.test(e.color)) return fail(`${title}: the colour cannot be used.`);
    if (typeof e.x !== "number" || typeof e.y !== "number" || !Number.isFinite(e.x) || !Number.isFinite(e.y)) return fail(`${title}: the place of the box cannot be used.`);
    const free = typeof e.id === "string" && ZONE_ID.test(e.id) && !used.has(e.id) ? e.id : "";
    const old = free ? (known.find((k) => k.id === free) ?? first.find((k) => k.id === free)) : undefined;
    const id = old?.id ?? (!strict && free ? free : `zx${randomBytes(5).toString("hex")}`);
    used.add(id);
    const within = (value: number, low: number, high: number) => Math.round(Math.min(high, Math.max(low, value)) * 10) / 10;
    // The boundary: left out, a zone keeps the one it has; else no corner, or 3 and more, each inside the drawing.
    let area: [number, number][] = old?.area ?? [];
    if (e.area !== undefined) {
      if (!Array.isArray(e.area) || (e.area.length !== 0 && e.area.length < 3) || e.area.length > FLOOR4_AREA_MAX) return fail(`${title}: a boundary has 3 to ${FLOOR4_AREA_MAX} corners.`);
      area = [];
      for (const corner of e.area) {
        if (!Array.isArray(corner) || corner.length !== 2 || !corner.every((n) => typeof n === "number" && Number.isFinite(n))) return fail(`${title}: a corner of the boundary cannot be used.`);
        area.push([within(corner[0], FLOOR4_PLAN_VIEW.x, FLOOR4_PLAN_VIEW.x + FLOOR4_PLAN_VIEW.width), within(corner[1], FLOOR4_PLAN_VIEW.y, FLOOR4_PLAN_VIEW.y + FLOOR4_PLAN_VIEW.height)]);
      }
    }
    // A first-drawn boundary that comes back as it was is kept exactly (its corners are finer than the rounding).
    const drawn = first.find((k) => k.id === id)?.area;
    if (drawn && drawn.length === area.length && drawn.every((p, i) => Math.abs(p[0] - area[i][0]) <= 0.06 && Math.abs(p[1] - area[i][1]) <= 0.06)) area = drawn;
    zones.push({
      id,
      title,
      color: e.color.toUpperCase(),
      x: within(e.x, FLOOR4_PLAN_VIEW.x, FLOOR4_PLAN_VIEW.x + FLOOR4_PLAN_VIEW.width - FLOOR4_ZONE_BOX.width),
      y: within(e.y, FLOOR4_PLAN_VIEW.y, FLOOR4_PLAN_VIEW.y + FLOOR4_PLAN_VIEW.height - FLOOR4_ZONE_BOX.height),
      area,
    });
  }
  return zones;
}

function zonesOf(organisation: string | undefined): Floor4Zone[] | null {
  if (!organisation) return null;
  const saved = readAll()[organisation]?.zones;
  if (added(organisation)) return (saved ? cleanZones(saved, [], false, true) : null) ?? [];
  return saved ? cleanZones(saved, FLOOR4_LAYOUT.zones, false) : null;
}

/** A saved design in the shape the page draws; anything else is no design. Only the server writes one. */
function designOf(raw: unknown): FloorDesign | null {
  const d = raw as FloorDesign | null | undefined;
  const box = (b: unknown) => typeof b === "object" && b !== null && ["x", "y", "w", "h"].every((k) => typeof (b as Record<string, unknown>)[k] === "number");
  if (!d || d.v !== 1 || typeof d.frame?.w !== "number" || typeof d.frame?.h !== "number" || !Array.isArray(d.sections) || !Array.isArray(d.areas) || !Array.isArray(d.notes)) return null;
  if (d.plan !== null && !box(d.plan)) return null;
  if (!d.sections.every((s) => typeof s.id === "string" && typeof s.title === "string" && box(s.box) && Array.isArray(s.items) && s.items.every((i) => typeof i.id === "string" && typeof i.label === "string" && box(i.box)))) return null;
  if (!d.areas.every((a) => typeof a.id === "string" && typeof a.name === "string" && box(a.box))) return null;
  // A zone or a reading box that is not in its shape is left out; the name stays.
  return { ...d, planCard: d.plan && box(d.planCard?.box) ? d.planCard : undefined, areas: d.areas.map((a) => areaShape(a, d.frame, false) ?? { id: a.id, name: a.name, box: a.box }) };
}

const DESIGN_COLOR = /^#[0-9a-f]{6}$/i;
const tenth = (n: number) => Math.round(n * 10) / 10;
const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** A box on the design, kept inside its frame; null: not a box, or nothing of it is left inside. */
function frameBox(raw: unknown, frame: { w: number; h: number }): DesignBox | null {
  const b = raw as Partial<DesignBox> | null | undefined;
  if (!b || !fin(b.x) || !fin(b.y) || !fin(b.w) || !fin(b.h)) return null;
  const x = Math.min(Math.max(b.x, 0), frame.w);
  const y = Math.min(Math.max(b.y, 0), frame.h);
  const w = Math.min(b.x + b.w, frame.w) - x;
  const h = Math.min(b.y + b.h, frame.h) - y;
  return w >= 1 && h >= 1 ? { x: tenth(x), y: tenth(y), w: tenth(w), h: tenth(h) } : null;
}

/**
 * An area as it is kept: its zone (a colour and 3 to DESIGN_OUTLINE_MAX corners) and its reading boxes inside the
 * frame. `strict`: a zone or box that is not right is an error (what a user sent); else it is left out (what was saved).
 */
function areaShape(a: DesignArea, frame: { w: number; h: number }, strict: boolean): DesignArea | null {
  const fail = (why: string) => {
    if (strict) throw new LayoutError(`${a.name || "A zone"}: ${why}`);
    return undefined;
  };
  const box = frameBox(a.box, frame);
  if (!box) return strict ? (fail("its name is not on the plan."), null) : null;
  let zone: DesignZone | undefined;
  if (a.zone !== undefined && a.zone !== null) {
    const z = a.zone as Partial<DesignZone>;
    const outline = Array.isArray(z.outline) ? z.outline.filter((p): p is [number, number] => Array.isArray(p) && fin(p[0]) && fin(p[1])) : [];
    if (typeof z.color !== "string" || !DESIGN_COLOR.test(z.color)) fail("its colour is not a colour.");
    else if (outline.length < 3 || outline.length !== (z.outline as unknown[]).length) fail("its boundary needs at least 3 corners.");
    else if (outline.length > DESIGN_OUTLINE_MAX) fail(`its boundary can have at most ${DESIGN_OUTLINE_MAX} corners.`);
    else zone = { color: z.color.toUpperCase(), outline: outline.map(([x, y]) => [tenth(Math.min(Math.max(x, 0), frame.w)), tenth(Math.min(Math.max(y, 0), frame.h))]) };
  }
  let slots: DesignArea["slots"];
  if (a.slots !== undefined && a.slots !== null) {
    if (typeof a.slots !== "object") fail("its reading boxes are not a list.");
    else
      for (const kind of DESIGN_READINGS) {
        const raw = (a.slots as Record<string, unknown>)[kind] as Partial<DesignSlot> | undefined;
        if (raw === undefined || raw === null) continue;
        const slotBox = frameBox(raw.box, frame);
        if (!slotBox || slotBox.w < 8 || slotBox.h < 6) {
          fail(`its ${kind} box is too small or not on the plan.`);
          continue;
        }
        const textX = fin(raw.textX) ? tenth(Math.min(Math.max(raw.textX, 0), slotBox.w - 4)) : 0;
        (slots ??= {})[kind] = { box: slotBox, textX, ...(raw.drawn === true ? { drawn: true } : {}) };
      }
  }
  return { id: a.id, name: a.name, box, ...(zone ? { zone } : {}), ...(slots ? { slots } : {}), ...(a.showName === true ? { showName: true } : {}) };
}

/** The id of a new area of a design. */
const designAreaId = () => `da${randomBytes(5).toString("hex")}`;
const DESIGN_AREA_ID = /^da[a-f0-9]{10}$/;

/** The layout of an organisation's 4th-floor page: its own lists and zones when it saved any, else the first-drawn layout. */
export function readFloor4Layout(organisation: string | undefined): Floor4Layout {
  const base = applyFloor4Custom(customOf(organisation), zonesOf(organisation));
  const saved = organisation ? readAll()[organisation] : undefined;
  const design = added(organisation) ? designOf(saved?.design) : null;
  const layout = design ? { ...base, design } : base;
  if (!saved?.places && !saved?.extras) return layout;
  const extras = cleanExtras(saved.extras, false);
  return { ...layout, extras, places: cleanPlaces(saved.places, { ...layout, extras }, false) };
}

const EXTRA_ID = /^extra-[a-z0-9]{6,20}$/;
/** The equipment with no dashboard card, as it may be saved. An entry that stays keeps its id, and so its place. */
function cleanExtras(raw: unknown, strict: boolean): Floor4Extra[] {
  if (raw === undefined && !strict) return [];
  if (!Array.isArray(raw)) {
    if (strict) throw new LayoutError("Send the other equipment as a list.");
    return [];
  }
  if (raw.length > FLOOR4_EXTRA_MAX) {
    if (strict) throw new LayoutError(`At most ${FLOOR4_EXTRA_MAX} other pieces of equipment can be kept.`);
    raw = raw.slice(0, FLOOR4_EXTRA_MAX);
  }
  const used = new Set<string>();
  const extras: Floor4Extra[] = [];
  for (const entry of raw as unknown[]) {
    const e = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>;
    const name = label(e.label);
    const category = label(e.category) || "Other";
    if (!name) {
      if (strict) throw new LayoutError("Give every piece of equipment a name.");
      continue;
    }
    if (name.length > FLOOR4_LABEL_MAX || category.length > FLOOR4_CATEGORY_MAX) {
      if (strict) throw new LayoutError(`An equipment name can have at most ${FLOOR4_LABEL_MAX} characters, and its category at most ${FLOOR4_CATEGORY_MAX}.`);
      continue;
    }
    const id = typeof e.id === "string" && EXTRA_ID.test(e.id) && !used.has(e.id) ? e.id : `extra-${randomBytes(5).toString("hex")}`;
    used.add(id);
    extras.push({ id, label: name, category });
  }
  return extras;
}

/** The places as they may be saved: only of equipment that is on the floor, inside the drawing, and in a zone that is on the plan. */
function cleanPlaces(raw: unknown, layout: Floor4Layout, strict: boolean): Record<string, Floor4Place> {
  const places: Record<string, Floor4Place> = {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    if (strict && raw !== undefined) throw new LayoutError("Send the places as an object, one entry for each piece of equipment.");
    return places;
  }
  const known = new Set(floor4EquipmentList(layout).map((e) => e.id));
  for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
    const e = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>;
    if (!known.has(id) || typeof e.x !== "number" || typeof e.y !== "number" || !Number.isFinite(e.x) || !Number.isFinite(e.y)) {
      if (strict && known.has(id)) throw new LayoutError("A place needs an x and a y on the plan.");
      continue;
    }
    const zone = typeof e.zone === "string" && layout.zones.some((z) => z.id === e.zone) ? e.zone : undefined;
    places[id] = { x: Math.round(Math.min(FLOOR4_PLAN_VIEW.x + FLOOR4_PLAN_VIEW.width, Math.max(FLOOR4_PLAN_VIEW.x, e.x))), y: Math.round(Math.min(FLOOR4_PLAN_VIEW.y + FLOOR4_PLAN_VIEW.height, Math.max(FLOOR4_PLAN_VIEW.y, e.y))), ...(zone ? { zone } : {}) };
  }
  return places;
}

/** Refuses a save that would take an element off the floor when the person has not the Delete right. */
function keep(session: Saver, before: Floor4Layout, after: Floor4Layout) {
  const why = refusedDeletion(session, layoutElements(before), layoutElements(after));
  if (why) throw new LayoutError(why, NO_DELETE_STATUS);
}

/**
 * The zones, lists and places are a floor's layout built by hand. A floor drawn from a design with cards
 * is changed with EDIT DESIGN, so they are refused there; a floor whose design is its plan alone (no card)
 * is built by hand from that plan: the first save of them takes the design away, and the picture stays.
 */
function byHand(organisation: string): Partial<SavedOrg> {
  const design = readFloor4Layout(organisation).design;
  if (!design) return {};
  if (design.sections.length) throw new LayoutError("This floor is drawn from its uploaded design. Change it with EDIT DESIGN, or upload a picture of a floor plan to build it by hand.");
  return { design: undefined };
}

/**
 * Saves where the equipment stands on the plan, and the equipment with no dashboard card (EDIT FLOOR
 * LAYOUT). `extras` left out keeps the saved ones. Names and places only: no device, sensor or mapping is read or changed.
 */
export function saveFloor4Places(session: Saver, sent: { places?: unknown; extras?: unknown }): Floor4Layout {
  if (!session.organisation) throw new LayoutError("Your organisation is not known, so the floor layout cannot be saved. Sign in again with a new SSO token.");
  const drop = byHand(session.organisation);
  const layout = readFloor4Layout(session.organisation);
  const extras = sent.extras === undefined ? layout.extras : cleanExtras(sent.extras, true);
  const places = cleanPlaces(sent.places ?? {}, { ...layout, design: null, extras }, true);
  keep(session, layout, { ...layout, design: null, extras });
  writeOrg(session.organisation, (old) => ({ ...old, ...drop, extras, places }));
  return readFloor4Layout(session.organisation);
}

/** What the last reading of the floor's picture found, as it was kept, or null. */
export function readFloor4Detected(organisation: string | undefined): unknown {
  return (organisation ? readAll()[organisation]?.detected : null) ?? null;
}
export function keepFloor4Detected(organisation: string, detected: unknown) {
  writeOrg(organisation, (old) => ({ ...old, detected }));
}

/** Saves the zones of the floor plan an organisation's user sent, and gives the layout with them. */
export function saveFloor4Zones(session: Saver, sent: unknown): Floor4Layout {
  if (!session.organisation) throw new LayoutError("Your organisation is not known, so the floor plan cannot be saved. Sign in again with a new SSO token.");
  const drop = byHand(session.organisation);
  const layout = readFloor4Layout(session.organisation);
  const zones = cleanZones(sent, layout.zones, true, added(session.organisation)) as Floor4Zone[];
  keep(session, layout, { ...layout, design: null, zones: zones as Floor4Layout["zones"] });
  writeOrg(session.organisation, (old) => ({ ...old, ...drop, zones }));
  return readFloor4Layout(session.organisation);
}

/** Saves the lists an organisation's user sent, and gives the layout made from them. */
export function saveFloor4Layout(session: Saver, sent: unknown): Floor4Layout {
  if (!session.organisation) throw new LayoutError("Your organisation is not known, so the layout cannot be saved. Sign in again with a new SSO token.");
  const drop = byHand(session.organisation);
  const layout = readFloor4Layout(session.organisation);
  const custom = clean(sent, floor4Custom(layout), true, added(session.organisation)) as Floor4Custom;
  keep(session, layout, { ...applyFloor4Custom(custom, layout.zones), extras: layout.extras });
  writeOrg(session.organisation, (old) => ({ ...old, ...drop, custom }));
  return readFloor4Layout(session.organisation);
}

/**
 * An added floor that is still empty starts as a complete dashboard: the standard layout (the one
 * the 4th floor was first drawn with): its zones with their boundaries, the lists of its cards and
 * its plan drawing. Names and layout only: no device, sensor or mapping is copied, so every element
 * starts unmapped. Refused once the floor has a zone or equipment of its own.
 */
export function startFloorFromStandard(session: { organisation?: string }): { layout: Floor4Layout; image: string } {
  if (!session.organisation) throw new LayoutError("Your organisation is not known, so the layout cannot be saved. Sign in again with a new SSO token.");
  if (!added(session.organisation)) throw new LayoutError("Only a floor that was added can start from the standard layout.");
  const now = readFloor4Layout(session.organisation);
  if (now.zones.length || floor4EquipmentList(now).length) throw new LayoutError("This floor already has zones or equipment. The standard layout is only for a floor that is still empty.");
  if (now.design && (now.design.sections.length || now.design.areas.length)) throw new LayoutError("This floor is drawn from its own design. The standard layout is only for a floor that is still empty.");
  const drawing = readFileSync(/* turbopackIgnore: true */ path.join(process.cwd(), "public", "dashboard", "floorplan-4.svg"));
  const image = saveFloor4Image(session, drawing);
  writeOrg(session.organisation, (old) => ({ ...old, design: undefined, custom: floor4Custom(), zones: FLOOR4_LAYOUT.zones.map((z) => ({ id: z.id, title: z.title, color: z.color, x: z.x, y: z.y, area: z.area })), places: {}, extras: [] }));
  return { layout: readFloor4Layout(session.organisation), image };
}

/* A floor drawn from its uploaded design. */

/**
 * An added floor takes the design read from its uploaded picture (designReader.ts): `picture` (the plan
 * of the design, or the picture itself when it has no plan) becomes its picture, and the design its page.
 * The floor's own lists, zones and equipment places go: the design is its whole layout. Names and layout
 * only: no device, sensor or mapping is read or changed here.
 */
export function saveFloorDesign(session: Saver, design: FloorDesign, picture: Buffer): Floor4Layout {
  if (!session.organisation) throw new LayoutError("Your organisation is not known, so the design cannot be saved. Sign in again with a new SSO token.");
  if (!added(session.organisation)) throw new LayoutError("Only a floor that was added can be drawn from a design.");
  const now = readFloor4Layout(session.organisation);
  // A floor that is still empty (only the headline cards every new floor starts with) loses nothing by its first design.
  if (now.design || now.zones.length || floor4EquipmentList(now).length) keep(session, now, { ...now, design });
  saveFloor4Image(session, picture);
  writeOrg(session.organisation, (old) => ({ ...old, design, custom: undefined, zones: [], places: {}, extras: [], detected: undefined }));
  return readFloor4Layout(session.organisation);
}

/**
 * Changes a floor's design as its user checked it: the names of its cards, tiles and plan names, what
 * each card's tiles are, and which of them stay. Places and colours stay as the design draws them.
 * `sent` is { sections: [{ id, title, kind, items: [{ id, label }], notes: [{ id, text }] }], areas: [{ id, name }] }:
 * a card, tile or name that is left out is taken away (which needs the Delete right). `notes` are the headings of a table or a unit: the places under
 * a heading that is changed (or a tile that is the unit of others) take its new name, and keep their id and mapping.
 */
export function editFloorDesign(session: Saver, sent: unknown): Floor4Layout {
  if (!session.organisation) throw new LayoutError("Your organisation is not known, so the design cannot be saved. Sign in again with a new SSO token.");
  const floor = readFloor4Layout(session.organisation);
  const { design } = floor;
  if (!design) throw new LayoutError("This floor is not drawn from a design. Upload a design first.");
  const body = (typeof sent === "object" && sent !== null ? sent : {}) as { sections?: unknown; areas?: unknown };
  if (!Array.isArray(body.sections) || !Array.isArray(body.areas)) throw new LayoutError("Send the design's cards and plan names as lists.");
  const named = (raw: unknown, what: string) => {
    const name = label(raw);
    if (!name) throw new LayoutError(`Give every ${what} a name.`);
    if (name.length > DESIGN_LABEL_MAX) throw new LayoutError(`A name can have at most ${DESIGN_LABEL_MAX} characters.`);
    return name;
  };
  const byId = <T,>(list: unknown[]) => new Map(list.filter((e): e is T & { id: string } => typeof e === "object" && e !== null && typeof (e as { id?: unknown }).id === "string").map((e) => [e.id, e]));
  const sentSections = byId<{ title?: unknown; kind?: unknown; items?: unknown; notes?: unknown }>(body.sections);
  const sentAreas = byId<{ name?: unknown }>(body.areas);
  const sections = design.sections.flatMap((s) => {
    const e = sentSections.get(s.id);
    if (!e) return [];
    const title = named(e.title, "card");
    const kind = DESIGN_KINDS.find((k) => k.kind === e.kind)?.kind ?? s.kind;
    const sentItems = byId<{ label?: unknown }>(Array.isArray(e.items) ? e.items : []);
    const sentNotes = byId<{ text?: unknown }>(Array.isArray(e.notes) ? e.notes : []);
    const notes = s.notes?.map((n) => (sentNotes.has(n.id) ? { ...n, text: named(sentNotes.get(n.id)?.text, "heading") } : n));
    // What a heading or a unit was called, and its new name.
    const renamed = new Map<string, string>();
    s.notes?.forEach((n, k) => notes![k].text !== n.text && renamed.set(n.text, notes![k].text));
    const items = s.items.flatMap((i) => {
      if (!sentItems.has(i.id)) return [];
      const next = named(sentItems.get(i.id)?.label, "tile");
      if (!i.bare && !i.group && next !== i.label && s.items.some((o) => o.group === i.label)) renamed.set(i.label, next);
      return [{ ...i, label: i.bare ? i.label : next }];
    }).map((i) => ({ ...i, ...(i.group && renamed.has(i.group) ? { group: renamed.get(i.group) } : {}), ...(i.bare && renamed.has(i.label) ? { label: renamed.get(i.label) as string } : {}) }));
    return [{ ...s, title, kind, items, ...(notes ? { notes } : {}) }];
  });
  const areas = design.areas.flatMap((a) => (sentAreas.has(a.id) ? [{ ...a, name: named(sentAreas.get(a.id)?.name, "name on the plan") }] : []));
  keep(session, floor, { ...floor, design: { ...design, sections, areas } });
  writeOrg(session.organisation, (old) => ({ ...old, design: { ...design, sections, areas, legend: legendAfter(design, areas) } }));
  return readFloor4Layout(session.organisation);
}

/**
 * Saves the zones of a design floor as the user drew them (EDIT FLOOR LAYOUT): `sent` is { areas: [{ id, name, box,
 * zone: { color, outline }, slots: { temperature: { box, textX }, humidity }, showName }] }, in the design's units.
 * An area sent with the id of one of the design's areas keeps it, and with it its mapping; one left out is taken
 * away (which needs the Delete right). The cards and tiles of the design do not change. Layout only: no device or sensor is read or changed.
 */
export function saveDesignZones(session: Saver, sent: unknown): Floor4Layout {
  if (!session.organisation) throw new LayoutError("Your organisation is not known, so the zones cannot be saved. Sign in again with a new SSO token.");
  const floor = readFloor4Layout(session.organisation);
  const { design } = floor;
  if (!design) throw new LayoutError("This floor is not drawn from a design. Upload a design first.");
  const list = (typeof sent === "object" && sent !== null ? (sent as { areas?: unknown }).areas : undefined) as unknown;
  if (!Array.isArray(list)) throw new LayoutError("Send the zones as a list.");
  if (list.length > DESIGN_AREA_MAX) throw new LayoutError(`A floor can have at most ${DESIGN_AREA_MAX} zones and names.`);
  const known = new Set(design.areas.map((a) => a.id));
  const used = new Set<string>();
  const areas = list.map((raw) => {
    const e = (typeof raw === "object" && raw !== null ? raw : {}) as Partial<DesignArea> & { name?: unknown; id?: unknown };
    const name = label(e.name);
    if (!name) throw new LayoutError("Give every zone a name.");
    if (name.length > DESIGN_LABEL_MAX) throw new LayoutError(`A name can have at most ${DESIGN_LABEL_MAX} characters.`);
    const id = typeof e.id === "string" && DESIGN_AREA_ID.test(e.id) && known.has(e.id) && !used.has(e.id) ? e.id : designAreaId();
    used.add(id);
    return areaShape({ id, name, box: e.box as DesignBox, zone: e.zone, slots: e.slots, showName: e.showName === true }, design.frame, true) as DesignArea;
  });
  keep(session, floor, { ...floor, design: { ...design, areas } });
  writeOrg(session.organisation, (old) => ({ ...old, design: { ...design, areas, legend: legendAfter(design, areas) } }));
  return readFloor4Layout(session.organisation);
}

/** Build by hand: the floor's design is taken away; its picture (the plan) stays, and the zones and lists are built with the editors. */
export function dropFloorDesign(session: { organisation?: string }): Floor4Layout {
  if (!session.organisation) throw new LayoutError("Your organisation is not known, so the design cannot be changed. Sign in again with a new SSO token.");
  writeOrg(session.organisation, (old) => ({ ...old, design: undefined }));
  return readFloor4Layout(session.organisation);
}

/** The design of a floor, as saved; null when it has none. */
export const readFloorDesign = (organisation: string | undefined): FloorDesign | null => readFloor4Layout(organisation).design;

/* The picture of the floor plan. */

export const FLOOR4_IMAGE_MAX = 5 * 1024 * 1024;

/** The kinds of picture a floor plan can be; also used for the 5th floor's own picture. */
export const PLAN_IMAGE_KINDS = [
  { ext: "png", type: "image/png" },
  { ext: "jpg", type: "image/jpeg" },
  { ext: "svg", type: "image/svg+xml" },
];

/** What the bytes are, whatever the file was called: PNG, JPG or SVG; else nothing. */
export function planImageKind(bytes: Buffer) {
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return PLAN_IMAGE_KINDS[0];
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return PLAN_IMAGE_KINDS[1];
  const head = bytes.subarray(0, 4096).toString("utf8").replace(/^﻿/, "").trimStart();
  if (/^(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return PLAN_IMAGE_KINDS[2];
  return null;
}

/** The address of an organisation's own picture (with the time it was saved, so a new one is not read from a cache), or null. */
export function floor4ImageUrl(organisation: string | undefined): string | null {
  if (!organisation) return null;
  const image = readAll()[organisation]?.image;
  const floorId = floorOfKey(organisation);
  return image ? `${floorId ? `/api/floors/${floorId}` : "/api/floor4"}/image?v=${image.at}` : null;
}

/** Which picture is saved (the time it was saved at), or null when there is none. */
export const floor4ImageVersion = (organisation: string | undefined): number | null => (organisation ? (readAll()[organisation]?.image?.at ?? null) : null);

/** The bytes of an organisation's own picture, or null. */
export function readFloor4Image(organisation: string | undefined): { bytes: Buffer; type: string } | null {
  if (!organisation) return null;
  const image = readAll()[organisation]?.image;
  if (!image || !/^[a-f0-9]{32}\.(png|jpg|svg)$/.test(image.file)) return null;
  try {
    return { bytes: readFileSync(/* turbopackIgnore: true */ path.join(imageDir(), image.file)), type: image.type };
  } catch (e) {
    console.error("[floor4] could not read the layout image:", (e as Error)?.message);
    return null;
  }
}

/** Saves a new picture for the organisation. The first-drawn picture is part of the app and is never changed. */
export function saveFloor4Image(session: { organisation?: string }, bytes: Buffer): string {
  if (!session.organisation) throw new LayoutError("Your organisation is not known, so the image cannot be saved. Sign in again with a new SSO token.");
  if (bytes.length === 0) throw new LayoutError("The file is empty.");
  if (bytes.length > FLOOR4_IMAGE_MAX) throw new LayoutError("The image is larger than 5 MB.");
  const kind = planImageKind(bytes);
  if (!kind) throw new LayoutError("Use a PNG, JPG or SVG image.");
  const stem = createHash("sha256").update(session.organisation).digest("hex").slice(0, 32);
  const dir = imageDir();
  mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true });
  const name = `${stem}.${kind.ext}`;
  const draft = path.join(dir, `${name}.${process.pid}.tmp`);
  writeFileSync(/* turbopackIgnore: true */ draft, bytes, { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, path.join(dir, name));
  // An earlier picture of another kind is not kept.
  for (const other of PLAN_IMAGE_KINDS) if (other.ext !== kind.ext) rmSync(/* turbopackIgnore: true */ path.join(dir, `${stem}.${other.ext}`), { force: true });
  writeOrg(session.organisation, (old) => ({ ...old, image: { file: name, type: kind.type, at: Date.now() } }));
  return floor4ImageUrl(session.organisation) as string;
}

/** Back to the first-drawn picture: the organisation's own is taken away. */
export function resetFloor4Image(session: { organisation?: string }) {
  if (!session.organisation) throw new LayoutError("Your organisation is not known, so the image cannot be changed. Sign in again with a new SSO token.");
  if (added(session.organisation)) throw new LayoutError("This floor has no built-in picture to go back to. Upload another picture to change it.");
  const image = readAll()[session.organisation]?.image;
  if (!image) return;
  writeOrg(session.organisation, (old) => ({ ...old, image: undefined }));
  if (/^[a-f0-9]{32}\.(png|jpg|svg)$/.test(image.file)) rmSync(/* turbopackIgnore: true */ path.join(imageDir(), image.file), { force: true });
}

/** Delete Dashboard: takes away the saved lists of the cards kept under a key (the 4th floor's organisation, or an added floor). The zones and the picture of the floor stay. */
export function forgetFloor4Lists(key: string) {
  const old = readAll()[key];
  if (!old || !("custom" in old)) return;
  writeOrg(key, (kept) => {
    const next = { ...kept };
    delete next.custom;
    return next;
  });
}

/**
 * Takes away everything kept for an added floor: its lists, zones and picture. `key` is the floor's own key.
 * The 4th floor's (`key` is then the organisation) go only when its building is deleted, which `builtIn` says.
 */
export function forgetFloor4Layout(key: string, builtIn = false) {
  if (!builtIn && !added(key)) return;
  const all = readAll();
  const image = all[key]?.image;
  if (!(key in all)) return;
  delete all[key];
  const target = file();
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ organisations: all }, null, 1), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
  if (image && /^[a-f0-9]{32}\.(png|jpg|svg)$/.test(image.file)) rmSync(/* turbopackIgnore: true */ path.join(imageDir(), image.file), { force: true });
}
