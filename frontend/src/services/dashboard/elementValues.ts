import "server-only";
import { getLastDataPoints } from "@/services/iosense";
import { PeriodError } from "./data";
import { operateClusterFigures, type ClusterSource } from "./clusterFigures";
import { clusterPanelOf, conditionMet, elementChanged, elementEffective, inputOperation, type ClusterPanel, type ElementSetting, type Operation, type OwnPreset } from "./elementConfig";
import { elementImageUrl, elementSettingsView } from "./elementStore";
import { floor4Daily, floor4Widgets, type Floor4Source, type Floor4Value, type Floor4Values, type Floor4Widget } from "./floor4";
import { readFloor4Layout } from "./floor4Layout";
import { readFloor4Mapping } from "./floor4Mapping";
import { getFloor4Values } from "./floor4Values";
import { floorOfKey, organisationOfKey } from "./floors";
import { findFloor } from "./floorStore";
import { operate, type Operated, type OperatorSource } from "./operations";
import { comparisonPeriod, periodProblem, presetPeriod, type Period } from "./period";

/** The period an element reads: the one picked on the page when it is connected to the Global Time Picker, else its own. */
export function elementPeriod(e: { global: boolean; period: OwnPreset }, picked: Period, now: number): Period {
  return e.global ? picked : presetPeriod(e.period, now);
}

/** The earlier period a card is compared with: the day before for today, else the equivalent earlier range (as the page compares). */
function earlierOf(e: { global: boolean; period: OwnPreset }, period: Period, now: number): Period {
  if (!e.global && e.period === "today") return presetPeriod("yesterday", now);
  return comparisonPeriod(period).period;
}

/** A card that shows the figure of the earlier period beside its own: a headline card, a design's energy meter, an energy card of the day. */
const compares = (w: Floor4Widget) => !!w.cluster || !!w.periodEnergy || (floor4Daily(w) && w.type !== "Table row");

/** The element shows energy used: meters of its cluster with no unit in IOsense are energy meters. */
export const showsEnergy = (w: Floor4Widget) => floor4Daily(w) || w.cluster?.read === "consumption";

/** How a cluster is set up on the floor of this key: by its location (the 4th floor's key has no added floor). */
function panelOfKey(key: string | undefined): ClusterPanel {
  return clusterPanelOf(key ? findFloor(organisationOfKey(key), floorOfKey(key))?.location : undefined);
}

/** What an element's figure is worked out from: its Cluster Operator's inputs, else what it is mapped to (a cluster by its Operator Parameter, or with none, as a whole). */
function sourceOf(w: Floor4Widget, setting: ElementSetting | undefined, mapped: Floor4Source | undefined, panel: ClusterPanel): OperatorSource | ClusterSource | null {
  if (setting?.operator?.inputs.length) return { inputs: setting.operator.inputs };
  if (mapped?.mode === "cluster") {
    const parameter = setting?.operator?.parameter;
    return parameter ? { clusterID: mapped.clusterID, name: mapped.name, parameter, panel, energy: showsEnergy(w) } : { clusterID: mapped.clusterID, level: w.cluster?.read === "average" };
  }
  if (mapped?.mode === "sensor") return { inputs: [{ devID: mapped.devID, sensor: mapped.sensor }] };
  return null;
}

const asValue = (o: Operated, operation: Operation, previous?: number | null): Floor4Value => ({
  value: o.value,
  unit: o.unit,
  time: o.time,
  ...(previous !== undefined ? { previous } : {}),
  ...(o.note ? { note: o.note } : {}),
  operation,
});

/** One element read by its settings: its operation over its period (and the earlier period, for a card that compares). */
async function settingValue(token: string, w: Floor4Widget, setting: ElementSetting | undefined, mapped: Floor4Source | undefined, floorPreset: OwnPreset, picked: Period, now: number, panel: ClusterPanel): Promise<Floor4Value> {
  const e = elementEffective(w, setting, floorPreset);
  const source = sourceOf(w, setting, mapped, panel);
  if (!source) return { value: null, unit: "", time: null, note: "Nothing is mapped." };
  const period = elementPeriod(e, picked, now);
  const operation = e.operation;
  const compare = compares(w) && (operation === "consumption" || operation === "average" || operation === "sum");
  // (Consumption is no Cluster Operator, and Sum is one only: each way of reading has the operations it can be saved with.)
  const read = (over: Period) => ("parameter" in source ? operateClusterFigures(token, source, operation === "consumption" ? "sum" : operation, over, now) : operate(token, source, inputOperation(operation), over, now));
  try {
    const [current, before] = await Promise.all([
      read(period),
      // The earlier figure is an extra: when it cannot be read, the card still shows its own.
      compare
        ? read(earlierOf(e, period, now)).catch((err) => {
            if ((err as { isAuthError?: boolean })?.isAuthError) throw err;
            return null;
          })
        : Promise.resolve(undefined),
    ]);
    return asValue(current, operation, before === undefined ? undefined : (before?.value ?? null));
  } catch (err) {
    if ((err as { isAuthError?: boolean })?.isAuthError) throw err;
    console.error(`[elements] ${w.id}:`, (err as Error)?.message);
    return { value: null, unit: "", time: null, note: "The figure could not be read from IOsense." };
  }
}

/**
 * The images of the elements in Image mode: the image of the first condition the latest reading of its sensor meets,
 * else the Default Image. Read in one request; with no reading from IOsense, the Default Image is shown.
 */
async function elementImages(session: { token: string; organisation?: string }, settings: Record<string, ElementSetting>, ids: string[]): Promise<Floor4Values> {
  const pairs = new Map<string, { devID: string; sensor: string }>();
  for (const id of ids) for (const c of settings[id].image!.conditions) pairs.set(`${c.devID}/${c.sensor}`, { devID: c.devID, sensor: c.sensor });
  let latest: Awaited<ReturnType<typeof getLastDataPoints>> = [];
  try {
    if (pairs.size) latest = await getLastDataPoints(session.token, [...pairs.values()]);
  } catch (err) {
    if ((err as { isAuthError?: boolean })?.isAuthError) throw err;
    console.error("[elements] the readings of the image conditions:", (err as Error)?.message);
  }
  const byPair = new Map(latest.map((p) => [`${p.devID}/${p.sensor}`, p]));
  return Object.fromEntries(
    ids.map((id): [string, Floor4Value] => {
      const { image, conditions } = settings[id].image!;
      const met = conditions.find((c) => {
        const point = byPair.get(`${c.devID}/${c.sensor}`);
        return !!point && point.time !== "N/A" && conditionMet(point.value, c.operator, c.value);
      });
      const point = met ? byPair.get(`${met.devID}/${met.sensor}`) : undefined;
      const shown = met?.image ?? image;
      return [id, { value: null, unit: "", time: point?.time ?? null, image: shown ? elementImageUrl(session.organisation as string, shown) : null }];
    }),
  );
}

/**
 * The values of a floor's page with the settings of its elements: an element whose time or Cluster Operator was set
 * is read by them (settingValue); every other element is read exactly as before (getFloor4Values).
 */
export async function getFloorValues(session: { token: string; organisation?: string }, picked: Period, /** What a row of the energy table with no setting of its own reads (getFloor4Values). */ rows: "today" | "period" = "today"): Promise<Floor4Values> {
  const now = Date.now();
  const problem = periodProblem(picked, now);
  if (problem) throw new PeriodError(problem);
  const { settings, floorPreset } = elementSettingsView(session.organisation);
  const mapping = readFloor4Mapping(session.organisation);
  const widgets = floor4Widgets(readFloor4Layout(session.organisation));
  const panel = panelOfKey(session.organisation);
  // An element in Image mode has an image and no value.
  const imaged = widgets.filter((w) => settings[w.id]?.image).map((w) => w.id);
  const changed = widgets.filter((w) => !imaged.includes(w.id) && (mapping[w.id] || settings[w.id]?.operator?.inputs.length) && elementChanged(w, settings[w.id], floorPreset));
  const ids = new Set([...changed.map((w) => w.id), ...imaged]);
  const rest = Object.fromEntries(Object.entries(mapping).filter(([id]) => !ids.has(id)));
  const [plain, own, images] = await Promise.all([
    Object.keys(rest).length ? getFloor4Values(session, picked, rest, rows) : Promise.resolve({} as Floor4Values),
    Promise.all(changed.map(async (w): Promise<[string, Floor4Value]> => [w.id, await settingValue(session.token, w, settings[w.id], mapping[w.id], floorPreset, picked, now, panel)])),
    imaged.length ? elementImages(session, settings, imaged) : Promise.resolve({} as Floor4Values),
  ]);
  return { ...plain, ...Object.fromEntries(own), ...images };
}

/** The figures of an element's pop-up: each area's operation over the element's period. */
export interface PopupValues {
  period: Period;
  /** Connected to the Global Time Picker (else the element's own period). */
  global: boolean;
  ownPeriod: OwnPreset;
  areas: Record<string, Floor4Value>;
}

export async function getPopupValues(session: { token: string; organisation?: string }, element: string, picked: Period): Promise<PopupValues | null> {
  const now = Date.now();
  const problem = periodProblem(picked, now);
  if (problem) throw new PeriodError(problem);
  const { settings, floorPreset } = elementSettingsView(session.organisation);
  const w = floor4Widgets(readFloor4Layout(session.organisation)).find((x) => x.id === element);
  const popup = settings[element]?.popup;
  if (!w || !popup?.image) return null;
  const e = elementEffective(w, settings[element], floorPreset);
  const period = elementPeriod(e, picked, now);
  const areas = await Promise.all(
    popup.areas.map(async (a): Promise<[string, Floor4Value]> => {
      if (!a.operator?.inputs.length) return [a.id, { value: null, unit: "", time: null, note: "Not mapped yet." }];
      try {
        return [a.id, asValue(await operate(session.token, { inputs: a.operator.inputs }, inputOperation(a.operator.operation), period, now), a.operator.operation)];
      } catch (err) {
        if ((err as { isAuthError?: boolean })?.isAuthError) throw err;
        console.error(`[elements] pop-up area of ${element}:`, (err as Error)?.message);
        return [a.id, { value: null, unit: "", time: null, note: "The figure could not be read from IOsense." }];
      }
    }),
  );
  return { period, global: e.global, ownPeriod: e.period, areas: Object.fromEntries(areas) };
}

