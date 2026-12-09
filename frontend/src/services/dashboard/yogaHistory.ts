import "server-only";
import { getDataByTimeRange } from "@/services/iosense";
import { YOGA_ON_ABOVE } from "./config";
import { BUILT_IN, type Floor5Config } from "./floor5Config";
import { PeriodError } from "./data";
import { DAY_MS, periodProblem, siteParts, siteTime, type Period } from "./period";
import { purifierStatus, yogaSlug, type PurifierState, type YogaOffBar, type YogaOffHistory, type YogaOffMonth } from "./yoga";

/** Readings arrive every 30 seconds; a long period is read in pieces of this size. */
const CHUNK_MS = 10 * DAY_MS;
/** Pieces of one sensor read at the same time. */
const PARALLEL = 4;
/** How far back the reading before the period is looked for. */
const LOOK_BACK_MS = 60 * 60 * 1000;

/** The location of that name, with the air purifiers that have a sensor. One that was added in EDIT LAYOUT and is not mapped yet is no location here. */
export const yogaLocation = (slug: string, { YOGA_LOCATIONS }: Floor5Config = BUILT_IN) => {
  const location = YOGA_LOCATIONS.find((l) => yogaSlug(l.label) === slug && l.purifiers);
  if (!location?.devID) return undefined;
  const purifiers = location.purifiers!.filter((p) => p.sensor);
  return purifiers.length ? { ...location, purifiers } : undefined;
};

/** Site midnight at the start of the month that holds the instant. */
function monthStart(time: number): number {
  const { year, month } = siteParts(time);
  return siteTime(year, month, 1);
}

/** The purifier's state from its last reading in the hour before the period, when there is one. */
async function stateBefore(token: string, devID: string, sensor: string, startTime: number): Promise<PurifierState> {
  const points = await getDataByTimeRange(token, devID, sensor, startTime - LOOK_BACK_MS, startTime - 1);
  let newest: { time: number; value: number } | null = null;
  for (const p of points) {
    const time = Date.parse(p.time);
    if (time < startTime && purifierStatus(p.value, YOGA_ON_ABOVE) && (!newest || time > newest.time)) newest = { time, value: p.value };
  }
  return newest ? purifierStatus(newest.value, YOGA_ON_ABOVE)! : "unknown";
}

interface Counted {
  events: number;
  readings: number;
  /** The same counts by the month the reading falls in; an event belongs to the month it starts in. */
  months: Map<number, { events: number; readings: number }>;
}

/**
 * One purifier: its real readings of the period, in time order, counted by
 * state transitions (the rule of countOffEvents in yoga.ts, kept per month).
 */
async function offEvents(token: string, devID: string, sensor: string, period: Period): Promise<Counted> {
  const starts: number[] = [];
  for (let from = period.startTime; from < period.endTime; from += CHUNK_MS) starts.push(from);
  let state = await stateBefore(token, devID, sensor, period.startTime);
  const counted: Counted = { events: 0, readings: 0, months: new Map() };
  // The newest reading already counted: pieces share their edges, and no reading is counted twice.
  let seen = period.startTime - 1;
  for (let i = 0; i < starts.length; i += PARALLEL) {
    const pieces = await Promise.all(
      starts.slice(i, i + PARALLEL).map((from) => getDataByTimeRange(token, devID, sensor, from, Math.min(from + CHUNK_MS, period.endTime))),
    );
    for (const piece of pieces) {
      const points = piece
        .map((p) => ({ time: Date.parse(p.time), value: p.value }))
        .filter((p) => Number.isFinite(p.time) && p.time > seen && p.time <= period.endTime)
        .sort((a, b) => a.time - b.time);
      for (const point of points) {
        const status = purifierStatus(point.value, YOGA_ON_ABOVE);
        // An unusable value is a gap: neither ON nor OFF, and the state carries over it.
        if (status === null) continue;
        const key = monthStart(point.time);
        const month = counted.months.get(key) ?? { events: 0, readings: 0 };
        month.readings += 1;
        counted.readings += 1;
        if (status === "off" && state !== "off") {
          month.events += 1;
          counted.events += 1;
        }
        counted.months.set(key, month);
        state = status;
      }
      if (points.length) seen = points[points.length - 1].time;
    }
  }
  return counted;
}

/**
 * The OFF history pop-up of one location. Without a sensor: for each of its
 * purifiers, how many separate times it went off in the period. With a sensor:
 * that purifier alone, month by month. Read from the purifier's own device and
 * sensor; nothing is filled in when there are no readings.
 */
export async function getYogaOffHistory(token: string, slug: string, asked: Period, sensor?: string, config: Floor5Config = BUILT_IN): Promise<YogaOffHistory> {
  return getLocationOffHistory(token, yogaLocation(slug, config), asked, sensor);
}

/** The same history for a location whose device and purifiers are given by the caller (another floor's own settings). */
export async function getLocationOffHistory(token: string, location: { label: string; devID: string; purifiers?: { name: string; sensor: string }[] } | undefined, asked: Period, sensor?: string): Promise<YogaOffHistory> {
  if (!location?.purifiers) throw new PeriodError("Unknown location.");
  const one = sensor ? location.purifiers.find((p) => p.sensor === sensor) : undefined;
  if (sensor && !one) throw new PeriodError("Unknown air purifier.");
  const now = Date.now();
  const problem = periodProblem(asked, now);
  if (problem) throw new PeriodError(problem);
  // Nothing has been measured after "now".
  const period: Period = { startTime: asked.startTime, endTime: Math.min(asked.endTime, now) };
  const base = { label: location.label, devID: location.devID, onAbove: YOGA_ON_ABOVE, period, generatedAt: new Date(now).toISOString() };

  if (one) {
    const counted = await offEvents(token, location.devID, one.sensor, period);
    // Every month the period touches gets a bar, with or without readings.
    const months: YogaOffMonth[] = [];
    for (let time = monthStart(period.startTime); time <= period.endTime; ) {
      const month = counted.months.get(time);
      months.push({ time, offEvents: month ? month.events : null, readings: month?.readings ?? 0 });
      const { year, month: m } = siteParts(time);
      time = siteTime(year, m + 1, 1);
    }
    return { ...base, purifiers: [], single: { name: one.name, sensor: one.sensor, months } };
  }

  const purifiers = await Promise.all(
    location.purifiers.map(async ({ name, sensor: s }): Promise<YogaOffBar> => {
      const { events, readings } = await offEvents(token, location.devID, s, period);
      return { name, sensor: s, offEvents: readings > 0 ? events : null, readings };
    }),
  );
  return { ...base, purifiers };
}
