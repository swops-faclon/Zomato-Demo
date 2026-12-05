import "server-only";
import { getWidgetData } from "@/services/iosense";
import type { AhuTrend } from "./ahu";
import { RUN_STATUS_UNITS, SITE_TIMEZONE } from "./config";
import { PeriodError } from "./data";
import { periodProblem, type Period } from "./period";
import { runSlug } from "./runStatus";
import { periodicityFor, type Periodicity, type TrendPoint } from "./zone";

const TIME_BUCKET: Record<Periodicity, string[]> = {
  hour: ["year", "month", "day", "hour"],
  day: ["year", "month", "day"],
  month: ["year", "month"],
};

/** A unit whose supply and return air temperature are mapped, by its slug. */
export const trendUnit = (slug: string) => RUN_STATUS_UNITS.find((u) => u.card && runSlug(u.label) === slug);

/**
 * The chart of a unit's pop-up: its supply and return air temperature, as the
 * mean of each hour, day or month of the period. One request; each line is
 * found by its own device and sensor, so the two cannot swap.
 */
export async function getAhuTrend(token: string, slug: string, asked: Period): Promise<AhuTrend> {
  const unit = trendUnit(slug);
  if (!unit?.card) throw new PeriodError("Unknown unit.");
  const now = Date.now();
  const problem = periodProblem(asked, now);
  if (problem) throw new PeriodError(problem);
  // Nothing has been measured after "now".
  const period: Period = { startTime: asked.startTime, endTime: Math.min(asked.endTime, now) };
  const periodicity = periodicityFor(period);
  const lines = [
    { key: "supply", sensor: unit.card.supplyAir },
    { key: "return", sensor: unit.card.returnAir },
  ];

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
    sensors: { supply: unit.card.supplyAir, return: unit.card.returnAir },
    period,
    periodicity,
    points,
    generatedAt: new Date(now).toISOString(),
  };
}
