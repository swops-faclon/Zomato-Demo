/**
 * The settings of one element of a floor's page, set in its EDIT table and kept apart for every floor
 * (the 4th floor, every added floor of every location, and every floor added later), apart from its
 * device / sensor or cluster mapping, which they never change:
 * - Connect to Global Time Picker: the element reads over the period picked on the page, or over its own.
 * - Cluster Operator: the element's value is worked out from one or more inputs (devices and sensors) by one of the
 *   Operations: Instantaneous, Average, Consumption, MIN, MAX.
 * - Enable Cluster / Image Mapping: in place of a device and sensor, the element shows one of the account's clusters: the
 *   Operator Parameter works out each device of it (Sum, Mean, Median, …), and the Cluster Operator combines them
 *   (Instantaneous, Average, Sum, Minimum, Maximum). Or it shows an image, which conditions on readings change.
 * - Configure Pop-up: a press on the element opens a pop-up drawn on a dashboard layout image, with values
 *   in the image's areas.
 * An element with no saved setting works as before; its defaults (elementDefaults) are what it does today.
 * Shared by the browser and the server.
 */
import { floor4Daily, type Floor4Widget } from "./floor4";
import { DEFAULT_PRESET, PERIOD_PRESETS, presetPeriod, type Period, type PeriodPreset } from "./period";

export type Operation = "instant" | "average" | "consumption" | "sum" | "min" | "max" | "median" | "mode";
/** The operations of an element's own inputs; the other ones combine the devices of a cluster. */
export type InputOperation = Exclude<Operation, "sum" | "median" | "mode">;
/** The operation of own inputs nearest to one: energy that is added up is Consumption. */
export const inputOperation = (op: Operation): InputOperation => (op === "sum" ? "consumption" : op === "median" || op === "mode" ? "average" : op);
/** The operations of an element's own inputs (devices and sensors). */
export const OPERATIONS: { id: Operation; label: string; hint: string }[] = [
  { id: "instant", label: "Instantaneous", hint: "The latest reading. Several inputs: added up (power, energy, flow), or their average for levels such as temperature, humidity or voltage." },
  { id: "average", label: "Average", hint: "The mean of the valid readings over the time period (several inputs: the mean of all of them)." },
  { id: "consumption", label: "Consumption", hint: "The energy used over the time period: the last minus the first reading of a cumulative meter (a reset is left out), or the sum of an interval meter's readings. Several meters: added up." },
  { id: "min", label: "MIN", hint: "The lowest valid reading over the time period, with its time." },
  { id: "max", label: "MAX", hint: "The highest valid reading over the time period, with its time." },
];
export const isOperation = (v: unknown): v is Operation => OPERATIONS.some((o) => o.id === v);
/** The Operator Parameters: how the readings of one device of a cluster become one figure over the time period. */
export type ParameterOperator = "sum" | "mean" | "median" | "mode" | "max" | "min" | "consumption" | "first" | "last";
export const PARAMETER_OPERATORS: { id: ParameterOperator; label: string }[] = [
  { id: "sum", label: "Sum" },
  { id: "mean", label: "Mean" },
  { id: "median", label: "Median" },
  { id: "mode", label: "Mode" },
  { id: "max", label: "Max" },
  { id: "min", label: "Min" },
  { id: "consumption", label: "Consumption" },
  { id: "first", label: "First Data Point" },
  { id: "last", label: "Last Data Point" },
];
export const isParameterOperator = (v: unknown): v is ParameterOperator => PARAMETER_OPERATORS.some((o) => o.id === v);
/** The Cluster Operators: how the figures of the cluster's devices, each made by the Operator Parameter, become one. */
export const CLUSTER_OPERATORS: { id: Operation; label: string; hint: string }[] = [
  { id: "instant", label: "Instantaneous", hint: "The latest reading of the cluster: its devices added up (power, energy, flow), or their average for levels such as temperature or humidity." },
  { id: "average", label: "Average", hint: "The mean of the figures of the cluster's devices." },
  { id: "sum", label: "Sum", hint: "The figures of the cluster's devices added up." },
  { id: "min", label: "Minimum", hint: "The lowest figure of the cluster's devices." },
  { id: "max", label: "Maximum", hint: "The highest figure of the cluster's devices." },
];
/**
 * The Cluster Operators of the calculation panel (PANELS): they combine the outputs of the Parameter Operator, one for each
 * device's parameter. There is no latest reading here: that is the Parameter Operator Last Data Point.
 */
export const OUTPUT_OPERATORS: { id: Operation; label: string; hint: string }[] = [
  { id: "sum", label: "Summation", hint: "The individual outputs added up." },
  { id: "min", label: "Minimum", hint: "The lowest individual output." },
  { id: "max", label: "Maximum", hint: "The highest individual output." },
  { id: "average", label: "Mean", hint: "The mean of the individual outputs." },
  { id: "median", label: "Median", hint: "The middle individual output; for an even number, the mean of the two in the middle." },
  { id: "mode", label: "Mode", hint: "The individual output that comes most often. With none that comes twice there is no mode." },
];
export const isClusterOperator = (v: unknown): v is Operation => CLUSTER_OPERATORS.some((o) => o.id === v) || OUTPUT_OPERATORS.some((o) => o.id === v);

/**
 * The two ways EDIT sets up a cluster. "devices": the Operator Parameter and the Cluster Operator, for every reading of the
 * cluster. "outputs": the user also picks which of the cluster's parameters are used, and sees the output of each and the
 * final one. A location has the first one unless it is listed here.
 */
export type ClusterPanel = "devices" | "outputs";
const OUTPUTS_PANEL = new Set(["bangalore"]);
export const clusterPanelOf = (location: string | undefined): ClusterPanel => (location && OUTPUTS_PANEL.has(location) ? "outputs" : "devices");
/** What the fields of each are called and offer. */
export const PANELS: Record<ClusterPanel, { parameterOperator: string; operators: typeof CLUSTER_OPERATORS }> = {
  devices: { parameterOperator: "Operator Parameter", operators: CLUSTER_OPERATORS },
  outputs: { parameterOperator: "Parameter Operator", operators: OUTPUT_OPERATORS },
};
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
  /** Cluster mode: the Operator Parameter. `operation` is then the Cluster Operator. */
  parameter?: ParameterOperator;
  /** Cluster mode: the parameters of the cluster that are used, by their names in IOsense; left out, all of them. */
  parameters?: string[];
}
/** A parameter of a cluster: the sensors of its devices that have the same name in IOsense. */
export interface ClusterParameter {
  name: string;
  /** How many devices of the cluster have it. */
  devices: number;
  units: string[];
  /** Its readings are of energy meters that count up. */
  counts: boolean;
}
export const CLUSTER_PARAMETERS_MAX = 50;
export const PARAMETER_NAME_MAX = 120;
/** A cluster as EDIT shows it. */
export interface ClusterView {
  id: string;
  name: string;
  /** How many devices it has. */
  devices: number;
  /** The units of its readings: more than one, and they are not worked out together. */
  units: string[];
  /** Its readings are of energy meters that count up. */
  counts: boolean;
  parameters: ClusterParameter[];
}

/** How a reading is compared with a condition's value. */
export type Comparison = "=" | "!=" | ">" | ">=" | "<" | "<=";
export const COMPARISONS: { id: Comparison; label: string; name: string }[] = [
  { id: "=", label: "=", name: "is equal to" },
  { id: "!=", label: "≠", name: "is not equal to" },
  { id: ">", label: ">", name: "is more than" },
  { id: ">=", label: "≥", name: "is at least" },
  { id: "<", label: "<", name: "is less than" },
  { id: "<=", label: "≤", name: "is at most" },
];
export const isComparison = (v: unknown): v is Comparison => COMPARISONS.some((c) => c.id === v);
/** One condition of an element's image: while the latest reading of a sensor meets it, the element shows its image. */
export interface ImageCondition {
  devID: string;
  sensor: string;
  operator: Comparison;
  /** What the reading is compared with: a number, or a text for a sensor that gives texts. */
  value: string;
  /** The name of the uploaded image (its file on this server). */
  image: string;
}
/** Image mode of an element: the image it shows, and the images its conditions give it. The first condition that is met counts. */
export interface ElementImage {
  /** The Default Image; null: none (the element shows an image only while a condition is met). */
  image: string | null;
  conditions: ImageCondition[];
}
export const IMAGE_CONDITIONS_MAX = 10;
export const CONDITION_VALUE_MAX = 40;

const asNumber = (v: unknown): number | null => {
  const text = typeof v === "string" ? v.trim() : v;
  const n = typeof text === "number" ? text : typeof text === "string" && text !== "" ? Number(text) : typeof text === "boolean" ? Number(text) : Number.NaN;
  return Number.isFinite(n) ? n : null;
};
/** Whether a reading meets a condition. A sensor with no reading meets none, and a text is only equal or not equal. */
export function conditionMet(reading: unknown, operator: Comparison, value: string): boolean {
  if (reading === null || reading === undefined || reading === "") return false;
  const [a, b] = [asNumber(reading), asNumber(value)];
  if (a === null || b === null) {
    const same = String(reading).trim().toLowerCase() === value.trim().toLowerCase();
    return operator === "=" ? same : operator === "!=" ? !same : false;
  }
  // Readings are decimals made by calculation: the same number to a millionth is the same.
  const same = Math.abs(a - b) <= Math.max(1, Math.abs(b)) * 1e-9;
  switch (operator) {
    case "=": return same;
    case "!=": return !same;
    case ">": return a > b && !same;
    case ">=": return a > b || same;
    case "<": return a < b && !same;
    case "<=": return a < b || same;
  }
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
  /** Image mode: the element shows an image in place of a value, and is mapped to no device or cluster. */
  image?: ElementImage;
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

/** Units of energy: the sum of such readings over a time is the energy used in it, not the registers added up. */
const ENERGY_UNITS = new Set(["wh", "kwh", "mwh", "gwh", "kvah", "vah", "mvah", "kvarh", "varh", "mvarh", "j", "kj", "mj", "gj", "btu", "kbtu", "mbtu", "mmbtu", "trh", "tonh", "tr-h", "kcal", "mcal"]);
export const isEnergyUnit = (unit: string | undefined | null) => ENERGY_UNITS.has(unitKey(unit));

/** Units of power, current and flow: a reading says how much at that moment, not how much was used. */
const RATE_UNITS = new Set(["w", "kw", "mw", "va", "kva", "mva", "var", "kvar", "mvar", "a", "ma", "ka", "tr", "btu/h", "btu/hr", "kcal/h", "m3/h", "m3/hr", "m3/s", "l/s", "l/m", "lpm", "lps", "lph", "l/h", "cfm", "gpm", "m/s"]);

/** What is wrong with a row's cluster, Operator Parameter or Cluster Operator, and which of the three to change ("inputs": the picked parameters). */
export interface ClusterProblem {
  field: "cluster" | "inputs" | "parameter" | "operator";
  text: string;
}
const orOf = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}` : (names[0] ?? ""));
/**
 * Why a cluster with these units cannot be worked out by the picked pair; null when it can. One rule for EDIT, the
 * figures and the trend. Instantaneous is the latest reading of each device, whatever the Operator Parameter is.
 */
export function clusterProblem(parameter: ParameterOperator | "" | undefined, operation: Operation | "", { units, counts }: Pick<ClusterView, "units" | "counts">, panel: ClusterPanel = "devices"): ClusterProblem | null {
  const { parameterOperator, operators } = PANELS[panel];
  if (units.length > 1)
    return panel === "outputs"
      ? { field: "inputs", text: `The picked parameters have different units (${units.join(", ")}), so they are not worked out together. Select parameters of one unit.` }
      : { field: "cluster", text: `The readings of this cluster have different units (${units.join(", ")}), so they are not worked out together. Select another cluster.` };
  if (operation === "instant") return null;
  const unit = units[0] ?? "";
  if (parameter === "sum" && isLevelUnit(unit)) return { field: "parameter", text: `Readings in ${unit} are not added up: pick Mean, Median, Mode, Max or Min as the ${parameterOperator}.` };
  if (parameter === "sum" && counts) return { field: "parameter", text: `These meters count up, so their readings are not added up: pick Consumption as the ${parameterOperator}.` };
  if (parameter === "consumption" && (isLevelUnit(unit) || RATE_UNITS.has(unitKey(unit)))) return { field: "parameter", text: `Readings in ${unit} have no consumption: pick another ${parameterOperator}.` };
  if (operation === "sum" && isLevelUnit(unit)) return { field: "operator", text: `Readings in ${unit} are not added up: pick ${orOf(operators.filter((o) => o.id !== "instant" && o.id !== "sum").map((o) => o.label))}.` };
  return null;
}

/** What is known of a cluster when only these of its parameters are used (null: all). `gone`: those it no longer has. */
export function pickedView(view: ClusterView, parameters: string[] | null): Pick<ClusterView, "units" | "counts"> & { gone: string[] } {
  if (!parameters) return { units: view.units, counts: view.counts, gone: [] };
  const used = view.parameters.filter((p) => parameters.includes(p.name));
  return {
    units: [...new Map(used.flatMap((p) => p.units).map((u) => [unitKey(u), u])).values()],
    counts: used.some((p) => p.counts),
    gone: parameters.filter((name) => !view.parameters.some((p) => p.name === name)),
  };
}

/** The outputs of a cluster as EDIT shows them before the mapping is saved: one for each parameter of each device, and the final one. */
export interface ClusterOutputs {
  period: Period;
  unit: string;
  each: { device: string; parameter: string; value: number | null; time: string | null }[];
  final: { value: number | null; time: string | null; note?: string };
}
