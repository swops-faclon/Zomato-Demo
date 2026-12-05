// Zone detail pop-up: shapes and rules shared by the browser and the server.

import { TEMPERATURE_STATUS_LIMITS } from "./config";
import { DAY_MS, type Period } from "./period";
import type { CalloutId } from "./types";

export type TemperatureStatus = "cold" | "normal" | "hot";

/** Below 22 °C is Cold, 22 to 24 °C (both included) is Normal, above 24 °C is Hot. */
export function temperatureStatus(celsius: number | null): TemperatureStatus | null {
  if (celsius === null || !Number.isFinite(celsius)) return null;
  if (celsius < TEMPERATURE_STATUS_LIMITS.coldBelow) return "cold";
  if (celsius > TEMPERATURE_STATUS_LIMITS.hotAbove) return "hot";
  return "normal";
}

/** How long one point of the trend chart covers. */
export type Periodicity = "hour" | "day" | "month";

export const PERIODICITY_LABEL: Record<Periodicity, string> = {
  hour: "Hourly",
  day: "Daily",
  month: "Monthly",
};

/** Hourly points up to two days, daily up to about three months, monthly beyond. */
export function periodicityFor(period: Period): Periodicity {
  const length = period.endTime - period.startTime;
  if (length <= 2 * DAY_MS) return "hour";
  if (length <= 93 * DAY_MS) return "day";
  return "month";
}

export type LeakStatus = "healthy" | "isolate" | "disable" | "alarm";

const LEAK_STATUS: Record<number, LeakStatus> = { 1: "healthy", 2: "isolate", 3: "disable", 4: "alarm" };

/**
 * Water-leak detector status from its D0 value: 1 Healthy, 2 Isolate, 3 Disable, 4 Alarm.
 * "unknown" for any other value; null when there is no reading at all.
 */
export function leakStatus(d0: number | null): LeakStatus | "unknown" | null {
  if (d0 === null || !Number.isFinite(d0)) return null;
  return LEAK_STATUS[d0] ?? "unknown";
}

export interface ZoneReading {
  value: number | null;
  /** ISO time of the reading; null when the sensor has never reported. */
  time: string | null;
}

export interface TrendPoint {
  /** Start of the hour, day or month the point stands for, epoch ms. */
  time: number;
  /** One value per charted sensor key; null when the sensor reported nothing in that stretch. */
  values: Record<string, number | null>;
}

export interface ZoneTrend {
  zone: CalloutId;
  period: Period;
  periodicity: Periodicity;
  /** Latest reading of every sensor of the zone, by sensor key. */
  latest: Record<string, ZoneReading>;
  points: TrendPoint[];
  generatedAt: string;
}
