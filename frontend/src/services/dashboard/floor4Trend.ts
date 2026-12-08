import "server-only";
import { getLastDataPoints, getWidgetData } from "@/services/iosense";
import { SITE_TIMEZONE } from "./config";
import { PeriodError } from "./data";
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
  const lines: { widget: Floor4Widget; source: Floor4Source }[] = [];
  for (const id of ids) {
    const widget = widgets.find((w) => w.id === id);
    if (!widget) throw new MappingError("Unknown element.");
    // An element of the pop-up that is not mapped has no line.
    if (mapping[id]) lines.push({ widget, source: mapping[id] });
  }
  if (lines.length === 0) throw new MappingError("Nothing of this element is mapped yet.");

  const base = { startTime: period.startTime, endTime: period.endTime, timezone: SITE_TIMEZONE, timeBucket: TIME_BUCKET[periodicity], timeFrame: periodicity, type: "combinedBarLineChartV2", cycleTime: "00:00" };
  const sensors = lines.flatMap((l) => (l.source.mode === "sensor" ? [{ id: l.widget.id, devID: l.source.devID, sensor: l.source.sensor, used: floor4Daily(l.widget) }] : []));
  const byTime = new Map<number, Record<string, number | null>>();
  const put = (key: string, id: string, value: number | null) => {
    const time = Number(key.split("-")[0]);
    if (Number.isFinite(time)) byTime.set(time, { ...byTime.get(time), [id]: value });
  };
  const [latest] = await Promise.all([
    sensors.length ? getLastDataPoints(session.token, sensors.map(({ devID, sensor }) => ({ devID, sensor }))) : Promise.resolve([]),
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

  return {
    period,
    periodicity,
    series: lines.map(({ widget, source }): Floor4TrendSeries => {
      const point = source.mode === "sensor" ? latest.find((p) => p.devID === source.devID && p.sensor === source.sensor) : undefined;
      return { id: widget.id, name: widget.name, kind: source.mode === "sensor" ? (floor4Daily(widget) ? "consumption" : "mean") : widget.cluster?.read === "average" ? "average" : "consumption", unit: point?.unit ?? "" };
    }),
    latest: Object.fromEntries(
      lines.flatMap(({ widget, source }): [string, ZoneReading][] => {
        if (source.mode !== "sensor") return [];
        const point = latest.find((p) => p.devID === source.devID && p.sensor === source.sensor);
        return [[widget.id, { value: numberOf(point?.value), time: point?.time && point.time !== "N/A" ? point.time : null }]];
      }),
    ),
    points: [...byTime].sort((a, b) => a[0] - b[0]).map(([time, values]) => ({ time, values: Object.fromEntries(lines.map((l) => [l.widget.id, values[l.widget.id] ?? null])) })),
    generatedAt: new Date(now).toISOString(),
  };
}
