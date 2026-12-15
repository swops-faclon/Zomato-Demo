import "server-only";
import { getLastDataPoints } from "@/services/iosense";
import { clusterInputs } from "./clusterMembers";
import { clusterProblem, CLUSTER_OPERATORS, isEnergyUnit, PARAMETER_OPERATORS, type ElementInput, type Operation, type ParameterOperator } from "./elementConfig";
import { buckets, extreme, groups, meterConsumption, meterKinds, operate, READING_OPERATOR, SERIES_MAX, takesPlace, unitOf, weighted, type Operated } from "./operations";
import { siteParts, type Period } from "./period";
import { medianOf, modeOf, sumOf, tallies } from "./readings";

/**
 * The figure of a cluster, in two steps: the Operator Parameter makes one figure of the readings of each device over the
 * time period, then the Cluster Operator combines the figures. Nothing is made up: a device with no figure is left out,
 * and what cannot be worked out (clusterProblem) has no figure and says why.
 */
export interface ClusterSource {
  clusterID: string;
  name?: string;
  parameter: ParameterOperator;
  /** The element shows energy used: meters of it with no unit in IOsense are energy meters. */
  energy?: boolean;
}

/** The figure of each device by the Operator Parameter (null: none), with what has to be said about them. */
async function deviceFigures(token: string, inputs: ElementInput[], parameter: ParameterOperator, span: Period, now: number): Promise<{ values: (number | null)[]; notes: string[] }> {
  /** Every device's figure per year or month of the period, made into one. */
  const each = async (frame: "year" | "month", operator: string, figure: (list: Awaited<ReturnType<typeof buckets>>, i: number) => number | null) =>
    (
      await Promise.all(
        groups(inputs, SERIES_MAX).map(async (group) => {
          const list = await buckets(token, span, frame, group, operator);
          return group.map((_, i) => figure(list, i));
        }),
      )
    ).flat();
  const read = () => Promise.all(inputs.map(async (x) => (await tallies(token, x, [span], now))[0]));
  switch (parameter) {
    case "mean":
      return { values: await each("month", "mean", weighted), notes: [] };
    case "min":
    case "max":
    case "first":
    case "last":
      return {
        values: await each("month", READING_OPERATOR[parameter], (months, i) => months.reduce<number | null>((found, { values }) => (values[i] !== null && (found === null || takesPlace(parameter, values[i], found)) ? values[i] : found), null)),
        notes: [],
      };
    case "median":
      // IOsense gives the median of a stretch of one calendar year; medians of two years do not make one.
      if (siteParts(span.startTime).year === siteParts(span.endTime).year) return { values: await each("year", "median", (years, i) => years[0]?.values[i] ?? null), notes: [] };
      return { values: (await read()).map(medianOf), notes: [] };
    case "sum":
      return { values: (await read()).map(sumOf), notes: [] };
    case "mode": {
      const readings = await read();
      const modes = readings.map(modeOf);
      const none = modes.filter((m, i) => m.value === null && readings[i].size > 0).length;
      const shared = modes.filter((m) => m.shared > 1).length;
      return {
        values: modes.map((m) => m.value),
        notes: [...(none ? [`${none} input${none === 1 ? " has" : "s have"} no mode: no reading repeats.`] : []), ...(shared ? [`${shared} input${shared === 1 ? " has" : "s have"} more than one mode: the lowest is used.`] : [])],
      };
    }
    case "consumption": {
      const used = await meterConsumption(token, inputs, span, now);
      const resets = used.reduce((a, u) => a + u.resets, 0);
      return { values: used.map((u) => u.value), notes: resets ? [`${resets} day${resets === 1 ? "" : "s"} with a meter reset left out.`] : [] };
    }
  }
}

/** The figures of the devices made into one by the Cluster Operator. */
export function combine(figures: number[], operation: Exclude<Operation, "instant" | "consumption">): number {
  if (operation === "min") return figures.reduce((a, b) => Math.min(a, b));
  if (operation === "max") return figures.reduce((a, b) => Math.max(a, b));
  const sum = figures.reduce((a, b) => a + b, 0);
  return operation === "average" ? sum / figures.length : sum;
}

/** Whether readings of these devices count up, so that adding them up says nothing. Asked only for a Sum of energy. */
export const countsUp = async (token: string, inputs: ElementInput[], parameter: ParameterOperator, energy: boolean, now: number) => parameter === "sum" && energy && (await meterKinds(token, inputs, now)).includes("cumulative");

/** One figure for a cluster over the period: each device by the Operator Parameter, then all of them by the Cluster Operator. */
export async function operateClusterFigures(token: string, source: ClusterSource, operation: Exclude<Operation, "consumption">, period: Period, now = Date.now()): Promise<Operated> {
  const members = await clusterInputs(token, source);
  if ("problem" in members) return { value: null, unit: "", time: null, note: members.problem };
  const { inputs } = members;
  const { parameter } = source;
  // The latest reading of each device: there is nothing for the Operator Parameter to work out.
  if (operation === "instant") return operate(token, { inputs }, operation, period, now);

  const span: Period = { startTime: period.startTime, endTime: Math.min(period.endTime, now) };
  const latest = await getLastDataPoints(token, inputs);
  const { unit: read, mixed } = unitOf(inputs.map((x) => ({ unit: latest.find((p) => p.devID === x.devID && p.sensor === x.sensor)?.unit })));
  const energy = isEnergyUnit(read) || (!read && !!source.energy);
  const problem = clusterProblem(parameter, operation, { units: mixed.length ? mixed : [read], counts: await countsUp(token, inputs, parameter, energy, now) });
  if (problem) return { value: null, unit: mixed.length ? "" : read, time: null, note: problem.text };

  const unit = read || (parameter === "consumption" ? "kWh" : "");
  const { values, notes } = await deviceFigures(token, inputs, parameter, span, now);
  const known = values.flatMap((value, i) => (value === null ? [] : [{ value, input: inputs[i] }]));
  if (!known.length) return { value: null, unit, time: null, note: notes.join(" ") || "No reading in the time period." };
  const value = combine(known.map((k) => k.value), operation);

  // A figure that is one reading of one device has the time of that reading.
  let time: string | null = null;
  const one = operation === "min" || operation === "max" || known.length === 1 ? known.find((k) => k.value === value) : undefined;
  if (one && (parameter === "min" || parameter === "max" || parameter === "first" || parameter === "last")) time = (await extreme(token, [one.input], span, parameter))?.time ?? null;

  const missing = inputs.length - known.length;
  const made = inputs.length > 1 ? `${CLUSTER_OPERATORS.find((o) => o.id === operation)?.label} of ${known.length} input${known.length === 1 ? "" : "s"}, each by ${PARAMETER_OPERATORS.find((o) => o.id === parameter)?.label}${missing ? ` (${missing} with no figure left out)` : ""}.` : "";
  const note = [made, ...notes].filter(Boolean).join(" ");
  return { value, unit, time, ...(note ? { note } : {}) };
}
