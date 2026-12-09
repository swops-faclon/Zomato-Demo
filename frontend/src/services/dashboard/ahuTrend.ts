import "server-only";
import { getWidgetData } from "@/services/iosense";
import type { AhuTrend } from "./ahu";
import { SITE_TIMEZONE, UPS_PAGE } from "./config";
import { BUILT_IN, type Floor5Config } from "./floor5Config";
import { PeriodError } from "./data";
import { periodProblem, type Period } from "./period";
import { runSlug } from "./runStatus";
import { periodicityFor, type Periodicity, type TrendPoint } from "./zone";

const TIME_BUCKET: Record<Periodicity, string[]> = {
  hour: ["year", "month", "day", "hour"],
  day: ["year", "month", "day"],
  month: ["year", "month"],
};

/**
 * What a unit's chart can show, by its slug: for each metric, the device and
 * the sensor of each line. An AHU: temperature (supply and return air), co2,
 * valve (chilled water valve and fresh air damper feedback). The CSU:
 * temperature (BTU temperature 1 as "supply", 2 as "return") and flow.
 * A UPS (slug = its id, "ups-1" …): power and outputCurrent, each with one
 * line per phase (r, y, b), and battery (positive and negative battery voltage).
 * Undefined for a unit that has no chart.
 */
export function trendUnit(slug: string, { CSU_MONITOR, RUN_STATUS_UNITS, UPS_UNITS }: Floor5Config = BUILT_IN): { devID: string; metrics: Record<string, Record<string, string>> } | undefined {
  const unit = RUN_STATUS_UNITS.find((u) => runSlug(u.label) === slug);
  if (unit?.card) {
    const metrics: Record<string, Record<string, string>> = { temperature: { supply: unit.card.supplyAir, return: unit.card.returnAir } };
    if (unit.parameters) {
      metrics.co2 = { co2: unit.parameters.co2 };
      metrics.valve = { chilledWater: unit.parameters.chilledWater, freshAirDamper: unit.parameters.freshAirDamper };
    }
    // A unit that was added in EDIT LAYOUT has no chart until its device and sensors are mapped.
    const mapped = Object.fromEntries(Object.entries(metrics).filter(([, sensors]) => Object.values(sensors).every((sensor) => sensor)));
    return unit.devID && Object.keys(mapped).length ? { devID: unit.devID, metrics: mapped } : undefined;
  }
  if (unit?.status.kind === "csu") {
    const { btu } = CSU_MONITOR;
    return { devID: btu.devID, metrics: { temperature: { supply: btu.temp1, return: btu.temp2 }, flow: { flow: btu.flow } } };
  }
  const ups = UPS_UNITS.find((u) => u.id === slug);
  if (ups) {
    const phases = (key: string) => {
      const [r, y, b] = UPS_PAGE.phases.find((row) => row.key === key)!.sensors;
      return { r, y, b };
    };
    return { devID: ups.devID, metrics: {
        power: phases("outputPower"),
        outputCurrent: phases("outputCurrent"),
        battery: { ...UPS_PAGE.battery },
      },
    };
  }
  return undefined;
}

/**
 * The chart of a unit's pop-up: the mean of each line of one metric in each
 * hour, day or month of the period. One request; each line is found by its
 * own device and sensor, so two lines cannot swap.
 */
export async function getAhuTrend(token: string, slug: string, asked: Period, metric = "temperature", config: Floor5Config = BUILT_IN): Promise<AhuTrend> {
  const unit = trendUnit(slug, config);
  if (!unit) throw new PeriodError("Unknown unit.");
  return getUnitTrend(token, slug, unit, asked, metric);
}

/** The same chart for a unit whose device and sensors are given by the caller (another floor's own settings). */
export async function getUnitTrend(token: string, slug: string, unit: { devID: string; metrics: Record<string, Record<string, string>> }, asked: Period, metric = "temperature"): Promise<AhuTrend> {
  const sensors = unit.metrics[metric];
  if (!sensors) throw new PeriodError("Unknown metric.");
  const now = Date.now();
  const problem = periodProblem(asked, now);
  if (problem) throw new PeriodError(problem);
  // Nothing has been measured after "now".
  const period: Period = { startTime: asked.startTime, endTime: Math.min(asked.endTime, now) };
  const periodicity = periodicityFor(period);
  const lines = Object.entries(sensors).map(([key, sensor]) => ({ key, sensor }));

  const widget = await getWidgetData(token, {
    startTime: period.startTime,
    endTime: period.endTime,
    timezone: SITE_TIMEZONE,
    timeBucket: TIME_BUCKET[periodicity],
    timeFrame: periodicity,
    type: "combinedBarLineChartV2",
    cycleTime: "00:00",
    config: lines.map((l) => ({ type: "device" as const, devID: unit.devID, sensor: l.sensor, operator: "mean", key: l.key })),
  });

  const points = Object.entries(widget.data[periodicity] ?? {})
    .map(([key, series]): TrendPoint => {
      const values: Record<string, number | null> = {};
      for (const l of lines) {
        const point = series.find((p) => p.devID === unit.devID && p.sensor === l.sensor);
        const value = typeof point?.data === "number" ? point.data : Number(point?.data);
        values[l.key] = point?.data === null || point?.data === undefined || !Number.isFinite(value) ? null : value;
      }
      return { time: Number(key.split("-")[0]), values };
    })
    .filter((point) => Number.isFinite(point.time))
    .sort((a, b) => a.time - b.time);

  return {
    unit: slug,
    devID: unit.devID,
    metric,
    sensors,
    period,
    periodicity,
    points,
    generatedAt: new Date(now).toISOString(),
  };
}
