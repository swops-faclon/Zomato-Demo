import { DG_ENERGY_SENSOR, ENERGY_METERS, ENERGY_SENSOR } from "./config";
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
export async function getEnergyMeters(token: string, asked: Period): Promise<EnergyMeterPeriod> {
  const now = Date.now();
  const problem = periodProblem(asked, now);
  if (problem) throw new PeriodError(problem);
  const period: Period = { startTime: asked.startTime, endTime: Math.min(asked.endTime, now) };
  const sensors = ENERGY_METERS.flatMap((m) => [
    { devID: m.devID, sensor: ENERGY_SENSOR },
    { devID: m.devID, sensor: DG_ENERGY_SENSOR },
  ]);
  const table = await periodConsumption(token, period, sensors);
  const rows = ENERGY_METERS.map((m) => ({
    label: m.label,
    devID: m.devID,
    ebKwh: table.get(`${m.devID}/${ENERGY_SENSOR}`) ?? null,
    // As in the source table: a meter with no generator reading in the period shows 0.
    dgKwh: table.get(`${m.devID}/${DG_ENERGY_SENSOR}`) ?? 0,
  }));
  return { period, rows, generatedAt: new Date(now).toISOString() };
}
