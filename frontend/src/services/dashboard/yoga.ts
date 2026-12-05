/** Rule of the yoga air purifier counts. Pure: no requests, usable in tests. */

export interface YogaCounts {
  /** Number of purifiers mapped. */
  total: number;
  /** Purifiers reading above the limit, and at or below it; null while any reading is missing. */
  on: number | null;
  off: number | null;
  /** How many of the purifiers have no usable reading. */
  missing: number;
}

export type PurifierStatus = "on" | "off";

/**
 * One purifier from its latest reading: ON strictly above the limit, OFF at or
 * below it. No usable reading gives null, which is neither.
 */
export function purifierStatus(value: number | null | undefined, onAbove: number): PurifierStatus | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value > onAbove ? "on" : "off";
}

/**
 * Counts the purifiers that are on and off from their latest readings: ON is
 * strictly above the limit, OFF is at or below it. A missing reading is not
 * taken for OFF: with any reading missing, no counts are given, since they
 * would not add up to the total.
 */
export function yogaCounts(readings: (number | null | undefined)[], onAbove: number): YogaCounts {
  // The same rule as each purifier's own badge, so the counts and the list always agree.
  const statuses = readings.map((value) => purifierStatus(value, onAbove));
  const missing = statuses.filter((status) => status === null).length;
  if (missing > 0) return { total: readings.length, on: null, off: null, missing };
  const on = statuses.filter((status) => status === "on").length;
  return { total: readings.length, on, off: readings.length - on, missing: 0 };
}
