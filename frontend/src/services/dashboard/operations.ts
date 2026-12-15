import "server-only";
import { getDataByTimeRange, getLastDataPoints, getWidgetData, IOsenseError } from "@/services/iosense";
import { SITE_TIMEZONE, SITE_UTC_OFFSET_MS } from "./config";
import { clusterValue } from "./data";
import { clusterInputs } from "./clusterMembers";
import { isEnergyUnit, isLevelUnit, sumProblem, unitKey, type ElementInput, type Operation } from "./elementConfig";
import { DAY_MS, type Period } from "./period";

/**
 * The calculation engine of the Operations (Cluster Operator, and the areas of a pop-up): one figure from one or
 * more inputs over a period, read from IOsense with the same calls as the rest of the page (getLastDPsofDevicesAndSensorCalibrated,
 * getWidgetData, getDataByTimeRangeWithCalibration). Nothing is made up: an input with no reading is left out, and
 * inputs of different units are not combined.
 */
export interface Operated {
  value: number | null;
  unit: string;
  /** Instantaneous: the time of the latest reading; MIN / MAX: when it was read. ISO, or null. */
  time: string | null;
  /** How the figure was made, or why there is none, in plain words. */
  note?: string;
}

/**
 * What is worked out: device and sensor inputs, or an IOsense cluster. A cluster with a `parameter` (its Operator
 * Parameter) is worked out from its members that carry it, which gives IOsense's own figure of the cluster; one
 * without is read as a whole (its members added up, or averaged for levels). `energy`: the element shows energy used.
 */
export type OperatorSource = { inputs: ElementInput[]; energy?: boolean } | { clusterID: string; name?: string; parameter?: string; level: boolean; energy?: boolean };

type Frame = "month" | "day" | "hour";
const TIME_BUCKET: Record<Frame, string[]> = { month: ["year", "month"], day: ["year", "month", "day"], hour: ["year", "month", "day", "hour"] };
type Series = { devID: string; sensor: string } | { clusterID: string; clusterOperator: "sum" | "mean" | "min" | "max" };
interface Bucket {
  startTime: number;
  endTime: number;
  /** One value per series, in the order asked; null where IOsense has none. */
  values: (number | null)[];
}

const numberOf = (raw: unknown): number | null => {
  const value = typeof raw === "number" ? raw : raw === null || raw === undefined || raw === "" ? Number.NaN : Number(raw);
  return Number.isFinite(value) ? value : null;
};
const iso = (t: number) => new Date(t).toISOString();
const quietAuth = (e: unknown) => {
  if (e instanceof IOsenseError && e.isAuthError) throw e;
};

/** The figure of every series per calendar month, day or hour of the site, the first and last cut to the period. */
async function buckets(token: string, period: Period, frame: Frame, series: Series[], operator: string): Promise<Bucket[]> {
  if (!series.length || period.endTime <= period.startTime) return [];
  const widget = await getWidgetData(token, {
    startTime: period.startTime,
    endTime: period.endTime,
    timezone: SITE_TIMEZONE,
    timeBucket: TIME_BUCKET[frame],
    timeFrame: frame,
    type: "combinedBarLineChartV2",
    cycleTime: "00:00",
    config: series.map((s, i) => ("clusterID" in s ? { type: "cluster" as const, clusterID: s.clusterID, operator, clusterOperator: s.clusterOperator, key: `s${i}` } : { type: "device" as const, devID: s.devID, sensor: s.sensor, operator, key: `s${i}` })),
  });
  return Object.entries(widget.data[frame] ?? {})
    .map(([key, points]): Bucket => {
      const [startTime, endTime] = key.split("-").map(Number);
      // Each point is found by its own device and sensor (or cluster), never by its key alone: IOsense can answer the running
      // month from a cache that carries another request's keys.
      const values = series.map((s, i) => {
        const point = points.find((p) => ("clusterID" in s ? p.clusterID === s.clusterID : p.devID === s.devID && p.sensor === s.sensor)) ?? (series.length === 1 ? points[0] : points.find((p) => p.key === `s${i}`));
        return numberOf(point?.data);
      });
      return { startTime, endTime, values };
    })
    .filter((b) => Number.isFinite(b.startTime) && Number.isFinite(b.endTime))
    .sort((a, b) => a.startTime - b.startTime);
}

/** The inputs once each (the same device and sensor twice is counted once). */
const distinct = (inputs: ElementInput[]) => inputs.filter((x, i) => inputs.findIndex((y) => y.devID === x.devID && y.sensor === x.sensor) === i);

/** The unit of the inputs, or why they are not combined. */
function unitOf(points: { unit?: string }[]): { unit: string; mixed: string[] } {
  const seen = new Map<string, string>();
  for (const p of points) {
    const key = unitKey(p.unit);
    if (key && !seen.has(key)) seen.set(key, (p.unit ?? "").trim());
  }
  return { unit: [...seen.values()][0] ?? "", mixed: seen.size > 1 ? [...seen.values()] : [] };
}

/** A month's average of each input, weighted by how much of the period each month covers. */
function weighted(months: Bucket[], i: number): number | null {
  let sum = 0;
  let weight = 0;
  for (const m of months) {
    const v = m.values[i];
    if (v === null) continue;
    const length = m.endTime - m.startTime;
    sum += v * length;
    weight += length;
  }
  return weight ? sum / weight : null;
}

/* Consumption of one meter. */

type MeterKind = "cumulative" | "interval";
const kinds = new Map<string, { kind: MeterKind; at: number }>();
const KIND_TTL_MS = 6 * 3_600_000;
/** The most series of one request: a cluster can have dozens of meters. */
const SERIES_MAX = 25;
const groups = <T,>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
/**
 * Whether a meter counts up (a cumulative register: energy used = last − first) or gives the energy of each interval
 * (energy used = the sum of its readings): over its last 14 days, a register's lowest reading of a day is not below the
 * highest of the day before. Too few days to tell: a register, as energy meters are.
 */
export async function meterKinds(token: string, inputs: ElementInput[], now: number): Promise<MeterKind[]> {
  const keyOf = (x: ElementInput) => `${x.devID}/${x.sensor}`;
  const unknown = distinct(inputs).filter((x) => {
    const known = kinds.get(keyOf(x));
    return !known || now - known.at >= KIND_TTL_MS;
  });
  await Promise.all(
    groups(unknown, SERIES_MAX).map(async (group) => {
      let lows: Bucket[] = [];
      let highs: Bucket[] = [];
      try {
        const span = { startTime: now - 14 * 86_400_000, endTime: now };
        [lows, highs] = await Promise.all([buckets(token, span, "day", group, "min"), buckets(token, span, "day", group, "max")]);
      } catch (e) {
        quietAuth(e);
      }
      group.forEach((x, k) => {
        let kind: MeterKind = "cumulative";
        const days = lows.flatMap((d, i) => {
          const [low, high] = [d.values[k], highs[i]?.values[k]];
          return low !== null && low !== undefined && high !== null && high !== undefined ? [{ low, high }] : [];
        });
        if (days.length >= 3) {
          let steady = 0;
          for (let i = 1; i < days.length; i++) if (days[i].low >= days[i - 1].high - Math.max(1e-6, Math.abs(days[i - 1].high) * 0.001)) steady++;
          kind = steady / (days.length - 1) >= 0.8 ? "cumulative" : "interval";
        }
        kinds.set(keyOf(x), { kind, at: now });
      });
    }),
  );
  return inputs.map((x) => kinds.get(keyOf(x))?.kind ?? "cumulative");
}

/*
 * The readings of an interval meter, added up. IOsense's widget "sum" (and "count") do not give the sum of the readings
 * (checked against the raw readings: 80 for a day of 2,880 temperature readings of 20 °C), so the readings themselves
 * are read, one site day at a time. A day that is over does not change: it is kept for 6 hours (at most RAW_POINTS_MAX
 * readings in all), so a refresh reads only today again.
 */
type RawDay = { times: Float64Array; values: Float64Array; at: number };
const rawDays = new Map<string, RawDay>();
let rawPoints = 0;
const RAW_POINTS_MAX = 2_000_000;
const RAW_PARALLEL = 6;
const siteDayStart = (t: number) => Math.floor((t + SITE_UTC_OFFSET_MS) / DAY_MS) * DAY_MS - SITE_UTC_OFFSET_MS;

async function rawDay(token: string, input: ElementInput, start: number, now: number): Promise<RawDay> {
  const end = start + DAY_MS - 1;
  const key = `${input.devID}/${input.sensor}/${start}`;
  const over = end < now - 10 * 60_000;
  const kept = rawDays.get(key);
  if (kept && over && now - kept.at < KIND_TTL_MS) return kept;
  const points = await getDataByTimeRange(token, input.devID, input.sensor, start, Math.min(end, now));
  const good = points.flatMap((p) => {
    const time = Date.parse(p.time);
    const value = numberOf(p.value);
    // A reading that is not a number, or below zero, is not energy used.
    return Number.isFinite(time) && value !== null && value >= 0 ? [{ time, value }] : [];
  });
  const day: RawDay = { times: Float64Array.from(good, (g) => g.time), values: Float64Array.from(good, (g) => g.value), at: now };
  if (over) {
    if (kept) rawPoints -= kept.times.length;
    rawDays.delete(key);
    rawDays.set(key, day);
    rawPoints += day.times.length;
    for (const [k, d] of rawDays) {
      if (rawPoints <= RAW_POINTS_MAX) break;
      rawDays.delete(k);
      rawPoints -= d.times.length;
    }
  }
  return day;
}

/** An interval meter's readings added up over each range (null: no reading in it). */
export async function rawTotals(token: string, input: ElementInput, ranges: Period[], now: number): Promise<(number | null)[]> {
  const live = ranges.filter((r) => r.endTime > r.startTime);
  if (!live.length) return ranges.map(() => null);
  const first = siteDayStart(Math.min(...live.map((r) => r.startTime)));
  const last = Math.min(now, Math.max(...live.map((r) => r.endTime)));
  const starts: number[] = [];
  for (let t = first; t <= last; t += DAY_MS) starts.push(t);
  const days: RawDay[] = new Array(starts.length);
  for (let i = 0; i < starts.length; i += RAW_PARALLEL) {
    const part = await Promise.all(starts.slice(i, i + RAW_PARALLEL).map((t) => rawDay(token, input, t, now)));
    part.forEach((d, j) => (days[i + j] = d));
  }
  return ranges.map((r) => {
    let total: number | null = null;
    for (const d of days) {
      for (let k = 0; k < d.times.length; k++) {
        const t = d.times[k];
        if (t >= r.startTime && t <= r.endTime) total = (total ?? 0) + d.values[k];
      }
    }
    return total;
  });
}

/**
 * The energy each meter used over the period. A register: last − first reading of each month; a month with no figure
 * (the meter started part-way) or a negative one (the meter was reset or rolled over) is read again per day, and a
 * negative day (the reset) is left out. An interval meter: its readings added up.
 */
async function meterConsumption(token: string, inputs: ElementInput[], period: Period, now: number): Promise<{ value: number | null; resets: number }[]> {
  const kindOf = await meterKinds(token, inputs, now);
  const registers = inputs.filter((_, i) => kindOf[i] === "cumulative");
  const used = new Map<ElementInput, { value: number | null; resets: number }>();
  await Promise.all([
    ...inputs.filter((_, i) => kindOf[i] === "interval").map(async (x) => used.set(x, { value: (await rawTotals(token, x, [period], now))[0], resets: 0 })),
    ...groups(registers, SERIES_MAX).map(async (group) => {
      const months = await buckets(token, period, "month", group, "consumption");
      const sums = group.map(() => ({ value: null as number | null, resets: 0 }));
      const add = (i: number, v: number) => (sums[i].value = (sums[i].value ?? 0) + v);
      await Promise.all(
        months.map(async (m) => {
          const again: number[] = [];
          m.values.forEach((v, i) => (v !== null && v >= 0 ? add(i, v) : again.push(i)));
          if (!again.length) return;
          const days = await buckets(token, { startTime: m.startTime, endTime: m.endTime }, "day", again.map((i) => group[i]), "consumption");
          for (const d of days)
            d.values.forEach((v, k) => {
              if (v === null) return;
              if (v < 0) sums[again[k]].resets++;
              else add(again[k], v);
            });
        }),
      );
      group.forEach((x, i) => used.set(x, sums[i]));
    }),
  ]);
  return inputs.map((x) => used.get(x) ?? { value: null, resets: 0 });
}

/* MIN and MAX, with when. */

/**
 * The lowest or highest reading of the series over the period, and when: the month that holds it, then its day, then its
 * hour, then (a device) the reading itself.
 */
async function extreme(token: string, series: Series[], period: Period, which: "min" | "max"): Promise<{ value: number; time: string | null } | null> {
  const better = (a: number, b: number) => (which === "min" ? a < b : a > b);
  const pick = (list: Bucket[], only?: number) => {
    let best: { value: number; bucket: Bucket; i: number } | null = null;
    for (const b of list)
      b.values.forEach((v, i) => {
        if (v === null || (only !== undefined && i !== only)) return;
        if (!best || better(v, best.value)) best = { value: v, bucket: b, i };
      });
    return best as { value: number; bucket: Bucket; i: number } | null;
  };
  const month = pick(await buckets(token, period, "month", series, which));
  if (!month) return null;
  const one = [series[month.i]];
  let at: Bucket = month.bucket;
  let time: string | null = null;
  try {
    const day = pick(await buckets(token, { startTime: at.startTime, endTime: at.endTime }, "day", one, which));
    if (day) {
      at = day.bucket;
      const hour = pick(await buckets(token, { startTime: at.startTime, endTime: at.endTime }, "hour", one, which));
      if (hour) {
        at = hour.bucket;
        time = iso(at.startTime);
        const s = one[0];
        if (!("clusterID" in s)) {
          const points = await getDataByTimeRange(token, s.devID, s.sensor, at.startTime, at.endTime);
          let found: { value: number; time: string } | null = null;
          for (const p of points) {
            const v = numberOf(p.value);
            if (v !== null && (!found || better(v, found.value))) found = { value: v, time: p.time };
          }
          if (found) time = new Date(found.time).toISOString();
        }
      }
    }
  } catch (e) {
    // When cannot be narrowed down: the figure stands, with the start of the stretch it was found in.
    quietAuth(e);
    time = time ?? iso(at.startTime);
  }
  return { value: month.value, time };
}

/**
 * One figure for the source over the period by the operation.
 * - Instantaneous: the latest reading of each input; several are added up, or averaged when they are levels (temperature,
 *   humidity, voltage…). The period is not used.
 * - Average: the mean of the readings over the period (each input's month means weighted by the time they cover); several
 *   inputs: the mean of their averages.
 * - Consumption: the energy used over the period by each meter (meterConsumption), added up.
 * - Sum (a cluster's parameter): energy is Consumption; any other amount (power, current, flow) is the mean of each input
 *   over the period, added up. Levels (temperature, humidity…) are never added up: no figure, and the note says why.
 * - MIN / MAX: the lowest / highest reading of any input over the period, and when.
 * Inputs with different units are not combined: the figure is empty and the note says why.
 */
export async function operate(token: string, source: OperatorSource, operation: Operation, period: Period, now = Date.now()): Promise<Operated> {
  const span: Period = { startTime: period.startTime, endTime: Math.min(period.endTime, now) };
  if ("clusterID" in source) {
    if (source.parameter === undefined) return operateCluster(token, source, operation === "sum" ? "consumption" : operation, span, now);
    const members = await clusterInputs(token, source, source.parameter);
    if ("problem" in members) return { value: null, unit: "", time: null, note: members.problem };
    return operate(token, { inputs: members.inputs, energy: source.energy }, operation, period, now);
  }
  const inputs = distinct(source.inputs);
  if (!inputs.length) return { value: null, unit: "", time: null, note: "No input is mapped." };
  const latest = await getLastDataPoints(token, inputs);
  const pointOf = (x: ElementInput) => latest.find((p) => p.devID === x.devID && p.sensor === x.sensor);
  const { unit, mixed } = unitOf(inputs.map((x) => ({ unit: pointOf(x)?.unit })));
  if (mixed.length) return { value: null, unit: "", time: null, note: `The inputs have different units (${mixed.join(", ")}), so they are not combined. Pick inputs of one kind.` };
  const many = inputs.length > 1;

  if (operation === "instant") {
    const read = inputs.flatMap((x) => {
      const p = pointOf(x);
      const v = numberOf(p?.value);
      return v === null ? [] : [{ value: v, time: p?.time && p.time !== "N/A" ? p.time : null }];
    });
    if (!read.length) return { value: null, unit, time: null, note: "No input has a reading." };
    const level = isLevelUnit(unit);
    const total = read.reduce((a, r) => a + r.value, 0);
    const times = read.flatMap((r) => (r.time ? [Date.parse(r.time)] : [])).filter(Number.isFinite);
    const missing = inputs.length - read.length;
    return {
      value: level ? total / read.length : total,
      unit,
      time: times.length ? iso(Math.max(...times)) : null,
      ...(many ? { note: `${level ? "Average" : "Sum"} of the latest readings of ${read.length} input${read.length === 1 ? "" : "s"}${missing ? ` (${missing} with no reading left out)` : ""}.` } : {}),
    };
  }

  const problem = operation === "sum" ? sumProblem(unit) : "";
  if (problem) return { value: null, unit, time: null, note: problem };
  // A meter with no unit in IOsense is an energy meter when the element shows energy.
  const consumption = operation === "consumption" || (operation === "sum" && (isEnergyUnit(unit) || (!unit && !!source.energy)));

  if (operation === "average" || (operation === "sum" && !consumption)) {
    const months = await buckets(token, span, "month", inputs, "mean");
    const each = inputs.map((_, i) => weighted(months, i)).filter((v): v is number => v !== null);
    if (!each.length) return { value: null, unit, time: null, note: "No reading in the time period." };
    if (operation === "sum") return { value: each.reduce((a, b) => a + b, 0), unit, time: null, ...(many ? { note: `The averages of ${each.length} input${each.length === 1 ? "" : "s"} over the time period, added up.` } : {}) };
    return { value: each.reduce((a, b) => a + b, 0) / each.length, unit, time: null, ...(many ? { note: `Average of ${each.length} input${each.length === 1 ? "" : "s"} over the time period.` } : {}) };
  }

  if (consumption) {
    const used = await meterConsumption(token, inputs, span, now);
    const known = used.filter((u) => u.value !== null);
    if (!known.length) return { value: null, unit: unit || "kWh", time: null, note: "No reading in the time period." };
    const resets = used.reduce((a, u) => a + u.resets, 0);
    const notes = [many ? `Sum of ${known.length} meter${known.length === 1 ? "" : "s"}.` : "", resets ? `${resets} day${resets === 1 ? "" : "s"} with a meter reset left out.` : ""].filter(Boolean);
    return { value: known.reduce((a, u) => a + (u.value as number), 0), unit: unit || "kWh", time: null, ...(notes.length ? { note: notes.join(" ") } : {}) };
  }

  const found = await extreme(token, inputs, span, operation === "min" ? "min" : "max");
  if (!found) return { value: null, unit, time: null, note: "No reading in the time period." };
  return { value: found.value, unit, time: found.time };
}

/** The operation on an IOsense cluster (no unit is known for one; the element shows its own). */
async function operateCluster(token: string, source: { clusterID: string; level: boolean }, operation: Exclude<Operation, "sum">, span: Period, now: number): Promise<Operated> {
  const zero = span.endTime - span.startTime <= 26 * 3_600_000 ? "value" : "noData";
  if (operation === "average" || operation === "consumption") {
    const value = await clusterValue(token, span, source.clusterID, operation, zero);
    return { value, unit: "", time: null };
  }
  if (operation === "instant") {
    // The latest figure of the cluster: its last reading of the last two days.
    const days = await buckets(token, { startTime: now - 2 * 86_400_000, endTime: now }, "day", [{ clusterID: source.clusterID, clusterOperator: source.level ? "mean" : "sum" }], "lastDP");
    const last = [...days].reverse().find((d) => d.values[0] !== null);
    return { value: last?.values[0] ?? null, unit: "", time: last ? iso(last.startTime) : null };
  }
  const found = await extreme(token, [{ clusterID: source.clusterID, clusterOperator: operation }], span, operation);
  return found ? { value: found.value, unit: "", time: found.time } : { value: null, unit: "", time: null, note: "No reading in the time period." };
}

/**
 * The units of inputs, read from their latest readings: for a save to refuse inputs that cannot be combined.
 * Returns the different units when there are more than one.
 */
export async function mixedUnits(token: string, inputs: ElementInput[]): Promise<string[]> {
  const list = distinct(inputs);
  if (list.length < 2) return [];
  const latest = await getLastDataPoints(token, list);
  return unitOf(list.map((x) => ({ unit: latest.find((p) => p.devID === x.devID && p.sensor === x.sensor)?.unit }))).mixed;
}
