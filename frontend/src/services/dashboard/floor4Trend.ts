import "server-only";
import { getLastDataPoints, getWidgetData } from "@/services/iosense";
import { SITE_TIMEZONE } from "./config";
import { PeriodError } from "./data";
import { combine, countsUp } from "./clusterFigures";
import { clusterInputs } from "./clusterMembers";
import { clusterProblem, isEnergyUnit, isLevelUnit, unitKey, type ElementOperator, type Operation, type ParameterOperator } from "./elementConfig";
import { readElementSettings } from "./elementStore";
import { meterKinds, rawTotals } from "./operations";
import { modeOf, sumOf, tallies } from "./readings";
import { floor4Daily, floor4Widgets, type Floor4Source, type Floor4Widget } from "./floor4";
import { readFloor4Layout } from "./floor4Layout";
import { MappingError, readFloor4Mapping } from "./floor4Mapping";
import { periodProblem, type Period } from "./period";
import { periodicityFor, type Periodicity, type TrendPoint, type ZoneReading } from "./zone";

const TIME_BUCKET: Record<Periodicity, string[]> = {
  hour: ["year", "month", "day", "hour"],
  day: ["year", "month", "day"],
  month: ["year", "month"],
};

/** One line of an element's pop-up chart. */
export interface Floor4TrendSeries {
  id: string;
  name: string;
  /** What each point is: the mean of a sensor's readings, or a cluster's energy or average, in that hour, day or month. */
  kind: "mean" | "consumption" | "average";
  unit: string;
}

export interface Floor4Trend {
  period: Period;
  periodicity: Periodicity;
  series: Floor4TrendSeries[];
  /** The latest reading of each sensor line, by element id (a cluster has none). */
  latest: Record<string, ZoneReading>;
  /** One value per element id in each point. */
  points: TrendPoint[];
  generatedAt: string;
}

const numberOf = (raw: unknown) => {
  const value = typeof raw === "number" ? raw : raw === null || raw === undefined || raw === "" ? Number.NaN : Number(raw);
  return Number.isFinite(value) ? value : null;
};

/**
 * The pop-up chart of one or more elements of the 4th floor (for example a row's EB and DG), for the
 * signed-in user's organisation: what each is mapped to, per hour, day or month over the period.
 * A sensor gives the mean of its readings in each stretch (an energy element, read per day on the page: the energy used in it); a cluster gives its energy or its average,
 * as its card reads it. Every line is read apart, by its own device and sensor or cluster.
 */
/** An element that shows energy used: a meter of it with no unit in IOsense is an energy meter. */
const energyOf = (w: Floor4Widget) => floor4Daily(w) || w.cluster?.read === "consumption";

/** How each input of a line is read in a stretch when its operator has no Operator Parameter (device inputs). */
const READ_OF: Record<Operation, ParameterOperator> = { instant: "mean", average: "mean", consumption: "consumption", sum: "consumption", min: "min", max: "max", median: "mean", mode: "mean" };
/** The figure IOsense itself gives for a stretch; Sum and Mode are worked out from the readings (readings.ts). */
const WIDGET_OF: Record<ParameterOperator, string> = { mean: "mean", median: "median", min: "min", max: "max", first: "firstDP", last: "lastDP", consumption: "consumption", sum: "mean", mode: "mean" };

/** The most lines of one pop-up: every BTU meter of the Total HVAC box. */
export const FLOOR4_TREND_MAX = 8;

export async function getFloor4Trend(session: { token: string; organisation?: string }, ids: string[], asked: Period): Promise<Floor4Trend> {
  const now = Date.now();
  const problem = periodProblem(asked, now);
  if (problem) throw new PeriodError(problem);
  const period: Period = { startTime: asked.startTime, endTime: Math.min(asked.endTime, now) };
  const periodicity = periodicityFor(period);
  if (ids.length < 1 || ids.length > FLOOR4_TREND_MAX || new Set(ids).size !== ids.length) throw new MappingError(`Send one to ${FLOOR4_TREND_MAX} element ids.`);
  const widgets = floor4Widgets(readFloor4Layout(session.organisation));
  const mapping = readFloor4Mapping(session.organisation);
  const settings = readElementSettings(session.organisation);
  const lines: { widget: Floor4Widget; source: Floor4Source }[] = [];
  // An element with a Cluster Operator of device inputs: one line of its inputs worked out together in each stretch.
  const operated: { widget: Floor4Widget; operator: ElementOperator }[] = [];
  for (const id of ids) {
    const widget = widgets.find((w) => w.id === id);
    if (!widget) throw new MappingError("Unknown element.");
    const operator = settings[id]?.operator;
    if (operator?.inputs.length) operated.push({ widget, operator });
    else if (operator?.parameter !== undefined && mapping[id]?.mode === "cluster") {
      // A cluster with an Operator Parameter: the same line, of the cluster's members.
      const members = await clusterInputs(session.token, { ...mapping[id], parameters: operator.parameters });
      if ("problem" in members) throw new MappingError(`${widget.name}: ${members.problem}`);
      operated.push({ widget, operator: { ...operator, inputs: members.inputs } });
    }
    // An element of the pop-up that is not mapped has no line.
    else if (mapping[id]) lines.push({ widget, source: mapping[id] });
  }
  if (lines.length === 0 && operated.length === 0) throw new MappingError("Nothing of this element is mapped yet.");

  const base = { startTime: period.startTime, endTime: period.endTime, timezone: SITE_TIMEZONE, timeBucket: TIME_BUCKET[periodicity], timeFrame: periodicity, type: "combinedBarLineChartV2", cycleTime: "00:00" };
  const sensors = lines.flatMap((l) => (l.source.mode === "sensor" ? [{ id: l.widget.id, devID: l.source.devID, sensor: l.source.sensor, used: floor4Daily(l.widget) }] : []));
  const byTime = new Map<number, Record<string, number | null>>();
  const put = (key: string, id: string, value: number | null) => {
    const time = Number(key.split("-")[0]);
    if (Number.isFinite(time)) byTime.set(time, { ...byTime.get(time), [id]: value });
  };
  const operatorInputs = operated.flatMap((o) => o.operator.inputs);
  const [latest, inputsLatest] = await Promise.all([
    sensors.length ? getLastDataPoints(session.token, sensors.map(({ devID, sensor }) => ({ devID, sensor }))) : Promise.resolve([]),
    operatorInputs.length ? getLastDataPoints(session.token, operatorInputs) : Promise.resolve([]),
    // The sensors: one request; each line is found by its device and sensor, never by position.
    sensors.length
      ? getWidgetData(session.token, { ...base, config: sensors.map((s) => ({ type: "device" as const, devID: s.devID, sensor: s.sensor, operator: s.used ? "consumption" : "mean", key: s.id })) }).then((widget) => {
          for (const [key, series] of Object.entries(widget.data[periodicity] ?? {})) for (const s of sensors) put(key, s.id, numberOf(series.find((p) => p.devID === s.devID && p.sensor === s.sensor)?.data));
        })
      : null,
    // A cluster: a request of its own, so its points cannot be taken for another line's.
    ...lines.map(async ({ widget, source }) => {
      if (source.mode !== "cluster") return;
      const read = widget.cluster?.read ?? "consumption";
      const data = await getWidgetData(session.token, { ...base, config: [{ type: "cluster" as const, clusterID: source.clusterID, operator: read === "consumption" ? "consumption" : "mean", clusterOperator: read === "average" ? "mean" : "sum", key: "value" }] });
      for (const [key, series] of Object.entries(data.data[periodicity] ?? {})) put(key, widget.id, numberOf(series[0]?.data));
    }),
  ]);
  // A Cluster Operator: its inputs read per stretch by its operation (a cluster: by its Operator Parameter), then added up
  // (energy, power), averaged (levels, Average), or the lowest / highest of them (MIN, MAX). Inputs of different units have no line.
  const unitOfInputs = (o: { operator: ElementOperator }) => {
    const units = [...new Set(o.operator.inputs.map((x) => unitKey(inputsLatest.find((p) => p.devID === x.devID && p.sensor === x.sensor)?.unit)).filter(Boolean))];
    return { units, unit: inputsLatest.find((p) => o.operator.inputs.some((x) => x.devID === p.devID && x.sensor === p.sensor) && unitKey(p.unit))?.unit ?? "" };
  };
  /** How each input is read in a stretch. Instantaneous has no period: its line is the mean of each stretch. */
  const readOf = ({ operation, parameter }: ElementOperator) => (operation === "instant" ? READ_OF.instant : (parameter ?? READ_OF[operation]));
  await Promise.all(
    operated.map(async (o) => {
      const { units, unit } = unitOfInputs(o);
      if (units.length > 1) return;
      const now = Date.now();
      const { operation, parameter } = o.operator;
      const read = readOf(o.operator);
      const energy = isEnergyUnit(unit) || (!unit && energyOf(o.widget));
      // What has no figure has no line.
      if (parameter && clusterProblem(parameter, operation, { units, counts: await countsUp(session.token, o.operator.inputs, read, energy, now) })) return;
      // Consumption of an interval meter is its readings added up in each stretch (IOsense's own "sum" is not that sum).
      const interval = read === "consumption" ? (await meterKinds(session.token, o.operator.inputs, now)).map((kind) => kind === "interval") : o.operator.inputs.map(() => false);
      const own = read === "sum" || read === "mode";
      const data = await getWidgetData(session.token, { ...base, config: o.operator.inputs.map((x, i) => ({ type: "device" as const, devID: x.devID, sensor: x.sensor, operator: interval[i] ? "mean" : WIDGET_OF[read], key: `i${i}` })) });
      const stretches = Object.entries(data.data[periodicity] ?? {});
      const ranges = stretches.map(([key]) => {
        const [startTime, endTime] = key.split("-").map(Number);
        return { startTime, endTime };
      });
      const sums = await Promise.all(
        o.operator.inputs.map(async (x, i) => {
          if (interval[i]) return rawTotals(session.token, x, ranges, now);
          if (!own) return null;
          // (IOsense gives a stretch's end in whole seconds.)
          return (await tallies(session.token, x, ranges.map((r) => ({ startTime: r.startTime, endTime: Math.floor(r.endTime / 1000) * 1000 + 999 })), now)).map((t) => (read === "sum" ? sumOf(t) : modeOf(t).value));
        }),
      );
      for (const [n, [key, series]] of stretches.entries()) {
        const values = o.operator.inputs.map((x, i) => (sums[i] ? (sums[i]?.[n] ?? null) : numberOf(series.find((p) => p.devID === x.devID && p.sensor === x.sensor)?.data))).filter((v): v is number => v !== null);
        if (!values.length) {
          put(key, o.widget.id, null);
          continue;
        }
        put(key, o.widget.id, combine(values, operation === "instant" ? (isLevelUnit(unit) ? "average" : "sum") : operation === "consumption" ? "sum" : operation));
      }
    }),
  );

  return {
    period,
    periodicity,
    series: [
      ...lines.map(({ widget, source }): Floor4TrendSeries => {
        const point = source.mode === "sensor" ? latest.find((p) => p.devID === source.devID && p.sensor === source.sensor) : undefined;
        return { id: widget.id, name: widget.name, kind: source.mode === "sensor" ? (floor4Daily(widget) ? "consumption" : "mean") : widget.cluster?.read === "average" ? "average" : "consumption", unit: point?.unit ?? "" };
      }),
      ...operated.map((o): Floor4TrendSeries => ({ id: o.widget.id, name: o.widget.name, kind: readOf(o.operator) === "consumption" ? "consumption" : o.operator.operation === "average" ? "average" : "mean", unit: unitOfInputs(o).unit })),
    ],
    latest: Object.fromEntries(
      lines.flatMap(({ widget, source }): [string, ZoneReading][] => {
        if (source.mode !== "sensor") return [];
        const point = latest.find((p) => p.devID === source.devID && p.sensor === source.sensor);
        return [[widget.id, { value: numberOf(point?.value), time: point?.time && point.time !== "N/A" ? point.time : null }]];
      }),
    ),
    points: [...byTime].sort((a, b) => a[0] - b[0]).map(([time, values]) => ({ time, values: Object.fromEntries([...lines.map((l) => l.widget.id), ...operated.map((o) => o.widget.id)].map((id) => [id, values[id] ?? null])) })),
    generatedAt: new Date(now).toISOString(),
  };
}
