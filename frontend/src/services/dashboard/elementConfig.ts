/**
 * The settings of one element of a floor's page, set in its EDIT table and kept apart for every floor
 * (the 4th floor, every added floor of every location, and every floor added later), apart from its
 * device / sensor or cluster mapping, which they never change:
 * - Connect to Global Time Picker: the element reads over the period picked on the page, or over its own.
 * - Cluster Operator: the element's value is worked out from one or more inputs (devices and sensors, or
 *   the IOsense cluster mapped to it) by one of the Operations: Instantaneous, Average, Consumption, MIN, MAX.
 * - Configure Pop-up: a press on the element opens a pop-up drawn on a dashboard layout image, with values
 *   in the image's areas.
 * An element with no saved setting works as before; its defaults (elementDefaults) are what it does today.
 * Shared by the browser and the server.
 */
import { floor4Daily, type Floor4Widget } from "./floor4";
import { DEFAULT_PRESET, PERIOD_PRESETS, presetPeriod, type Period, type PeriodPreset } from "./period";

export type Operation = "instant" | "average" | "consumption" | "min" | "max";
export const OPERATIONS: { id: Operation; label: string; hint: string }[] = [
  { id: "instant", label: "Instantaneous", hint: "The latest reading. Several inputs: added up (power, energy, flow), or their average for levels such as temperature, humidity or voltage." },
  { id: "average", label: "Average", hint: "The mean of the valid readings over the time period (several inputs: the mean of all of them)." },
  { id: "consumption", label: "Consumption", hint: "The energy used over the time period: the last minus the first reading of a cumulative meter (a reset is left out), or the sum of an interval meter's readings. Several meters: added up." },
  { id: "min", label: "MIN", hint: "The lowest valid reading over the time period, with its time." },
  { id: "max", label: "MAX", hint: "The highest valid reading over the time period, with its time." },
];
export const isOperation = (v: unknown): v is Operation => OPERATIONS.some((o) => o.id === v);
/** Operations that read over a time period (Instantaneous is always the latest reading). */
export const overPeriod = (op: Operation) => op !== "instant";

/** An element's own time period: a duration of the picker (a custom range follows the page). */
export type OwnPreset = Exclude<PeriodPreset, "custom">;
export const OWN_PRESETS = PERIOD_PRESETS.filter((p): p is { id: OwnPreset; label: string } => p.id !== "custom");
export const isOwnPreset = (v: unknown): v is OwnPreset => OWN_PRESETS.some((p) => p.id === v);

export interface ElementInput {
  devID: string;
  sensor: string;
}
/** Cluster Operator: the inputs (none: the IOsense cluster mapped to the element) and how they are worked out. */
export interface ElementOperator {
  inputs: ElementInput[];
  operation: Operation;
}
export const OPERATOR_INPUTS_MAX = 20;

/** An area of a pop-up's layout image (in the image's own pixels) and what is shown in it. */
export interface PopupArea {
  id: string;
  label: string;
  box: { x: number; y: number; w: number; h: number };
  /** The colour of the tile it was read from; none: white. */
  fill?: string;
  /** What the area shows; null: nothing mapped yet. */
  operator: ElementOperator | null;
}
export const POPUP_AREAS_MAX = 40;
export const POPUP_LABEL_MAX = 60;

/** Configure Pop-up of an element: on or off, and the layout image with its areas. */
export interface ElementPopup {
  on: boolean;
  /** The address of the layout image; null until one is uploaded. */
  image: string | null;
  /** The image's size, the space of the areas. */
  size: { w: number; h: number } | null;
  areas: PopupArea[];
}

export interface ElementSetting {
  /** Connect to Global Time Picker. */
  global?: boolean;
  /** The element's own time period, when it is not connected. */
  period?: OwnPreset;
  operator?: ElementOperator;
  popup?: ElementPopup;
}
export type ElementSettings = Record<string, ElementSetting>;

/** What a floor's elements are read with, as the page and the EDIT table get it. */
export interface ElementSettingsView {
  settings: ElementSettings;
  /** The duration the floor's time picker opens with: an element's own period starts as it. */
  floorPreset: OwnPreset;
}

/** The duration a floor's picker opens with, as an element's own period ("custom" has no fixed duration: the default one). */
export const ownPresetOf = (preset: PeriodPreset): OwnPreset => (preset === "custom" ? DEFAULT_PRESET : preset);

/**
 * What an element does when nothing is set for it, which is what it does today: a card of the picked range
 * (a headline card, a design's energy meter) follows the time picker; energy of the day (a row of the energy
 * table, Today's EB / DG, a BTU meter) reads today; any other element shows its latest reading.
 */
export function elementDefaults(w: Floor4Widget, floorPreset: OwnPreset): { global: boolean; period: OwnPreset; operation: Operation } {
  if (w.cluster?.range === "period") return { global: true, period: floorPreset, operation: w.cluster.read === "consumption" ? "consumption" : "average" };
  if (w.periodEnergy) return { global: true, period: floorPreset, operation: "consumption" };
  if (floor4Daily(w)) return { global: false, period: "today", operation: "consumption" };
  return { global: false, period: floorPreset, operation: "instant" };
}

/** An element's settings with its defaults filled in. */
export function elementEffective(w: Floor4Widget, setting: ElementSetting | undefined, floorPreset: OwnPreset) {
  const d = elementDefaults(w, floorPreset);
  return { global: setting?.global ?? d.global, period: setting?.period ?? d.period, operator: setting?.operator ?? null, operation: setting?.operator?.operation ?? d.operation, defaults: d };
}

/**
 * Whether an element is read by the settings (a changed time or a Cluster Operator) rather than as before.
 * Its latest reading does not depend on a period, so a time setting alone changes nothing for it.
 */
export function elementChanged(w: Floor4Widget, setting: ElementSetting | undefined, floorPreset: OwnPreset): boolean {
  if (!setting) return false;
  if (setting.operator) return true;
  const e = elementEffective(w, setting, floorPreset);
  if (!overPeriod(e.defaults.operation)) return false;
  return e.global !== e.defaults.global || (!e.global && e.period !== e.defaults.period);
}

/**
 * The time an element works with, when it has a time or operator setting of its own (null: it has none and works as
 * before): the page's picked time when it is connected to the Global Time Picker, else its own period up to now. One
 * rule for the main dashboard and the 3D page.
 */
export function elementTime<S extends { preset: PeriodPreset; period: Period }>(widgets: Floor4Widget[], view: ElementSettingsView | null, id: string, selection: S, now: number): { global: boolean; selection: S | { preset: OwnPreset; period: Period } } | null {
  const setting = view?.settings[id];
  const w = widgets.find((x) => x.id === id);
  if (!w || !view || !setting || (setting.global === undefined && setting.period === undefined && !setting.operator)) return null;
  const e = elementEffective(w, setting, view.floorPreset);
  return e.global ? { global: true, selection } : { global: false, selection: { preset: e.period, period: presetPeriod(e.period, now) } };
}

/** Whether a press on the element opens its own pop-up (Configure Pop-up on, with an image). */
export const popupReady = (setting: ElementSetting | undefined): boolean => !!setting?.popup?.on && !!setting.popup.image && !!setting.popup.size;

/**
 * Units that are levels, not amounts: several inputs of them are averaged (Instantaneous), never added up.
 * Written as they are compared: lower case, no spaces, "³" as "3".
 */
const LEVEL_UNITS = new Set(["°c", "°f", "c", "f", "degc", "degf", "k", "%", "%rh", "rh", "v", "kv", "mv", "hz", "pf", "ph", "ppm", "ppb", "bar", "mbar", "pa", "kpa", "hpa", "psi", "lux", "lx", "µg/m3", "μg/m3", "ug/m3", "mg/m3", "aqi", "db", "dba"]);
/** A unit as it is compared: none for one with no letter, digit or sign (IOsense keeps "." or "-" for a sensor with no unit). */
export const unitKey = (unit: string | undefined | null): string => {
  const u = (unit ?? "").trim().toLowerCase().replace(/\s+/g, "").replace(/³/g, "3");
  return /[\p{L}\p{N}%°]/u.test(u) ? u : "";
};
export const isLevelUnit = (unit: string | undefined | null) => LEVEL_UNITS.has(unitKey(unit));
