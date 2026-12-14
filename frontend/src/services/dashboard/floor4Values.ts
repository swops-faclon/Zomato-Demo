import "server-only";
import { getLastDataPoints } from "@/services/iosense";
import { clusterValue, periodConsumption, PeriodError, sensorAverage } from "./data";
import { floor4Daily, floor4Widgets, type Floor4Mapping, type Floor4Values } from "./floor4";
import { readFloor4Layout } from "./floor4Layout";
import { readFloor4Mapping } from "./floor4Mapping";
import { comparisonPeriod, periodProblem, presetPeriod, type Period } from "./period";

/**
 * The live values of the 4th floor's mapped elements, for the signed-in user's organisation.
 * A device and sensor: the sensor's latest reading, with its own unit; an energy element (a row of the
 * energy table, Today's EB / DG, a BTU meter): the energy the meter used today (00:00 to now), as on the 5th floor. A cluster (data cards):
 * the cluster's energy or average over the card's own time (the picked range, or today).
 * A cluster card also carries the figure of the earlier period it is compared with, as the 5th
 * floor's cards do: the equivalent earlier range for the picked range, the whole of yesterday for today.
 * A data card of the picked range mapped to one sensor in place of a cluster reads that sensor the same way
 * (its energy used, or its average, over the range and the earlier range); a design's energy meter is also
 * compared with the earlier range.
 * An element that is not mapped has no entry; a read that fails leaves its element with no value.
 */
export async function getFloor4Values(session: { token: string; organisation?: string }, period: Period, mapping: Floor4Mapping = readFloor4Mapping(session.organisation),
  /**
   * What a row of the energy table reads when it is mapped to a meter: what the meter used today (the main
   * dashboard), or over the asked range (the 3D page, whose energy meters follow its time picker).
   */
  rows: "today" | "period" = "today",
): Promise<Floor4Values> {
  const now = Date.now();
  const problem = periodProblem(period, now);
  if (problem) throw new PeriodError(problem);
  const widgets = floor4Widgets(readFloor4Layout(session.organisation)).filter((w) => mapping[w.id]);
  const values: Floor4Values = {};
  /** A data card of the picked range mapped to one sensor: read over the range as its cluster would be. */
  const rangeCard = (w: (typeof widgets)[number]) => mapping[w.id].mode === "sensor" && w.cluster?.range === "period";
  const pairs = widgets.flatMap((w) => {
    const source = mapping[w.id];
    return source.mode === "sensor" && !floor4Daily(w) && !rangeCard(w) ? [{ devID: source.devID, sensor: source.sensor }] : [];
  });
  /** A table row that reads the asked range in place of today; a design's energy meter always reads the asked range. */
  const ranged = (w: (typeof widgets)[number]) => !!w.periodEnergy || (rows === "period" && w.type === "Table row");
  const metersOf = (pick: (w: (typeof widgets)[number]) => boolean) =>
    widgets.flatMap((w) => {
      const source = mapping[w.id];
      return source.mode === "sensor" && floor4Daily(w) && pick(w) ? [{ devID: source.devID, sensor: source.sensor }] : [];
    });
  const meters = metersOf((w) => !ranged(w));
  const rangeMeters = metersOf(ranged);
  // A design's energy meters are compared with the earlier range, as the 5th floor's energy figures are.
  const comparedMeters = metersOf((w) => !!w.periodEnergy);
  const rangeOf = { period, today: presetPeriod("today", now) };
  const earlierOf = { period: comparisonPeriod(period).period, today: presetPeriod("yesterday", now) };
  const consumed = (times: Period, of = meters) =>
    periodConsumption(session.token, times, of).catch((e) => {
      if ((e as { isAuthError?: boolean })?.isAuthError) throw e;
      console.error("[floor4] daily consumption:", (e as Error)?.message);
      return null;
    });
  // Yesterday is asked for only when a card (not a table row, not a meter of the asked range) is compared with it.
  const compared = widgets.some((w) => mapping[w.id].mode === "sensor" && floor4Daily(w) && !ranged(w) && w.type !== "Table row");
  const [latest, used, usedBefore, usedInRange, usedEarlier] = await Promise.all([
    pairs.length ? getLastDataPoints(session.token, pairs) : Promise.resolve([]),
    // A read that fails leaves the rows with no value; the rest of the page is still shown.
    meters.length ? consumed(rangeOf.today) : Promise.resolve(null),
    compared ? consumed(earlierOf.today) : Promise.resolve(null),
    rangeMeters.length ? consumed(rangeOf.period, rangeMeters) : Promise.resolve(null),
    comparedMeters.length ? consumed(earlierOf.period, comparedMeters) : Promise.resolve(null),
    ...widgets.map(async (w) => {
      const source = mapping[w.id];
      if (source.mode === "sensor" && rangeCard(w) && w.cluster) {
        // The earlier figure is an extra: when it cannot be read, the card still shows its own.
        const quiet = <T,>(read: Promise<T>) => read.catch((e) => { if ((e as { isAuthError?: boolean })?.isAuthError) throw e; return null; });
        const one = { devID: source.devID, sensor: source.sensor };
        const key = `${one.devID}/${one.sensor}`;
        try {
          const [value, previous] =
            w.cluster.read === "consumption"
              ? await Promise.all([periodConsumption(session.token, rangeOf.period, [one]).then((m) => m.get(key) ?? null), quiet(periodConsumption(session.token, earlierOf.period, [one]).then((m) => m.get(key) ?? null))])
              : await Promise.all([sensorAverage(session.token, rangeOf.period, one.devID, one.sensor), quiet(sensorAverage(session.token, earlierOf.period, one.devID, one.sensor))]);
          values[w.id] = { value, unit: w.cluster.read === "consumption" ? "kWh" : "", time: null, previous };
        } catch (e) {
          if ((e as { isAuthError?: boolean })?.isAuthError) throw e;
          console.error(`[floor4] range of ${w.id}:`, (e as Error)?.message);
          values[w.id] = { value: null, unit: "", time: null };
        }
        return;
      }
      if (source.mode !== "cluster" || !w.cluster) return;
      try {
        // A single recent day can truly be 0 (for example, a generator that did not run).
        const zero = w.cluster.range === "today" ? "value" : "noData";
        const earlier = earlierOf[w.cluster.range];
        const [value, previous] = await Promise.all([
          clusterValue(session.token, rangeOf[w.cluster.range], source.clusterID, w.cluster.read, zero),
          // The earlier figure is an extra: when it cannot be read, the card still shows its own.
          earlier ? clusterValue(session.token, earlier, source.clusterID, w.cluster.read, zero).catch((e) => { if ((e as { isAuthError?: boolean })?.isAuthError) throw e; return null; }) : undefined,
        ]);
        values[w.id] = { value, unit: "", time: null, ...(previous === undefined ? {} : { previous }) };
      } catch (e) {
        if ((e as { isAuthError?: boolean })?.isAuthError) throw e;
        console.error(`[floor4] cluster of ${w.id}:`, (e as Error)?.message);
        values[w.id] = { value: null, unit: "", time: null };
      }
    }),
  ]);
  const byPair = new Map(latest.map((p) => [`${p.devID}/${p.sensor}`, p]));
  for (const w of widgets) {
    const source = mapping[w.id];
    if (source.mode !== "sensor" || rangeCard(w)) continue;
    if (floor4Daily(w)) {
      const key = `${source.devID}/${source.sensor}`;
      if (ranged(w)) {
        values[w.id] = { value: usedInRange?.get(key) ?? null, unit: "kWh", time: null, ...(w.periodEnergy ? { previous: usedEarlier?.get(key) ?? null } : {}) };
        continue;
      }
      // A card is compared with the whole of yesterday, as when it reads a cluster.
      values[w.id] = { value: used?.get(key) ?? null, unit: "kWh", time: null, ...(w.type === "Table row" ? {} : { previous: usedBefore?.get(key) ?? null }) };
      continue;
    }
    const point = byPair.get(`${source.devID}/${source.sensor}`);
    const value = typeof point?.value === "number" && Number.isFinite(point.value) ? point.value : null;
    values[w.id] = { value, unit: point?.unit ?? "", time: point?.time && point.time !== "N/A" ? point.time : null };
  }
  return values;
}
