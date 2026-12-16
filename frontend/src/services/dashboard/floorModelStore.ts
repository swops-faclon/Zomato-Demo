import "server-only";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { readPlanWords } from "./designReader";
import type { Floor4Layout, Floor4Place } from "./floor4";
import { floor4ImageVersion, LayoutError, readFloor4Image, readFloor4Layout, saveFloor4Places } from "./floor4Layout";
import { areaOf, blankModel, boundsOf, countModel, MODEL_MAX, MODEL_W, ROOM_KINDS, ROOM_NAME_MAX, TABLE_KINDS, type FloorModel, type FloorModelView, type ModelBox, type ModelPlace, type ModelReport, type ModelVersion, type Pt } from "./floorModel";
import { floorOfKey } from "./floors";
import { NO_DELETE, NO_DELETE_STATUS, refusedDeletion, type Elements, type Saver } from "./keptElements";
import { floorTree, modelZones, planMap } from "./floorTree";
import { findPlan, joinModels, lanesOf, READ_W, readPlanModel } from "./planModel";

/**
 * The 3D model of each floor, read from that floor's own picture and corrected by its administrators.
 *
 * Kept on the server (data/floor-models, out of git): one file for each floor, under the floor's own key (the
 * organisation, then the floor: floors.ts), so no floor, location or organisation reads or changes another's.
 * A floor's file holds its published model, the draft being corrected, and the last versions.
 *
 * Reading starts by itself: when a floor is added or gets another picture, and when its 3D view is opened with no model
 * of its picture yet. A model that was read with certainty is published at once; any other waits as a draft for an
 * administrator's check. No device, sensor, mapping or zone is kept here: they are the dashboard's (floorTree.ts).
 */
const dir = () => process.env.FLOOR_MODELS_DIR || path.join(path.dirname(process.env.FLOOR4_LAYOUT_FILE || path.join(process.cwd(), "data", "floor4-layout.json")), "floor-models");
const HISTORY = 10;
const EXTRA_PICTURES = 5;
/** How much the proportions of two pictures of one floor may differ. */
const SAME_FLOOR = 0.12;
/** With this many chairs found, the size of the furniture is known well. */
const ENOUGH_CHAIRS = 60;

export class ModelError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

interface SavedVersion extends ModelVersion {
  image: number;
  model: FloorModel;
}
interface Saved {
  v: 1;
  /** The picture the model was read from (floor4ImageVersion; 0: the standard drawing of the app). */
  image: number;
  error?: string;
  /** What the reading knows of itself. */
  facts: { bounded: boolean; chairs: number; covered: number } | null;
  /** The plan's lines: where they lie (the model's units) and when they were written. */
  lines: { x: number; y: number; w: number; h: number; at: number } | null;
  published: { version: number; model: FloorModel } | null;
  /** `places`: a standard floor's places of equipment when this draft was saved. When they were changed since (EDIT FLOOR LAYOUT), the newer ones count. */
  draft: { model: FloorModel; how: "read" | "edited"; places?: string } | null;
  history: SavedVersion[];
  /** Models of the further pictures of the floor, joined to the first one's whenever it is read again. */
  extra: FloorModel[];
  stamp: number;
}

const stem = (key: string) => createHash("sha256").update(key).digest("hex").slice(0, 32);
const fileOf = (key: string) => path.join(dir(), `${stem(key)}.json`);
const linesOf = (key: string) => path.join(dir(), `${stem(key)}.png`);

function load(key: string): Saved | null {
  const target = fileOf(key);
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return null;
    const saved = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as Saved;
    return saved?.v === 1 && Array.isArray(saved.history) ? saved : null;
  } catch (e) {
    console.error("[floor-model] could not read a saved model:", (e as Error)?.message);
    return null;
  }
}

function put(target: string, bytes: string | Buffer) {
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, bytes, { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
}
/** Saves a floor's model. The stamp always moves on, so an editor that holds an older one is told. */
function store(key: string, saved: Omit<Saved, "stamp">, before: number): Saved {
  const next: Saved = { ...saved, stamp: Math.max(Date.now(), before + 1) };
  put(fileOf(key), JSON.stringify(next));
  return next;
}

/** Takes away everything kept of an added floor's model. `key` is the floor's own key. */
export function forgetFloorModel(key: string) {
  for (const target of [fileOf(key), linesOf(key)]) rmSync(/* turbopackIgnore: true */ target, { force: true });
}

/* ---------- reading the picture ---------- */

interface Picture {
  bytes: Buffer;
  svg: boolean;
  image: number;
}
/** The picture of a floor's plan: its own, or the standard drawing for the 4th floor without one. null: there is no plan to read. */
function pictureOf(key: string, layout: Floor4Layout): Picture | null {
  if (layout.design && !layout.design.plan) return null;
  const image = floor4ImageVersion(key);
  if (image !== null) {
    const own = readFloor4Image(key);
    return own ? { bytes: own.bytes, svg: own.type === "image/svg+xml", image } : null;
  }
  if (floorOfKey(key) !== null) return null;
  return { bytes: readFileSync(/* turbopackIgnore: true */ path.join(process.cwd(), "public", "dashboard", "floorplan-4.svg")), svg: true, image: 0 };
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** What the page or the design put over the plan, as parts of the picture (0 to 1): the names of its zones and their reading boxes. */
function coversOf(layout: Floor4Layout): Box[] {
  const { design } = layout;
  if (!design?.plan) return [];
  const p = design.plan;
  const box = (b: { x: number; y: number; w: number; h: number }): Box => ({ x0: (b.x - p.x) / p.w, y0: (b.y - p.y) / p.h, x1: (b.x + b.w - p.x) / p.w, y1: (b.y + b.h - p.y) / p.h });
  return design.areas.flatMap((a) => [...(a.showName ? [] : [box(a.box)]), ...Object.values(a.slots ?? {}).flatMap((s) => (s && !s.drawn ? [box(s.box)] : []))]);
}

const breathe = () => new Promise<void>((done) => setImmediate(done));

/** Reads one picture of a plan: the floor on it is found first, then read at the size the reader works at. */
async function readPicture(bytes: Buffer, svg: boolean, covers: Box[]) {
  const small = await sharp(bytes, svg ? { density: 72 } : {}).metadata();
  if (!small.width || !small.height) throw new ModelError("The picture of the floor could not be read as an image.");
  const density = svg ? 72 * Math.min(4, Math.max(1, (2 * READ_W) / small.width)) : undefined;
  const { data: whole, info: full } = await sharp(bytes, { ...(density ? { density } : {}), limitInputPixels: 80_000_000 })
    .flatten({ background: "#ffffff" })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const source = () => sharp(whole, { raw: { width: full.width, height: full.height, channels: 3 } });
  const px = (list: Box[], k: { w: number; h: number; x: number; y: number }) => list.map((b) => ({ x0: b.x0 * k.w - k.x, y0: b.y0 * k.h - k.y, x1: b.x1 * k.w - k.x, y1: b.y1 * k.h - k.y }));

  const look = await source().resize(1200).raw().toBuffer({ resolveWithObject: true });
  const found = await findPlan({ rgb: look.data, W: look.info.width, H: look.info.height }, px(covers, { w: look.info.width, h: look.info.height, x: 0, y: 0 }), breathe);
  const crop = { x: 0, y: 0, w: full.width, h: full.height };
  if (found) {
    const q = full.width / look.info.width;
    const m = full.width * 0.012;
    crop.x = Math.max(0, Math.floor(found.x0 * q - m));
    crop.y = Math.max(0, Math.floor(found.y0 * q - m));
    crop.w = Math.min(full.width - crop.x, Math.ceil((found.x1 - found.x0) * q + 2 * m));
    crop.h = Math.min(full.height - crop.y, Math.ceil((found.y1 - found.y0) * q + 2 * m));
  }
  // The names on the plan. A plan whose words cannot be read still has its rooms, without their names.
  // A chair is often drawn as a small round box, which a text reader takes for an O or a 0: that is no word.
  const words = (await readPlanWords(bytes, svg).catch((e) => {
    console.error("[floor-model] could not read the words of a plan:", (e as Error)?.message);
    return [];
  })).filter((w) => !/^[oO0QDCUu()[\]{}°.]+$/.test(w.text));
  const width = Math.round(Math.min(READ_W, Math.sqrt((5_400_000 * crop.w) / crop.h)));
  const unit = MODEL_W / full.width;
  const readAt = async (wide: number) => {
    const { data, info } = await source().extract({ left: crop.x, top: crop.y, width: crop.w, height: crop.h }).resize(wide).raw().toBuffer({ resolveWithObject: true });
    const s = info.width / crop.w;
    const at = { w: full.width * s, h: full.height * s, x: crop.x * s, y: crop.y * s };
    const hints = { covers: px(covers, at), words: px(words, at).map((b, i) => ({ ...b, text: words[i].text })).filter((w) => w.x1 > 0 && w.y1 > 0 && w.x0 < info.width && w.y0 < info.height) };
    return { info, read: await readPlanModel({ rgb: data, W: info.width, H: info.height }, hints, { x: crop.x * unit, y: crop.y * unit, k: unit / s, height: Math.round(full.height * unit * 10) / 10 }, breathe) };
  };
  const first = await readAt(width);
  let { read } = first;
  // A small floor is drawn with large furniture, and a very large one with small furniture. When few chairs are found,
  // the plan is read in another size too, and the reading that finds clearly more of them is kept.
  for (const k of [0.66, 0.45, 1.45]) {
    if (read.chairs >= ENOUGH_CHAIRS || (k > 1 && (read.chairs >= 12 || crop.w < width * k))) break;
    const other = (await readAt(Math.round(width * k))).read;
    if (other.chairs > read.chairs * 1.15 + 3) read = other;
  }
  const { info } = first;
  const png = await sharp(Buffer.from(first.read.lines), { raw: { width: info.width, height: info.height, channels: 1 } }).toColourspace("b-w").png({ compressionLevel: 9 }).toBuffer();
  return { ...read, png, box: { x: crop.x * unit, y: crop.y * unit, w: crop.w * unit, h: crop.h * unit } };
}

/* One reading of a floor at a time, for the whole process: the added floors' and the 4th floor's routes share it. */
const shared = globalThis as typeof globalThis & { __floorModelReads?: Map<string, Promise<void>> };
const running = (shared.__floorModelReads ??= new Map());

/** Reads the floor's picture and keeps the model of it. A model that was read with certainty is published when the picture has none yet. */
function read(key: string, again: boolean): Promise<void> {
  const now = running.get(key);
  if (now) return now;
  const run = (async () => {
    const layout = readFloor4Layout(key);
    const picture = pictureOf(key, layout);
    if (!picture) return;
    let result: Awaited<ReturnType<typeof readPicture>> | null = null;
    let error: string | undefined;
    try {
      result = await readPicture(picture.bytes, picture.svg, coversOf(layout));
    } catch (e) {
      console.error("[floor-model] could not read a floor's picture:", (e as Error)?.message);
      error = e instanceof ModelError ? e.message : "The picture could not be read as a floor plan. Upload a clearer picture of the plan, or draw the floor with Edit 3D model.";
    }
    // The floor was removed, or got another picture, while this one was read: nothing of it is kept.
    const after = readFloor4Layout(key);
    if (pictureOf(key, after)?.image !== picture.image) return;
    const old = load(key);
    const same = old?.image === picture.image;
    const history = old?.history ?? [];
    const base = { v: 1 as const, image: picture.image, history, published: same ? (old?.published ?? null) : null, extra: same ? (old?.extra ?? []) : [] };
    if (!result) {
      // With nothing of this picture kept, an empty plan of its proportions is: an administrator can draw the floor on it.
      const kept = same ? (old?.draft ?? null) : null;
      const size = kept || base.published ? null : await sharp(picture.bytes).metadata().catch(() => null);
      const empty = size?.width && size.height ? { model: blankModel((size.height / size.width) * MODEL_W), how: "read" as const } : null;
      store(key, { ...base, error, facts: same ? (old?.facts ?? null) : null, lines: same ? (old?.lines ?? null) : null, draft: kept ?? empty }, old?.stamp ?? 0);
      return;
    }
    const last = old?.draft?.model ?? old?.published?.model ?? null;
    let model: FloorModel = result.model;
    for (const other of base.extra) model = joinModels(model, other);
    model = { ...model, equipment: last ? carried(last, model, same) : {} };
    put(linesOf(key), result.png);
    const facts = { bounded: result.bounded, chairs: result.chairs, covered: result.covered };
    const lines = { ...result.box, at: Date.now() };
    const sure = reportOf(after, model, facts).sure;
    if (sure && !base.published && !again) {
      const version = 1 + Math.max(0, ...history.map((h) => h.version));
      const entry: SavedVersion = { version, at: Date.now(), by: "", how: "read", counts: countModel(model, floorTree(after).zones.length), image: picture.image, model };
      store(key, { ...base, facts, lines, published: { version, model }, draft: null, history: [entry, ...history].slice(0, HISTORY) }, old?.stamp ?? 0);
    } else store(key, { ...base, facts, lines, draft: { model, how: "read" } }, old?.stamp ?? 0);
  })().finally(() => running.delete(key));
  running.set(key, run);
  return run;
}

/** The places of the equipment on the model read anew: kept on the same picture, moved with the boundary on another picture of the same floor. */
function carried(from: FloorModel, to: FloorModel, same: boolean): Record<string, ModelPlace> {
  if (same) return from.equipment;
  if (!alike(from.outline, to.outline)) return {};
  const a = boundsOf(from.outline);
  const b = boundsOf(to.outline);
  return Object.fromEntries(Object.entries(from.equipment).map(([id, p]) => [id, { ...p, x: b.x0 + ((p.x - a.x0) * (b.x1 - b.x0)) / Math.max(1, a.x1 - a.x0), y: b.y0 + ((p.y - a.y0) * (b.y1 - b.y0)) / Math.max(1, a.y1 - a.y0) }]));
}
function alike(a: Pt[], b: Pt[]): boolean {
  if (a.length < 3 || b.length < 3) return false;
  const [p, q] = [boundsOf(a), boundsOf(b)].map((c) => (c.x1 - c.x0) / Math.max(1, c.y1 - c.y0));
  return Math.abs(p / q - 1) <= SAME_FLOOR;
}

/** Starts reading the floor's picture when the model kept is not of it. Added floors only: the 4th floor keeps its own 3D drawing until an administrator asks for a model. */
export function ensureFloorModel(key: string | undefined): void {
  if (!key || floorOfKey(key) === null || running.has(key)) return;
  const image = floor4ImageVersion(key);
  if (image === null || load(key)?.image === image) return;
  const design = readFloor4Layout(key).design;
  if (design && !design.plan) return;
  void read(key, false).catch((e) => console.error("[floor-model] a reading stopped:", (e as Error)?.message));
}

/* ---------- what the administrator must check ---------- */

const named = (list: string[]) => (list.length > 4 ? `${list.slice(0, 4).join(", ")} and ${list.length - 4} more` : list.join(", "));
/** Worked out from the floor's dashboard of now, so a zone drawn after the picture was read takes its question away. */
function reportOf(layout: Floor4Layout, model: FloorModel, facts: Saved["facts"]): ModelReport {
  const tree = floorTree(layout);
  const zones = modelZones(tree, planMap(layout, model.height), model);
  const questions: string[] = [];
  const notes: string[] = [];
  if (facts && !facts.bounded) questions.push("The outer boundary of the floor is not clear on the picture. Check the boundary and the outer walls.");
  if (!tree.zones.length) questions.push("No zone was found on the picture. Draw the zones of this floor.");
  const open = zones.filter((z) => z.by === "pad").map((z) => z.name);
  if (open.length) questions.push(`${open.length === 1 ? "This name has" : "These names have"} no zone boundary on the picture: ${named(open)}. Draw ${open.length === 1 ? "its zone, or take it" : "their zones, or take them"} away.`);
  if (model.walls.length < 4) questions.push("Almost no wall was found on the picture. Check the walls and the rooms.");
  if (facts && facts.covered > 0.35) questions.push("A large part of the plan is covered by names or boxes on the picture. Check the rooms and furniture under them, or add a picture of the plan alone.");
  const nameless = model.rooms.filter((r) => !r.name).length;
  if (nameless) notes.push(`${nameless} of ${model.rooms.length} rooms have no name that could be read on the picture.`);
  if (facts && facts.chairs < 4) notes.push("No chairs were recognised on the picture, so the size of the furniture and people is a usual one.");
  const places = tree.equipment.filter((e) => !model.equipment[e.id]).length;
  if (places) notes.push(`${places} of ${tree.equipment.length} pieces of equipment on the dashboard have no place on the plan yet.`);
  return { sure: questions.length === 0, questions, notes, found: countModel(model, tree.zones.length) };
}

/* ---------- giving and saving ---------- */

/** A hand-built floor keeps the places of its equipment with its layout (EDIT FLOOR LAYOUT): they are put on the model from there, so there is one list of them. */
function withPlaces(layout: Floor4Layout, model: FloorModel): FloorModel {
  if (layout.design) return model;
  const map = planMap(layout, model.height);
  return { ...model, equipment: Object.fromEntries(Object.entries(layout.places ?? {}).map(([id, p]) => [id, { x: map.toModel(p.x, p.y)[0], y: map.toModel(p.x, p.y)[1], ...(p.zone ? { zone: p.zone } : {}) }])) };
}

/** The draft as it is now, with the newest places of the equipment. */
function draftOf(layout: Floor4Layout, { draft }: Saved): FloorModel | null {
  if (!draft) return null;
  return layout.design || draft.places === JSON.stringify(layout.places) ? draft.model : withPlaces(layout, draft.model);
}
/** The model an administrator works on: the draft, else the published one. */
const nowOf = (layout: Floor4Layout, saved: Saved): FloorModel | null => draftOf(layout, saved) ?? (saved.published ? withPlaces(layout, saved.published.model) : null);
const drafted = (layout: Floor4Layout, model: FloorModel): Saved["draft"] => ({ model, how: "edited", places: JSON.stringify(layout.places) });

export function floorModelView(key: string | undefined, mayEdit: boolean): FloorModelView {
  const view = viewOf(key, mayEdit);
  return { ...view, tag: createHash("sha256").update(JSON.stringify(view)).digest("hex").slice(0, 20) };
}

function viewOf(key: string | undefined, mayEdit: boolean): Omit<FloorModelView, "tag"> {
  const none: Omit<FloorModelView, "tag"> = { state: "none", model: null, version: 0, lines: null, waiting: false, mayEdit, stamp: 0 };
  if (!key) return none;
  ensureFloorModel(key);
  const layout = readFloor4Layout(key);
  const saved = load(key);
  const floorId = floorOfKey(key);
  const image = floor4ImageVersion(key) ?? (floorId === null ? 0 : null);
  if (image === null || (layout.design && !layout.design.plan)) return { ...none, error: layout.design ? "The uploaded picture of this floor has no floor plan to build a 3D model from." : undefined };
  const busy = running.has(key);
  if (!saved || saved.image !== image) return busy || floorId !== null ? { ...none, state: "reading" } : none;
  const edit = mayEdit
    ? {
        draft: draftOf(layout, saved),
        report: reportOf(layout, nowOf(layout, saved) ?? blankModel(MODEL_W), saved.facts),
        history: saved.history.map(({ version, at, by, how, counts, image: of }) => ({ version, at, by, how, counts, ...(of !== image ? { earlier: true as const } : {}) })),
        pictures: 1 + saved.extra.length,
      }
    : {};
  return {
    state: busy ? "reading" : !saved.published && (!saved.draft || (saved.error && saved.draft.how === "read")) ? "failed" : "ready",
    ...(saved.error ? { error: saved.error } : {}),
    model: saved.published ? withPlaces(layout, saved.published.model) : null,
    version: saved.published?.version ?? 0,
    lines: saved.lines ? { url: `${floorId ? `/api/floors/${floorId}` : "/api/floor4"}/model?lines=${saved.lines.at}`, x: saved.lines.x, y: saved.lines.y, w: saved.lines.w, h: saved.lines.h } : null,
    waiting: Boolean(saved.draft) && !(saved.error && saved.draft?.how === "read"),
    mayEdit,
    stamp: saved.stamp,
    ...edit,
  };
}

/** The picture of the plan's lines. */
export function floorModelLines(key: string | undefined): Buffer | null {
  if (!key || !load(key)?.lines) return null;
  try {
    return readFileSync(/* turbopackIgnore: true */ linesOf(key));
  } catch {
    return null;
  }
}

const known = (session: { organisation?: string }): string => {
  if (!session.organisation) throw new ModelError("Your organisation is not known, so the 3D model cannot be changed. Sign in again with a new SSO token.");
  return session.organisation;
};

/** The parts of a model, by kind and id, for the rule that Edit does not delete (keptElements.ts). */
const PARTS: [keyof FloorModel, string][] = [["rooms", "a room"], ["walls", "a wall"], ["doors", "a door"], ["columns", "a column"], ["stairs", "stairs"], ["lifts", "a lift"], ["tables", "a table"], ["seats", "a chair"], ["people", "a person"]];
const partsOf = (model: FloorModel): Elements => new Map(PARTS.flatMap(([kind, name]) => (model[kind] as { id: string; name?: string }[]).map((p): [string, string] => [`${kind}:${p.id}`, p.name || name])));
/** Refuses a draft or a version that would take a part off the model when the person has not the Delete right. */
function keep(session: Saver, before: FloorModel | null, after: FloorModel) {
  const why = before ? refusedDeletion(session, partsOf(before), partsOf(after)) : null;
  if (why) throw new ModelError(why, NO_DELETE_STATUS);
}

/**
 * Reads the floor's picture again. What is published stays; the new reading is a draft to check, in the place of the
 * draft (and of every part drawn by hand), so it needs the Delete right unless the reading before failed.
 */
export async function readFloorModelAgain(session: Saver): Promise<void> {
  const key = known(session);
  const had = load(key);
  if (session.mayDelete === false && had && !had.error && nowOf(readFloor4Layout(key), had)) throw new ModelError(NO_DELETE, NO_DELETE_STATUS);
  if (!pictureOf(key, readFloor4Layout(key))) throw new ModelError("This floor has no picture of its plan. Upload one first.");
  await read(key, Boolean(load(key)?.published) || floorOfKey(key) === null);
  const saved = load(key);
  if (saved?.error) throw new ModelError(saved.error);
}

/** Reads another picture of the same floor and adds to the draft what the first one does not show. */
export async function addFloorPicture(session: { organisation?: string }, bytes: Buffer, svg: boolean): Promise<void> {
  const key = known(session);
  await running.get(key);
  const before = load(key);
  const base = before ? nowOf(readFloor4Layout(key), before) : null;
  if (!before || !base) throw new ModelError("The floor’s own picture must be read first.");
  if (before.extra.length >= EXTRA_PICTURES) throw new ModelError(`A floor can have at most ${EXTRA_PICTURES} more pictures.`);
  let result: Awaited<ReturnType<typeof readPicture>>;
  try {
    result = await readPicture(bytes, svg, []);
  } catch (e) {
    console.error("[floor-model] could not read another picture:", (e as Error)?.message);
    throw new ModelError("The picture could not be read as a floor plan.");
  }
  if (!result.bounded || !alike(base.outline, result.model.outline)) throw new ModelError("This picture does not show the same floor: its outer boundary has other proportions. Nothing was added.");
  const saved = load(key);
  if (!saved || saved.image !== before.image) throw new ModelError("The floor got another picture in the meantime. Try again.", 409);
  const layout = readFloor4Layout(key);
  const now = nowOf(layout, saved) ?? base;
  store(key, { ...saved, error: undefined, draft: drafted(layout, { ...joinModels(now, result.model), equipment: now.equipment }), extra: [...saved.extra, result.model] }, saved.stamp);
}

/** What an administrator does with the model: keeps a draft, publishes, goes back to an earlier version, or drops the draft. */
export function changeFloorModel(session: Saver, sent: unknown, by: string): void {
  const key = known(session);
  const body = (typeof sent === "object" && sent !== null ? sent : {}) as { action?: unknown; model?: unknown; version?: unknown; stamp?: unknown };
  const saved = load(key);
  const layout = readFloor4Layout(key);
  const image = floor4ImageVersion(key) ?? (floorOfKey(key) === null ? 0 : null);
  if (running.has(key)) throw new ModelError("The picture of this floor is being read. Wait until it is ready.", 409);
  if (!saved || saved.image !== image) throw new ModelError("This floor has no 3D model yet.");
  if (body.stamp !== saved.stamp) throw new ModelError("The 3D model was changed in the meantime. Close the editor and open it again.", 409);
  const { stamp, ...rest } = saved;
  if (body.action === "discard") {
    if (session.mayDelete === false) throw new ModelError(NO_DELETE, NO_DELETE_STATUS);
    if (!saved.published) throw new ModelError("This draft is the only model of the floor, so it stays. Read the picture again to start anew.");
    store(key, { ...rest, draft: null }, stamp);
    return;
  }
  if (body.action === "restore") {
    const version = saved.history.find((h) => h.version === body.version && h.image === image);
    if (!version) throw new ModelError("This version is not kept, or it is of an earlier picture.");
    keep(session, nowOf(layout, saved), version.model);
    // The places of the equipment are the floor's of now: only the drawing goes back.
    store(key, { ...rest, draft: drafted(layout, { ...version.model, equipment: nowOf(layout, saved)?.equipment ?? version.model.equipment }) }, stamp);
    return;
  }
  if (body.action !== "draft" && body.action !== "publish") throw new ModelError("Send what to do with the model: draft, publish, restore or discard.");
  const model = body.model === undefined ? draftOf(layout, saved) : cleanModel(body.model, layout, saved);
  if (!model) throw new ModelError("There is no draft to publish.");
  if (body.model !== undefined) keep(session, nowOf(layout, saved), model);
  if (body.action === "draft") {
    store(key, { ...rest, error: undefined, draft: drafted(layout, model) }, stamp);
    return;
  }
  const tree = floorTree(layout);
  if (!tree.zones.length) throw new ModelError("This floor has no zone yet. Draw its zones, then publish the model.");
  if (!layout.design) {
    const map = planMap(layout, model.height);
    const places: Record<string, Floor4Place> = {};
    for (const [id, p] of Object.entries(model.equipment)) {
      const [x, y] = map.toPlan(p.x, p.y);
      places[id] = { x, y, ...(p.zone ? { zone: p.zone } : {}) };
    }
    // The layout is written only when a place did change: saving it also says that people keep it by hand now.
    const same = JSON.stringify(withPlaces(layout, model).equipment) === JSON.stringify(model.equipment);
    try {
      if (!same) saveFloor4Places(session, { places });
    } catch (e) {
      if (e instanceof LayoutError) throw new ModelError(e.message, e.status);
      throw e;
    }
  }
  const version = 1 + Math.max(0, saved.published?.version ?? 0, ...saved.history.map((h) => h.version));
  const entry: SavedVersion = { version, at: Date.now(), by, how: body.model === undefined ? (saved.draft?.how ?? "edited") : "edited", counts: countModel(model, tree.zones.length), image: saved.image, model };
  store(key, { ...rest, error: undefined, published: { version, model }, draft: null, history: [entry, ...saved.history].slice(0, HISTORY) }, stamp);
}

/* ---------- checking what is sent ---------- */

const ID = /^[a-z0-9-]{1,40}$/i;
const num = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v)) * 10) / 10 : null);

/** A model as it may be kept: numbers inside the plan, known kinds, names as plain text, places of the floor's own equipment only. */
function cleanModel(raw: unknown, layout: Floor4Layout, saved: Saved): FloorModel {
  const m = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const height = saved.published?.model.height ?? saved.draft?.model.height ?? saved.history[0]?.model.height;
  if (!height) throw new ModelError("This floor has no 3D model yet.");
  const bad = (what: string): never => {
    throw new ModelError(`The 3D model could not be saved: ${what}`);
  };
  const point = (p: unknown): Pt => {
    const x = Array.isArray(p) ? num(p[0], 0, MODEL_W) : null;
    const y = Array.isArray(p) ? num(p[1], 0, height) : null;
    return x === null || y === null ? bad("a point is not on the plan.") : [x, y];
  };
  const list = <T>(key: keyof typeof MODEL_MAX & keyof FloorModel, what: string, make: (e: Record<string, unknown>, id: string) => T | null): T[] => {
    const all = m[key];
    if (!Array.isArray(all)) return bad(`its ${what} are not a list.`);
    if (all.length > MODEL_MAX[key]) return bad(`it can have at most ${MODEL_MAX[key]} ${what}.`);
    const used = new Set<string>();
    return all.flatMap((e) => {
      if (typeof e !== "object" || e === null) return bad(`one of its ${what} is not right.`);
      const { id } = e as { id?: unknown };
      if (typeof id !== "string" || !ID.test(id) || used.has(id)) return bad(`one of its ${what} has no id of its own.`);
      used.add(id);
      return make(e as Record<string, unknown>, id) ?? [];
    });
  };
  const box = (e: Record<string, unknown>, id: string): ModelBox => {
    const [x, y, w, d] = [num(e.x, 0, MODEL_W), num(e.y, 0, height), num(e.w, 0.5, MODEL_W), num(e.d, 0.5, height)];
    return x === null || y === null || w === null || d === null ? bad("an object has no place or size.") : { id, x, y, w, d };
  };
  const outline = (raw2: unknown, what: string): Pt[] => {
    if (!Array.isArray(raw2) || raw2.length < 3 || raw2.length > MODEL_MAX.outline) return bad(`${what} needs 3 to ${MODEL_MAX.outline} corners.`);
    return raw2.map(point);
  };
  const turn = (v: unknown) => (((num(v, -3600, 3600) ?? 0) % 360) + 360) % 360;
  const tables = list("tables", "tables", (e, id) => ({ ...box(e, id), kind: TABLE_KINDS.find((k) => k.kind === e.kind)?.kind ?? "desk", ...(e.round === true ? { round: true as const } : {}) }));
  const tableIds = new Set(tables.map((t) => t.id));
  const known2 = new Set(floorTree(layout).equipment.map((e) => e.id));
  const zoneIds = new Set(floorTree(layout).zones.map((z) => z.id));
  const equipment: Record<string, ModelPlace> = {};
  if (typeof m.equipment !== "object" || m.equipment === null) bad("the places of its equipment are missing.");
  for (const [id, p] of Object.entries(m.equipment as Record<string, unknown>)) {
    // Equipment that is no longer on the dashboard has no place either.
    if (!known2.has(id) || typeof p !== "object" || p === null) continue;
    const { x, y, zone } = p as { x?: unknown; y?: unknown; zone?: unknown };
    const [px, py] = point([x, y]);
    equipment[id] = { x: px, y: py, ...(typeof zone === "string" && zoneIds.has(zone) ? { zone } : {}) };
  }
  const next: FloorModel = {
    v: 1,
    height,
    outline: outline(m.outline, "the floor’s boundary"),
    seat: num(m.seat, 1, 60) ?? 8,
    rooms: list("rooms", "rooms", (e, id) => ({ id, name: (typeof e.name === "string" ? e.name : "").replace(/[\u0000-\u001F\u007F<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, ROOM_NAME_MAX), kind: ROOM_KINDS.find((k) => k.kind === e.kind)?.kind ?? "other", outline: outline(e.outline, "a room") })),
    walls: list("walls", "walls", (e, id) => {
      const [a, b] = [point(e.a), point(e.b)];
      // A wall with no length is no wall.
      return Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5 ? null : { id, a, b, t: num(e.t, 0.3, 40) ?? 2, kind: e.kind === "outer" || e.kind === "glass" ? e.kind : ("solid" as const) };
    }),
    columns: list("columns", "columns", box),
    doors: list("doors", "doors", (e, id) => {
      const [x, y] = point([e.x, e.y]);
      return { id, x, y, w: num(e.w, 2, 200) ?? 12, turn: turn(e.turn), side: e.side === -1 ? (-1 as const) : (1 as const) };
    }),
    stairs: list("stairs", "stairs", (e, id) => ({ ...box(e, id), along: e.along === "y" ? ("y" as const) : ("x" as const), steps: Math.round(num(e.steps, 2, 60) ?? 10) })),
    lifts: list("lifts", "lifts", box),
    tables,
    seats: list("seats", "seats", (e, id) => {
      const [x, y] = point([e.x, e.y]);
      return { id, x, y, face: turn(e.face), table: typeof e.table === "string" && tableIds.has(e.table) ? e.table : null, ...(e.person === true ? { person: true as const } : {}) };
    }),
    people: list("people", "people", (e, id) => {
      const [x, y] = point([e.x, e.y]);
      return { id, x, y, face: turn(e.face) };
    }),
    lanes: [],
    lights: m.lights !== false,
    equipment,
  };
  if (areaOf(next.outline) < 400) bad("the floor’s boundary is too small.");
  // The corridors follow the walls and the furniture, so they are found again on what was drawn.
  return { ...next, lanes: lanesOf(next).slice(0, MODEL_MAX.lanes) };
}
