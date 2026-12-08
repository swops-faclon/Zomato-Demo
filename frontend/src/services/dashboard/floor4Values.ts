import "server-only";
import { getLastDataPoints } from "@/services/iosense";
import { clusterValue, PeriodError } from "./data";
import { floor4Widgets, type Floor4Mapping, type Floor4Values } from "./floor4";
import { readFloor4Layout } from "./floor4Layout";
import { readFloor4Mapping } from "./floor4Mapping";
import { periodProblem, presetPeriod, type Period } from "./period";

/**
 * The live values of the 4th floor's mapped elements, for the signed-in user's organisation.
 * A device and sensor: the sensor's latest reading, with its own unit. A cluster (data cards):
 * the cluster's energy or average over the card's own time (the picked range, today, or the month).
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
    return source.mode === "sensor" ? [{ devID: source.devID, sensor: source.sensor }] : [];
  });
  const rangeOf = { period, today: presetPeriod("today", now), month: presetPeriod("currentMonth", now) };
  const [latest] = await Promise.all([
    pairs.length ? getLastDataPoints(session.token, pairs) : Promise.resolve([]),
    ...widgets.map(async (w) => {
      const source = mapping[w.id];
      if (source.mode !== "cluster" || !w.cluster) return;
      try {
        // A single recent day can truly be 0 (for example, a generator that did not run).
        const value = await clusterValue(session.token, rangeOf[w.cluster.range], source.clusterID, w.cluster.read, w.cluster.range === "today" ? "value" : "noData");
        values[w.id] = { value, unit: "", time: null };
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
    const point = byPair.get(`${source.devID}/${source.sensor}`);
    const value = typeof point?.value === "number" && Number.isFinite(point.value) ? point.value : null;
    values[w.id] = { value, unit: point?.unit ?? "", time: point?.time && point.time !== "N/A" ? point.time : null };
  }
  return values;
}
