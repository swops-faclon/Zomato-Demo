import "server-only";
import { getDataByTimeRange } from "@/services/iosense";
import type { ElementInput } from "./elementConfig";
import { numberOf } from "./operations";
import { DAY_MS, MINUTE_MS, startOfSiteDay, type Period } from "./period";

/**
 * The readings of a sensor, counted by value: what Sum, Median and Mode are worked out from. IOsense's own widget has
 * no correct sum, and does not say when a mode is shared or when there is none, so the readings themselves are read.
 * A site day that is over does not change: it is kept for 6 hours, so a refresh reads only today again.
 */
export type Tally = ReadonlyMap<number, number>;

const KEEP_MS = 6 * 3_600_000;
/** The most different values that are kept, over all days. */
const KEPT_MAX = 4_000_000;
/** One request: at most a month of one sensor (about 1 second for a reading every 30 seconds). */
const RUN_MS = 31 * DAY_MS;
const AT_ONCE = 8;

const kept = new Map<string, { tally: Tally; at: number }>();
let keptValues = 0;
function keep(key: string, tally: Tally, at: number) {
  keptValues += tally.size - (kept.get(key)?.tally.size ?? 0);
  kept.delete(key);
  kept.set(key, { tally, at });
  for (const [k, old] of kept) {
    if (keptValues <= KEPT_MAX) break;
    kept.delete(k);
    keptValues -= old.tally.size;
  }
}

let running = 0;
const waiting: (() => void)[] = [];
/** A cluster has many devices: their readings are asked for a few at a time. */
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  else running++;
  try {
    return await work();
  } finally {
    // The place goes straight to the next one that waits.
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

interface Piece {
  range: number;
  startTime: number;
  endTime: number;
  /** A whole site day that is over: what it is kept under. */
  key: string | null;
  tally: Map<number, number>;
}

/** The readings of a sensor in each range, counted by value. The ranges do not overlap. */
export async function tallies(token: string, { devID, sensor }: ElementInput, ranges: Period[], now: number): Promise<Tally[]> {
  const found: Tally[][] = ranges.map(() => []);
  const missing: Piece[] = [];
  ranges.forEach((r, range) => {
    const last = Math.min(r.endTime, now);
    for (let day = startOfSiteDay(r.startTime); day <= last; day += DAY_MS) {
      const startTime = Math.max(day, r.startTime);
      const endTime = Math.min(day + DAY_MS - 1, last);
      const whole = startTime === day && endTime === day + DAY_MS - 1 && endTime < now - 10 * MINUTE_MS;
      const key = whole ? `${devID}/${sensor}/${day}` : null;
      const hit = key ? kept.get(key) : undefined;
      if (hit && now - hit.at < KEEP_MS) found[range].push(hit.tally);
      else missing.push({ range, startTime, endTime, key, tally: new Map() });
    }
  });
  missing.sort((a, b) => a.startTime - b.startTime);
  // Days that follow each other are read in one request.
  const runs: Piece[][] = [];
  for (const piece of missing) {
    const run = runs.at(-1);
    if (run && piece.startTime - run[run.length - 1].endTime < DAY_MS && piece.endTime - run[0].startTime < RUN_MS) run.push(piece);
    else runs.push([piece]);
  }
  await Promise.all(
    runs.map((run) =>
      inTurn(async () => {
        const points = (await getDataByTimeRange(token, devID, sensor, run[0].startTime, run[run.length - 1].endTime))
          // A reading with no time or no number is not one.
          .flatMap((p) => {
            const time = Date.parse(p.time);
            const value = numberOf(p.value);
            return Number.isFinite(time) && value !== null ? [{ time, value }] : [];
          })
          .sort((a, b) => a.time - b.time);
        let k = 0;
        let before = Number.NaN;
        for (const { time, value } of points) {
          // A time that comes twice is one reading.
          if (time === before) continue;
          before = time;
          while (k < run.length && run[k].endTime < time) k++;
          if (k === run.length) break;
          if (time < run[k].startTime) continue;
          // A calibrated reading can differ from the same one in its last digits (19.900000000000002).
          const v = Number(value.toPrecision(12));
          run[k].tally.set(v, (run[k].tally.get(v) ?? 0) + 1);
        }
        for (const piece of run) {
          if (piece.key) keep(piece.key, piece.tally, now);
          found[piece.range].push(piece.tally);
        }
      }),
    ),
  );
  return found.map((parts) => {
    if (parts.length === 1) return parts[0];
    const all = new Map<number, number>();
    for (const part of parts) for (const [v, n] of part) all.set(v, (all.get(v) ?? 0) + n);
    return all;
  });
}

/** The readings added up; null: there is none. */
export function sumOf(tally: Tally): number | null {
  if (!tally.size) return null;
  let sum = 0;
  for (const [v, n] of tally) sum += v * n;
  return sum;
}

/** The middle reading, or the mean of the two in the middle; null: there is none. */
export function medianOf(tally: Tally): number | null {
  let count = 0;
  for (const n of tally.values()) count += n;
  if (!count) return null;
  const sorted = [...tally].sort((a, b) => a[0] - b[0]);
  const at = (place: number) => {
    let seen = 0;
    for (const [v, n] of sorted) if ((seen += n) > place) return v;
    return sorted[sorted.length - 1][0];
  };
  return (at(Math.floor((count - 1) / 2)) + at(Math.floor(count / 2))) / 2;
}

/** The value read most often; null: no value was read twice. `shared`: how many values were read that often (the lowest of them is given). */
export function modeOf(tally: Tally): { value: number | null; shared: number } {
  let top = 1;
  let best: number[] = [];
  for (const [v, n] of tally) {
    if (n > top) [top, best] = [n, [v]];
    else if (n === top && top > 1) best.push(v);
  }
  return best.length ? { value: best.reduce((a, b) => Math.min(a, b)), shared: best.length } : { value: null, shared: 0 };
}
