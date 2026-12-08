import "server-only";
import { getLastDataPoints } from "@/services/iosense";
import { clusterValue, periodConsumption, PeriodError } from "./data";
import { floor4Widgets, type Floor4Mapping, type Floor4Values } from "./floor4";
import { readFloor4Layout } from "./floor4Layout";
import { readFloor4Mapping } from "./floor4Mapping";
import { comparisonPeriod, periodProblem, presetPeriod, type Period } from "./period";

/**
 * The live values of the 4th floor's mapped elements, for the signed-in user's organisation.
 * A device and sensor: the sensor's latest reading, with its own unit; a row of the energy table
 * (EB, DG): the energy the meter used today (00:00 to now), as the 5th floor's table. A cluster (data cards):
 * the cluster's energy or average over the card's own time (the picked range, or today).
 * A cluster card also carries the figure of the earlier period it is compared with, as the 5th
 * floor's cards do: the equivalent earlier range for the picked range, the whole of yesterday for today.
 * An element that is not mapped has no entry; a read that fails leaves its element with no value.
 */
export async function getFloor4Values(session: { token: string; organisation?: string }, period: Period, mapping: Floor4Mapping = readFloor4Mapping(session.organisation)): Promise<Floor4Values> {
  const now = Date.now();
  const problem = periodProblem(period, now);
  if (problem) throw new PeriodError(problem);
  const widgets = floor4Widgets(readFloor4Layout(session.organisation)).filter((w) => mapping[w.id]);
  const values: Floor4Values = {};
  const pairs = widgets.flatMap((w) => {
    const source = mapping[w.id];
    return source.mode === "sensor" && w.type !== "Table row" ? [{ devID: source.devID, sensor: source.sensor }] : [];
  });
  const meters = widgets.flatMap((w) => {
    const source = mapping[w.id];
    return source.mode === "sensor" && w.type === "Table row" ? [{ devID: source.devID, sensor: source.sensor }] : [];
  });
  const rangeOf = { period, today: presetPeriod("today", now) };
  const earlierOf = { period: comparisonPeriod(period).period, today: presetPeriod("yesterday", now) };
  const [latest, used] = await Promise.all([
    pairs.length ? getLastDataPoints(session.token, pairs) : Promise.resolve([]),
    // A read that fails leaves the rows with no value; the rest of the page is still shown.
    meters.length
      ? periodConsumption(session.token, rangeOf.today, meters).catch((e) => {
          if ((e as { isAuthError?: boolean })?.isAuthError) throw e;
          console.error("[floor4] energy table:", (e as Error)?.message);
          return null;
        })
      : Promise.resolve(null),
    ...widgets.map(async (w) => {
      const source = mapping[w.id];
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
    if (source.mode !== "sensor") continue;
    if (w.type === "Table row") {
      values[w.id] = { value: used?.get(`${source.devID}/${source.sensor}`) ?? null, unit: "kWh", time: null };
      continue;
    }
    const point = byPair.get(`${source.devID}/${source.sensor}`);
    const value = typeof point?.value === "number" && Number.isFinite(point.value) ? point.value : null;
    values[w.id] = { value, unit: point?.unit ?? "", time: point?.time && point.time !== "N/A" ? point.time : null };
  }
  return values;
}
