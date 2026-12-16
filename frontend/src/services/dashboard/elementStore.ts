import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cleanIcon } from "./areaIcon";
import { floor4Widgets } from "./floor4";
import { FLOOR4_IMAGE_MAX, planImageKind, PLAN_IMAGE_KINDS, readFloor4Layout } from "./floor4Layout";
import { floorOfKey } from "./floors";
import { NO_DELETE_STATUS, refusedDeletion, type Saver } from "./keptElements";
import { readFloorSettings } from "./floorSettingsStore";
import {
  areaMapped,
  CONDITION_VALUE_MAX,
  IMAGE_CONDITIONS_MAX,
  isClusterOperator,
  isComparison,
  isOperation,
  isOwnPreset,
  isParameterOperator,
  OPERATOR_INPUTS_MAX,
  ownPresetOf,
  POPUP_AREAS_MAX,
  POPUP_LABEL_MAX,
  type ElementImage,
  type ElementInput,
  type ElementOperator,
  type ElementPopup,
  type ElementSetting,
  type ElementSettings,
  type ElementSettingsView,
  type ImageCondition,
  type PopupArea,
} from "./elementConfig";

/**
 * The settings of a floor's elements (elementConfig.ts), the layout images of their pop-ups and the images of Image mode. Kept in a file on the
 * server (data/, out of git) under the floor's own key: the 4th floor's is the organisation, an added floor's is the
 * organisation and the floor (floorKey), so every floor of every location, and every floor added later, has its own,
 * and no floor reads or changes another's.
 */
const file = () => process.env.FLOOR_ELEMENTS_FILE || path.join(process.cwd(), "data", "floor-elements.json");
const imageDir = () => path.join(path.dirname(file()), "floor-element-images");

export class ElementError extends Error {
  constructor(
    message: string,
    /** The status of the answer: 403 when the person may not delete (keptElements.ts). */
    readonly status = 400,
  ) {
    super(message);
  }
}

type Saved = Record<string, Record<string, unknown>>;
function readAll(): Record<string, Saved> {
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return {};
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { organisations?: Record<string, Saved> } | null;
    return parsed?.organisations && typeof parsed.organisations === "object" ? parsed.organisations : {};
  } catch (e) {
    console.error("[elements] could not read the saved element settings:", (e as Error)?.message);
    return {};
  }
}
function writeKey(key: string, change: (old: Saved) => Saved) {
  const all = readAll();
  const next = change(all[key] ?? {});
  if (Object.keys(next).length) all[key] = next;
  else delete all[key];
  const target = file();
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ organisations: all }, null, 1), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
}

const ID = /^[\w .:()\/-]{1,120}$/;
const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const AREA_ID = /^pa[a-z0-9]{6,16}$/;
const COLOR = /^#[0-9A-F]{6}$/i;
const plainText = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

/** The inputs as they may be kept; null when one cannot be used. */
function cleanInputs(raw: unknown): ElementInput[] | null {
  if (!Array.isArray(raw) || raw.length > OPERATOR_INPUTS_MAX) return null;
  const kept: ElementInput[] = [];
  for (const x of raw as { devID?: unknown; sensor?: unknown }[]) {
    if (!isId(x?.devID) || !isId(x?.sensor)) return null;
    if (!kept.some((k) => k.devID === x.devID && k.sensor === x.sensor)) kept.push({ devID: x.devID, sensor: x.sensor });
  }
  return kept;
}
function cleanOperator(raw: unknown): ElementOperator | null {
  if (typeof raw !== "object" || raw === null) return null;
  const sent = raw as { inputs?: unknown; operation?: unknown; parameter?: unknown };
  const inputs = cleanInputs(sent.inputs ?? []);
  // A cluster: an Operator Parameter and a Cluster Operator, and no device or sensor.
  if (sent.parameter !== undefined && sent.parameter !== null) {
    const { parameter } = sent;
    return inputs?.length === 0 && isClusterOperator(sent.operation) && isParameterOperator(parameter) ? { inputs: [], operation: sent.operation, parameter } : null;
  }
  if (!inputs || !isOperation(sent.operation)) return null;
  return { inputs, operation: sent.operation };
}
/** An area of the pop-up of an element as it may be kept; null when it cannot be used. */
function cleanArea(raw: unknown, size: { w: number; h: number }, key: string, element: string): PopupArea | null {
  if (typeof raw !== "object" || raw === null) return null;
  const a = raw as { id?: unknown; label?: unknown; box?: { x?: unknown; y?: unknown; w?: unknown; h?: unknown }; fill?: unknown; operator?: unknown; cluster?: { clusterID?: unknown; name?: unknown } | null; image?: unknown };
  if (typeof a.id !== "string" || !AREA_ID.test(a.id)) return null;
  const [x, y, w, h] = [a.box?.x, a.box?.y, a.box?.w, a.box?.h].map(Number);
  if (![x, y, w, h].every(Number.isFinite) || w < 4 || h < 4 || x < -1 || y < -1 || x + w > size.w + 1 || y + h > size.h + 1) return null;
  const operator = a.operator === null || a.operator === undefined ? null : cleanOperator(a.operator);
  if (a.operator && !operator) return null;
  // An area shows an image, a cluster worked out by its two operators, or inputs: one of them.
  const image = a.image ? cleanImage(a.image, key, element) : null;
  if (a.image && (!image || operator)) return null;
  if (a.cluster && !isId(a.cluster.clusterID)) return null;
  if (!!a.cluster !== (operator?.parameter !== undefined)) return null;
  const name = plainText(a.cluster?.name, 200);
  const cluster = a.cluster ? { clusterID: a.cluster.clusterID as string, ...(name ? { name } : {}) } : null;
  const r = (n: number) => Math.round(n * 10) / 10;
  // An icon that cannot be used is left out, and only it: what the area is mapped to does not depend on it.
  return { id: a.id, label: plainText(a.label, POPUP_LABEL_MAX) || "Area", box: { x: r(Math.max(0, x)), y: r(Math.max(0, y)), w: r(Math.min(w, size.w)), h: r(Math.min(h, size.h)) }, ...(typeof a.fill === "string" && COLOR.test(a.fill) ? { fill: a.fill.toUpperCase() } : {}), operator, ...(cluster ? { cluster } : {}), ...(image ? { image } : {}), ...cleanIcon(raw) };
}

const hashOf = (text: string, length: number) => createHash("sha256").update(text).digest("hex").slice(0, length);
/** The start of the names of an element's images in Image mode: the floor's and the element's own, so no other's can be used or read. */
const elementImageStem = (key: string, element: string) => `${hashOf(key, 24)}-${hashOf(element, 16)}-`;
const ELEMENT_IMAGE = /^[a-f0-9]{24}-[a-f0-9]{16}-[a-f0-9]{12}\.(png|jpg|svg)$/;

/** The images and conditions of Image mode as they may be kept; null when they cannot be used. */
function cleanImage(raw: unknown, key: string, element: string): ElementImage | null {
  if (typeof raw !== "object" || raw === null) return null;
  const sent = raw as { image?: unknown; conditions?: unknown };
  const stem = elementImageStem(key, element);
  const own = (v: unknown): v is string => typeof v === "string" && ELEMENT_IMAGE.test(v) && v.startsWith(stem);
  if (sent.image !== null && sent.image !== undefined && !own(sent.image)) return null;
  if (!Array.isArray(sent.conditions) || sent.conditions.length > IMAGE_CONDITIONS_MAX) return null;
  const conditions: ImageCondition[] = [];
  for (const c of sent.conditions as Record<string, unknown>[]) {
    const value = plainText(c?.value, CONDITION_VALUE_MAX);
    if (!isId(c?.devID) || !isId(c?.sensor) || !isComparison(c?.operator) || !value || !own(c?.image)) return null;
    conditions.push({ devID: c.devID, sensor: c.sensor, operator: c.operator, value, image: c.image });
  }
  const image = own(sent.image) ? sent.image : null;
  return image || conditions.length ? { image, conditions } : null;
}

/** The files of an image and its conditions. */
const filesOf = (image: ElementImage | undefined) => (image ? [image.image, ...image.conditions.map((c) => c.image)].filter((f): f is string => !!f) : []);
/** Refuses a save with an image that is no longer on the server. */
function needImages(image: ElementImage) {
  if (filesOf(image).some((f) => !existsSync(/* turbopackIgnore: true */ path.join(imageDir(), f)))) throw new ElementError("An uploaded image is no longer on the server. Upload it again and save.");
}

/** Where a floor's element pop-up image is served. */
const popupBase = (key: string) => {
  const floorId = floorOfKey(key);
  return floorId ? `/api/floors/${floorId}` : "/api/floor4";
};
const imageName = (key: string, element: string, ext: string) => `${createHash("sha256").update(key).digest("hex").slice(0, 24)}-${createHash("sha256").update(element).digest("hex").slice(0, 16)}.${ext}`;
const IMAGE_FILE = /^[a-f0-9]{24}-[a-f0-9]{16}\.(png|jpg|svg)$/;

/** A saved pop-up as the page gets it (the image as its address). */
function popupOf(key: string, element: string, raw: unknown): ElementPopup | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const p = raw as { on?: unknown; image?: { file?: unknown; at?: unknown; w?: unknown; h?: unknown }; areas?: unknown };
  const size = p.image && Number(p.image.w) > 0 && Number(p.image.h) > 0 ? { w: Number(p.image.w), h: Number(p.image.h) } : null;
  const image = size && typeof p.image?.file === "string" && IMAGE_FILE.test(p.image.file) ? `${popupBase(key)}/element-popup?${new URLSearchParams({ element, image: "1", v: String(p.image.at ?? 0) })}` : null;
  const areas = size && Array.isArray(p.areas) ? (p.areas as unknown[]).flatMap((a) => cleanArea(a, size, key, element) ?? []).slice(0, POPUP_AREAS_MAX) : [];
  return { on: p.on === true, image, size: image ? size : null, areas };
}

/** The base organisation and the floor ("4" or an added floor's id) of a floor's key. */
const floorOf = (key: string): [string, string] => {
  const id = floorOfKey(key);
  return id ? [key.slice(0, key.length - id.length - "::floor:".length), id] : [key, "4"];
};

/** The saved settings of a floor's elements, each with only what can be used. */
export function readElementSettings(key: string | undefined): ElementSettings {
  if (!key) return {};
  const settings: ElementSettings = {};
  for (const [element, raw] of Object.entries(readAll()[key] ?? {})) {
    if (!isId(element) || typeof raw !== "object" || raw === null) continue;
    const r = raw as Record<string, unknown>;
    const s: ElementSetting = {};
    if (typeof r.global === "boolean") s.global = r.global;
    if (isOwnPreset(r.period)) s.period = r.period;
    const operator = r.operator ? cleanOperator(r.operator) : null;
    if (operator) s.operator = operator;
    const popup = popupOf(key, element, r.popup);
    if (popup) s.popup = popup;
    const image = r.image ? cleanImage(r.image, key, element) : null;
    if (image) s.image = image;
    if (Object.keys(s).length) settings[element] = s;
  }
  return settings;
}

/** The settings of a floor's elements and the duration its time picker opens with. */
export function elementSettingsView(key: string | undefined): ElementSettingsView {
  if (!key) return { settings: {}, floorPreset: ownPresetOf("currentMonth") };
  const [organisation, floor] = floorOf(key);
  return { settings: readElementSettings(key), floorPreset: ownPresetOf(readFloorSettings(organisation, floor).timePicker.defaultPreset) };
}

const elementsOf = (key: string) => new Set(floor4Widgets(readFloor4Layout(key)).map((w) => w.id));
const known = (session: { organisation?: string }) => {
  if (!session.organisation) throw new ElementError("Your organisation is not known, so the settings cannot be saved. Sign in again with a new SSO token.");
  return session.organisation;
};

/**
 * Saves the time and Cluster Operator settings of a floor's elements (and whether Configure Pop-up is on), as the EDIT
 * table sends them: `{ [element id]: { global, period, operator, popup, image } }`. An element of the floor that is not sent
 * keeps what it has; a setting left out (or null) is taken away, so the element works as before. The layout images and
 * areas of the pop-ups are saved apart (savePopupImage, savePopupAreas). Returns every element's settings.
 */
export function saveElementSettings(session: { organisation?: string }, sent: unknown): ElementSettings {
  const key = known(session);
  if (typeof sent !== "object" || sent === null || Array.isArray(sent)) throw new ElementError("Send the settings of the elements.");
  const ids = elementsOf(key);
  const next: Record<string, Record<string, unknown>> = {};
  for (const [element, raw] of Object.entries(sent as Record<string, unknown>)) {
    if (!ids.has(element)) throw new ElementError("An element of the settings is not on this floor's page. Open EDIT again and save.");
    if (typeof raw !== "object" || raw === null) throw new ElementError("The settings of an element could not be read.");
    const r = raw as Record<string, unknown>;
    const kept: Record<string, unknown> = {};
    if (r.global !== undefined && r.global !== null) {
      if (typeof r.global !== "boolean") throw new ElementError("Connect to Global Time Picker is on or off.");
      kept.global = r.global;
    }
    if (r.period !== undefined && r.period !== null) {
      if (!isOwnPreset(r.period)) throw new ElementError("Pick the time period of the element from the list.");
      kept.period = r.period;
    }
    if (r.operator !== undefined && r.operator !== null) {
      const operator = cleanOperator(r.operator);
      if (!operator) throw new ElementError("A Cluster Operator needs an operation, and inputs of a device and a sensor each (at most 20) or an Operator Parameter of the cluster.");
      kept.operator = operator;
    }
    if (r.image !== undefined && r.image !== null) {
      const image = cleanImage(r.image, key, element);
      if (!image) throw new ElementError("Image mapping needs a default image or a condition; each condition needs a device, a sensor, an operator, a value and an image.");
      needImages(image);
      kept.image = image;
    }
    if (r.popup !== undefined && r.popup !== null && typeof r.popup !== "boolean") throw new ElementError("Configure Pop-up is on or off.");
    next[element] = { ...kept, ...(typeof r.popup === "boolean" ? { popupOn: r.popup } : {}) };
  }
  writeKey(key, (old) => {
    const all: Saved = { ...old };
    for (const [element, kept] of Object.entries(next)) {
      const { popupOn, ...rest } = kept as { popupOn?: boolean };
      const popup = (old[element] as { popup?: Record<string, unknown> } | undefined)?.popup;
      const merged: Record<string, unknown> = { ...rest };
      if (popup) merged.popup = { ...popup, on: popupOn ?? popup.on === true };
      else if (popupOn) merged.popup = { on: true, areas: [] };
      if (Object.keys(merged).length) all[element] = merged;
      else delete all[element];
    }
    // Elements no longer on the page take their settings away with them.
    for (const element of Object.keys(all)) if (!ids.has(element)) delete all[element];
    return all;
  });
  const saved = readElementSettings(key);
  sweepElementImages(key, saved);
  return saved;
}

/** Where an image of Image mode is served. */
export const elementImageUrl = (key: string, file: string) => `${popupBase(key)}/element-image?${new URLSearchParams({ file })}`;

/** Images of a floor that no element uses any more are taken away. A new one can still be waiting for its Save: it stays for a day. */
function sweepElementImages(key: string, settings: ElementSettings) {
  const used = new Set(Object.values(settings).flatMap((s) => [s.image, ...(s.popup?.areas ?? []).map((a) => a.image)].flatMap(filesOf)));
  const stem = `${hashOf(key, 24)}-`;
  try {
    for (const name of existsSync(/* turbopackIgnore: true */ imageDir()) ? readdirSync(/* turbopackIgnore: true */ imageDir()) : []) {
      if (!ELEMENT_IMAGE.test(name) || !name.startsWith(stem) || used.has(name)) continue;
      const target = path.join(imageDir(), name);
      if (Date.now() - statSync(/* turbopackIgnore: true */ target).mtimeMs > 24 * 3_600_000) rmSync(/* turbopackIgnore: true */ target, { force: true });
    }
  } catch (e) {
    console.error("[elements] could not take away unused images:", (e as Error)?.message);
  }
}

/** Keeps an uploaded image for the Image mode of an element, or of an area of its pop-up, and returns its name. It is used once that is saved with it. */
export function saveElementImage(session: { organisation?: string }, element: string, bytes: Buffer): string {
  const key = known(session);
  if (!elementsOf(key).has(element)) throw new ElementError("This element is not on this floor's page.");
  if (!bytes.length) throw new ElementError("The file is empty.");
  if (bytes.length > FLOOR4_IMAGE_MAX) throw new ElementError("The image is larger than 5 MB.");
  const kind = planImageKind(bytes);
  if (!kind) throw new ElementError("Use a PNG, JPG or SVG image.");
  const dir = imageDir();
  mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true });
  const name = `${elementImageStem(key, element)}${randomBytes(6).toString("hex")}.${kind.ext}`;
  const draft = path.join(dir, `${name}.${process.pid}.tmp`);
  writeFileSync(/* turbopackIgnore: true */ draft, bytes, { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, path.join(dir, name));
  return name;
}

/** The bytes of an image of this floor's Image mode, or null. */
export function readElementImage(key: string | undefined, file: string): { bytes: Buffer; type: string } | null {
  if (!key || !ELEMENT_IMAGE.test(file) || !file.startsWith(`${hashOf(key, 24)}-`)) return null;
  const kind = PLAN_IMAGE_KINDS.find((k) => file.endsWith(`.${k.ext}`));
  try {
    return kind ? { bytes: readFileSync(/* turbopackIgnore: true */ path.join(imageDir(), file)), type: kind.type } : null;
  } catch {
    return null;
  }
}

/** Takes away everything kept for the elements of a floor that is removed: their settings and their images. */
export function forgetElements(key: string) {
  if (readAll()[key]) writeKey(key, () => ({}));
  try {
    for (const name of existsSync(/* turbopackIgnore: true */ imageDir()) ? readdirSync(/* turbopackIgnore: true */ imageDir()) : [])
      if ((ELEMENT_IMAGE.test(name) || IMAGE_FILE.test(name)) && name.startsWith(`${hashOf(key, 24)}-`)) rmSync(/* turbopackIgnore: true */ path.join(imageDir(), name), { force: true });
  } catch (e) {
    console.error("[elements] could not take away the images of a removed floor:", (e as Error)?.message);
  }
}

/** The pop-up of one element as it is saved (with its image file), or undefined. */
const savedPopup = (key: string, element: string) => (readAll()[key]?.[element] as { popup?: { image?: { file?: string } } } | undefined)?.popup;

/**
 * Refuses a save that would take away an area of the pop-up that shows a value, when the person has not the Delete
 * right. An area nothing was mapped to yet (as it was read from the picture) is no more than a suggestion.
 */
function keepAreas(session: Saver, key: string, element: string, after: PopupArea[]) {
  const before = (readElementSettings(key)[element]?.popup?.areas ?? []).filter(areaMapped);
  const why = refusedDeletion(session, new Map(before.map((a) => [a.id, a.label])), new Set(after.map((a) => a.id)));
  if (why) throw new ElementError(why, NO_DELETE_STATUS);
}

/**
 * Saves an element's pop-up layout image and the areas read on it (they take the place of the earlier ones, which
 * belonged to the earlier image). Configure Pop-up is on. Returns the element's pop-up.
 */
export function savePopupImage(session: Saver, element: string, bytes: Buffer, size: { w: number; h: number }, areas: PopupArea[]): ElementPopup {
  const key = known(session);
  if (!elementsOf(key).has(element)) throw new ElementError("This element is not on this floor's page.");
  if (!bytes.length) throw new ElementError("The file is empty.");
  if (bytes.length > FLOOR4_IMAGE_MAX) throw new ElementError("The image is larger than 5 MB.");
  const kind = planImageKind(bytes);
  if (!kind) throw new ElementError("Use a PNG, JPG or SVG image.");
  if (!(size.w > 0 && size.h > 0)) throw new ElementError("The picture has no size that could be read.");
  const kept = areas.flatMap((a) => cleanArea(a, size, key, element) ?? []).slice(0, POPUP_AREAS_MAX);
  keepAreas(session, key, element, kept);
  const dir = imageDir();
  mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true });
  const name = imageName(key, element, kind.ext);
  const draft = path.join(dir, `${name}.${process.pid}.tmp`);
  writeFileSync(/* turbopackIgnore: true */ draft, bytes, { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, path.join(dir, name));
  for (const other of PLAN_IMAGE_KINDS) if (other.ext !== kind.ext) rmSync(/* turbopackIgnore: true */ path.join(dir, imageName(key, element, other.ext)), { force: true });
  // The pop-up stays on or off as it was: Save pop-up (or Configure Pop-up and Save mapping) turns it on.
  writeKey(key, (old) => ({ ...old, [element]: { ...(old[element] ?? {}), popup: { on: !!(old[element] as { popup?: { on?: unknown } } | undefined)?.popup?.on, image: { file: name, type: kind.type, at: Date.now(), w: size.w, h: size.h }, areas: kept } } }));
  return readElementSettings(key)[element].popup as ElementPopup;
}

/**
 * Saves the areas of an element's pop-up (and that Configure Pop-up is on). `clusters`: the clusters of the signed-in
 * account, by their ids; an area can be mapped to no other. One that was saved and is no longer in the account stays as
 * it was saved, so the other areas can still be saved. Returns the element's pop-up.
 */
export function savePopupAreas(session: Saver, element: string, sent: unknown, clusters: Map<string, string>): ElementPopup {
  const key = known(session);
  if (!elementsOf(key).has(element)) throw new ElementError("This element is not on this floor's page.");
  const popup = savedPopup(key, element) as { image?: { w?: number; h?: number; file?: string } } | undefined;
  const size = popup?.image && Number(popup.image.w) > 0 ? { w: Number(popup.image.w), h: Number(popup.image.h) } : null;
  if (!size) throw new ElementError("Upload the dashboard layout image of the pop-up first.");
  if (!Array.isArray(sent) || sent.length > POPUP_AREAS_MAX) throw new ElementError(`Send the areas of the pop-up (at most ${POPUP_AREAS_MAX}).`);
  const before = new Map((readElementSettings(key)[element]?.popup?.areas ?? []).map((a) => [a.id, a]));
  const areas: PopupArea[] = [];
  for (const raw of sent) {
    const area = cleanArea(raw, size, key, element);
    if (!area) throw new ElementError("An area of the pop-up could not be used: each needs a box inside the image, and shows inputs of a device and a sensor with an operation, a cluster with its two operators, or an image.");
    if (areas.some((a) => a.id === area.id)) throw new ElementError("Two areas of the pop-up have the same id.");
    if (!cleanIcon(raw)) throw new ElementError(`${area.label}: the icon could not be used. Pick it from the list, with a size, a colour, a background and a position of the list or your own.`);
    if (area.image) needImages(area.image);
    if (area.cluster) {
      const { clusterID } = area.cluster;
      const old = before.get(area.id)?.cluster;
      if (!clusters.has(clusterID) && old?.clusterID !== clusterID) throw new ElementError(`${area.label}: that cluster is not in your IOsense account.`);
      // The name is the account's own, never the one sent.
      const name = clusters.get(clusterID) ?? old?.name;
      area.cluster = { clusterID, ...(name ? { name } : {}) };
    }
    areas.push(area);
  }
  keepAreas(session, key, element, areas);
  writeKey(key, (old) => ({ ...old, [element]: { ...(old[element] ?? {}), popup: { ...(old[element] as { popup?: object }).popup, on: true, areas } } }));
  return readElementSettings(key)[element].popup as ElementPopup;
}

/** Takes an element's pop-up away (its image too): a press on the element works as before. */
export function deletePopup(session: { organisation?: string }, element: string) {
  const key = known(session);
  const file = savedPopup(key, element)?.image?.file;
  writeKey(key, (old) => {
    if (!old[element]) return old;
    const rest = { ...old[element] };
    delete rest.popup;
    const all = { ...old };
    if (Object.keys(rest).length) all[element] = rest;
    else delete all[element];
    return all;
  });
  if (typeof file === "string" && IMAGE_FILE.test(file)) rmSync(/* turbopackIgnore: true */ path.join(imageDir(), file), { force: true });
}

/** The bytes of an element's pop-up image, or null. */
export function readPopupImage(key: string | undefined, element: string): { bytes: Buffer; type: string } | null {
  if (!key) return null;
  const image = (savedPopup(key, element) as { image?: { file?: string; type?: string } } | undefined)?.image;
  if (!image?.file || !IMAGE_FILE.test(image.file)) return null;
  try {
    return { bytes: readFileSync(/* turbopackIgnore: true */ path.join(imageDir(), image.file)), type: image.type ?? "image/png" };
  } catch (e) {
    console.error("[elements] could not read a pop-up image:", (e as Error)?.message);
    return null;
  }
}

/** A new area id. */
export const newAreaId = () => `pa${randomBytes(5).toString("hex")}`;
