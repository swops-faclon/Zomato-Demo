import "server-only";
import { PeriodError } from "./data";
import { elementChanged, elementEffective, type ElementSetting, type Operation, type OwnPreset } from "./elementConfig";
import { elementSettingsView } from "./elementStore";
import { floor4Daily, floor4Widgets, type Floor4Source, type Floor4Value, type Floor4Values, type Floor4Widget } from "./floor4";
import { readFloor4Layout } from "./floor4Layout";
import { readFloor4Mapping } from "./floor4Mapping";
import { getFloor4Values } from "./floor4Values";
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

/** What an element's figure is worked out from: its Cluster Operator's inputs, else what it is mapped to. */
function sourceOf(w: Floor4Widget, setting: ElementSetting | undefined, mapped: Floor4Source | undefined): OperatorSource | null {
  if (setting?.operator?.inputs.length) return { inputs: setting.operator.inputs };
  if (mapped?.mode === "cluster") return { clusterID: mapped.clusterID, level: w.cluster?.read === "average" };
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
async function settingValue(token: string, w: Floor4Widget, setting: ElementSetting | undefined, mapped: Floor4Source | undefined, floorPreset: OwnPreset, picked: Period, now: number): Promise<Floor4Value> {
  const e = elementEffective(w, setting, floorPreset);
  const source = sourceOf(w, setting, mapped);
  if (!source) return { value: null, unit: "", time: null, note: "Nothing is mapped." };
  const period = elementPeriod(e, picked, now);
  const operation = e.operation;
  const compare = compares(w) && (operation === "consumption" || operation === "average");
  try {
    const [current, before] = await Promise.all([
      operate(token, source, operation, period, now),
      // The earlier figure is an extra: when it cannot be read, the card still shows its own.
      compare
        ? operate(token, source, operation, earlierOf(e, period, now), now).catch((err) => {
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
  const changed = widgets.filter((w) => (mapping[w.id] || settings[w.id]?.operator?.inputs.length) && elementChanged(w, settings[w.id], floorPreset));
  const ids = new Set(changed.map((w) => w.id));
  const rest = Object.fromEntries(Object.entries(mapping).filter(([id]) => !ids.has(id)));
  const [plain, own] = await Promise.all([
    Object.keys(rest).length ? getFloor4Values(session, picked, rest, rows) : Promise.resolve({} as Floor4Values),
    Promise.all(changed.map(async (w): Promise<[string, Floor4Value]> => [w.id, await settingValue(session.token, w, settings[w.id], mapping[w.id], floorPreset, picked, now)])),
  ]);
  return { ...plain, ...Object.fromEntries(own) };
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
        return [a.id, asValue(await operate(session.token, { inputs: a.operator.inputs }, a.operator.operation, period, now), a.operator.operation)];
      } catch (err) {
        if ((err as { isAuthError?: boolean })?.isAuthError) throw err;
        console.error(`[elements] pop-up area of ${element}:`, (err as Error)?.message);
        return [a.id, { value: null, unit: "", time: null, note: "The figure could not be read from IOsense." }];
      }
    }),
  );
  return { period, global: e.global, ownPeriod: e.period, areas: Object.fromEntries(areas) };
}

