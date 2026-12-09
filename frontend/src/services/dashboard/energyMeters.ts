import { BUILT_IN, type Floor5Config } from "./floor5Config";
import { PeriodError, periodConsumption } from "./data";
import { periodProblem, type Period } from "./period";

/** One incomer's grid (EB) and generator (DG) energy over a period. */
export interface EnergyMeterRow {
  devID: string;
  label: string;
  ebKwh: number | null;
  dgKwh: number | null;
}

export interface EnergyMeterPeriod {
  period: Period;
  rows: EnergyMeterRow[];
  generatedAt: string;
}

/**
 * The energy of every incomer over the asked period: the same meters, sensors and calculation as
 * the source table of the dashboard (data.ts), which is always for today. A period that ends in
 * the future is read up to now.
 */
export async function getEnergyMeters(token: string, asked: Period, { ENERGY_METERS }: Floor5Config = BUILT_IN): Promise<EnergyMeterPeriod> {
  const now = Date.now();
  const problem = periodProblem(asked, now);
  if (problem) throw new PeriodError(problem);
  const period: Period = { startTime: asked.startTime, endTime: Math.min(asked.endTime, now) };
  const sensors = ENERGY_METERS.flatMap((m) => [
    { devID: m.devID, sensor: m.eb },
    { devID: m.devID, sensor: m.dg },
  ]).filter((pair) => pair.devID && pair.sensor);
  const table = await periodConsumption(token, period, sensors);
  const rows = ENERGY_METERS.map((m) => ({
    label: m.label,
    devID: m.devID,
    ebKwh: table.get(`${m.devID}/${m.eb}`) ?? null,
    // As in the source table: a meter with no generator reading in the period shows 0.
    dgKwh: table.get(`${m.devID}/${m.dg}`) ?? 0,
  }));
  return { period, rows, generatedAt: new Date(now).toISOString() };
}
