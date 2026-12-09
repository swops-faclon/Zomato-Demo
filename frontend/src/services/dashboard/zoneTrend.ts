import "server-only";
import { getLastDataPoints, getWidgetData, type LastDataPoint } from "@/services/iosense";
import { SITE_TIMEZONE, ZONE_DETAILS, type ZoneDetailConfig } from "./config";
import { BUILT_IN, isFloor5Zone, zoneDetailOf, type Floor5Config } from "./floor5Config";
import { PeriodError } from "./data";
import { periodProblem, type Period } from "./period";
import type { CalloutId } from "./types";
import { periodicityFor, type Periodicity, type TrendPoint, type ZoneReading, type ZoneTrend } from "./zone";

const TIME_BUCKET: Record<Periodicity, string[]> = {
  hour: ["year", "month", "day", "hour"],
  day: ["year", "month", "day"],
  month: ["year", "month"],
};

const reading = (point: LastDataPoint | undefined): ZoneReading => {
  // A status code can arrive as text ("1").
  const value = point?.value === null || point?.value === undefined ? Number.NaN : Number(point.value);
  return {
    value: Number.isFinite(value) ? value : null,
    time: point?.time && point.time !== "N/A" ? point.time : null,
  };
};

/** A zone, room or leak detector of the organisation's plan that reads a device. */
export const isZoneId = (id: string, config: Floor5Config = BUILT_IN): id is CalloutId =>
  (config === BUILT_IN ? Object.hasOwn(ZONE_DETAILS, id) : isFloor5Zone(config, id)) && zoneDetailOf(config, id as CalloutId).sensors.every((s) => s.devID && s.sensor);

/**
 * A zone pop-up's data from IOsense: the latest reading of each of the zone's
 * sensors, and the charted ones per hour, day or month over the period.
 * Temperature and humidity are means; a leak status is the last one of each stretch.
 * Two requests in parallel; every series is kept apart by its device and sensor.
 */
export function getZoneTrend(token: string, zone: CalloutId, asked: Period, config: Floor5Config = BUILT_IN): Promise<ZoneTrend> {
  return sensorTrend(token, zone, zoneDetailOf(config, zone), asked);
}

/** The same read for the sensors given (the 4th floor's zones take theirs from the saved mapping). */
export async function sensorTrend(token: string, zone: CalloutId, { kind, sensors }: Pick<ZoneDetailConfig, "kind" | "sensors">, asked: Period): Promise<ZoneTrend> {
  const now = Date.now();
  const problem = periodProblem(asked, now);
  if (problem) throw new PeriodError(problem);
  // Nothing has been measured after "now".
  const period: Period = { startTime: asked.startTime, endTime: Math.min(asked.endTime, now) };
  const periodicity = periodicityFor(period);
  const charted = sensors.filter((s) => s.trend);

  const [latest, widget] = await Promise.all([
    getLastDataPoints(token, sensors.map(({ devID, sensor }) => ({ devID, sensor }))),
    getWidgetData(token, {
      startTime: period.startTime,
      endTime: period.endTime,
      timezone: SITE_TIMEZONE,
      timeBucket: TIME_BUCKET[periodicity],
      timeFrame: periodicity,
      type: "combinedBarLineChartV2",
      cycleTime: "00:00",
      config: charted.map((s) => ({
        type: "device" as const,
        devID: s.devID,
        sensor: s.sensor,
        operator: kind === "leak" ? "lastDP" : "mean",
        key: s.key,
      })),
    }),
  ]);

  const points = Object.entries(widget.data[periodicity] ?? {})
    .map(([key, series]): TrendPoint => {
      const values: Record<string, number | null> = {};
      for (const s of charted) {
        // Found by device and sensor, never by position, so two series cannot swap.
        const point = series.find((p) => p.devID === s.devID && p.sensor === s.sensor);
        const value = typeof point?.data === "number" ? point.data : Number(point?.data);
        values[s.key] = Number.isFinite(value) ? value : null;
      }
      return { time: Number(key.split("-")[0]), values };
    })
    .filter((point) => Number.isFinite(point.time))
    .sort((a, b) => a.time - b.time);

  return {
    zone,
    period,
    periodicity,
    latest: Object.fromEntries(
      sensors.map((s) => [s.key, reading(latest.find((p) => p.devID === s.devID && p.sensor === s.sensor))]),
    ),
    points,
    generatedAt: new Date(now).toISOString(),
  };
}
