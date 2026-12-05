import "server-only";
import { getDataByTimeRange } from "@/services/iosense";
import { YOGA_LOCATIONS, YOGA_ON_ABOVE } from "./config";
import { PeriodError } from "./data";
import { DAY_MS, periodProblem, type Period } from "./period";
import { countOffEvents, purifierStatus, yogaSlug, type PurifierState, type YogaOffBar, type YogaOffHistory } from "./yoga";

/** Readings arrive every 30 seconds; a long period is read in pieces of this size. */
const CHUNK_MS = 10 * DAY_MS;
/** How far back the reading before the period is looked for. */
const LOOK_BACK_MS = 60 * 60 * 1000;

export const yogaLocation = (slug: string) => YOGA_LOCATIONS.find((l) => yogaSlug(l.label) === slug && l.purifiers);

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

/** One purifier: its real readings of the period, in time order, counted by state transitions. */
async function offEvents(token: string, devID: string, sensor: string, period: Period): Promise<{ events: number; readings: number }> {
  let state = await stateBefore(token, devID, sensor, period.startTime);
  let events = 0;
  let readings = 0;
  // The newest reading already counted: pieces share their edges, and no reading is counted twice.
  let seen = period.startTime - 1;
  for (let from = period.startTime; from < period.endTime; from += CHUNK_MS) {
    const to = Math.min(from + CHUNK_MS, period.endTime);
    const points = (await getDataByTimeRange(token, devID, sensor, from, to))
      .map((p) => ({ time: Date.parse(p.time), value: p.value }))
      .filter((p) => Number.isFinite(p.time) && p.time > seen && p.time <= period.endTime)
      .sort((a, b) => a.time - b.time);
    if (points.length === 0) continue;
    const counted = countOffEvents(points.map((p) => p.value), YOGA_ON_ABOVE, state);
    events += counted.events;
    readings += counted.readings;
    state = counted.last;
    seen = points[points.length - 1].time;
  }
  return { events, readings };
}

/**
 * The OFF history pop-up of one location: for each of its purifiers, how many
 * separate times it went off in the period. Read from the purifier's own
 * device and sensor; nothing is filled in when there are no readings.
 */
export async function getYogaOffHistory(token: string, slug: string, asked: Period): Promise<YogaOffHistory> {
  const location = yogaLocation(slug);
  if (!location?.purifiers) throw new PeriodError("Unknown location.");
  const now = Date.now();
  const problem = periodProblem(asked, now);
  if (problem) throw new PeriodError(problem);
  // Nothing has been measured after "now".
  const period: Period = { startTime: asked.startTime, endTime: Math.min(asked.endTime, now) };

  const purifiers = await Promise.all(
    location.purifiers.map(async ({ name, sensor }): Promise<YogaOffBar> => {
      const { events, readings } = await offEvents(token, location.devID, sensor, period);
      return { name, sensor, offEvents: readings > 0 ? events : null, readings };
    }),
  );
  return { label: location.label, devID: location.devID, onAbove: YOGA_ON_ABOVE, period, purifiers, generatedAt: new Date(now).toISOString() };
}
