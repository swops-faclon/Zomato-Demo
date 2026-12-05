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

/** What is known of a purifier just before a period starts. */
export type PurifierState = PurifierStatus | "unknown";

/**
 * Counts the separate OFF events in readings given in time order. An event
 * starts when a reading is at or below the limit and the reading before it was
 * not; further readings at or below the limit belong to the same event; a
 * reading above the limit ends it. `before` is the state just ahead of the
 * first reading: "off" means an event was already running, so its readings
 * are not counted as a new one. Unusable values are skipped: a gap is taken
 * for neither ON nor OFF, and the state carries over it.
 */
export function countOffEvents(
  values: Iterable<number | null | undefined>,
  onAbove: number,
  before: PurifierState = "unknown",
): { events: number; readings: number; last: PurifierState } {
  let state = before;
  let events = 0;
  let readings = 0;
  for (const value of values) {
    const status = purifierStatus(value, onAbove);
    if (status === null) continue;
    readings += 1;
    if (status === "off" && state !== "off") events += 1;
    state = status;
  }
  return { events, readings, last: state };
}

/** One purifier's bar in the OFF history pop-up. */
export interface YogaOffBar {
  name: string;
  sensor: string;
  /** Separate OFF events in the period; null when the period holds no reading. */
  offEvents: number | null;
  /** Usable readings the count was worked out from. */
  readings: number;
}

/** One month's bar of a single purifier. */
export interface YogaOffMonth {
  /** Site midnight at the start of the month. */
  time: number;
  /** OFF events that started in the month; null when the month holds no reading. */
  offEvents: number | null;
  readings: number;
}

/** Answer of GET /api/yoga-off-history. */
export interface YogaOffHistory {
  label: string;
  devID: string;
  onAbove: number;
  period: { startTime: number; endTime: number };
  /** Every purifier of the location, compared over the whole period (no `sensor` asked). */
  purifiers: YogaOffBar[];
  /** With one purifier asked for: that purifier alone, month by month. */
  single?: { name: string; sensor: string; months: YogaOffMonth[] };
  generatedAt: string;
}

export const yogaSlug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
