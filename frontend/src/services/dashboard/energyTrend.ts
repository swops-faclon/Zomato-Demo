import "server-only";
import { getWidgetData } from "@/services/iosense";
import { DG_ENERGY_SENSOR, ENERGY_SENSOR, SITE_TIMEZONE } from "./config";
import { BUILT_IN, type Floor5Config } from "./floor5Config";
import { PeriodError } from "./data";
import type { EnergySource, EnergyTrend } from "./energy";
import { periodProblem, type Period } from "./period";
import { periodicityFor, type Periodicity, type TrendPoint } from "./zone";

const TIME_BUCKET: Record<Periodicity, string[]> = {
  hour: ["year", "month", "day", "hour"],
  day: ["year", "month", "day"],
  month: ["year", "month"],
};

/** The sensor behind each feed: the same two the source table reads. */
const SENSOR: Record<EnergySource, string> = { eb: ENERGY_SENSOR, dg: DG_ENERGY_SENSOR };

/** The sensor of the asked feed on the 5th floor's incomer of this device; undefined when the device is no incomer of the floor. */
export const energyMeterSensor = (devID: string, source: EnergySource, { ENERGY_METERS }: Floor5Config = BUILT_IN): string | undefined => ENERGY_METERS.find((m) => m.devID === devID)?.[source];

/**
 * An energy source's pop-up: the energy one incomer drew from the grid (EB) or
 * from the generator (DG) in each hour, day or month of the period. One request
 * for one device and one sensor, so the two feeds can never be mixed.
 */
export async function getEnergyTrend(token: string, devID: string, source: EnergySource, asked: Period, /** Another floor's own sensor for this feed; the 5th floor's when not given. */ sensor: string = SENSOR[source]): Promise<EnergyTrend> {
  const now = Date.now();
  const problem = periodProblem(asked, now);
  if (problem) throw new PeriodError(problem);
  // Nothing has been measured after "now".
  const period: Period = { startTime: asked.startTime, endTime: Math.min(asked.endTime, now) };
  const periodicity = periodicityFor(period);

  const widget = await getWidgetData(token, {
    startTime: period.startTime,
    endTime: period.endTime,
    timezone: SITE_TIMEZONE,
    timeBucket: TIME_BUCKET[periodicity],
    timeFrame: periodicity,
    type: "combinedBarLineChartV2",
    cycleTime: "00:00",
    config: [{ type: "device" as const, devID, sensor, operator: "consumption", key: "value" }],
  });

  const points = Object.entries(widget.data[periodicity] ?? {})
    .map(([key, series]): TrendPoint => {
      const point = series.find((p) => p.devID === devID && p.sensor === sensor);
      const value = typeof point?.data === "number" ? point.data : Number(point?.data);
      return { time: Number(key.split("-")[0]), values: { value: Number.isFinite(value) ? value : null } };
    })
    .filter((point) => Number.isFinite(point.time))
    .sort((a, b) => a.time - b.time);

  return { devID, source, sensor, period, periodicity, points, generatedAt: new Date(now).toISOString() };
}
