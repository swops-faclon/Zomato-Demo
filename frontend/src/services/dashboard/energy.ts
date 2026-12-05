/** Shapes and names of an energy source's pop-up. Pure: usable in the browser and in tests. */
import type { Period } from "./period";
import type { Periodicity, TrendPoint } from "./zone";

/** The two feeds of an incomer: the grid (EB) and the generator (DG). */
export type EnergySource = "eb" | "dg";
export const ENERGY_SOURCES: { id: EnergySource; label: string; series: string }[] = [
  { id: "eb", label: "EB", series: "EB Consumption" },
  { id: "dg", label: "DG", series: "DG Consumption" },
];
export const isEnergySource = (id: string): id is EnergySource => id === "eb" || id === "dg";

export interface EnergyTrend {
  devID: string;
  source: EnergySource;
  /** The sensor the values were read from. */
  sensor: string;
  period: Period;
  periodicity: Periodicity;
  /** Energy used in each hour, day or month, under the key "value" (kWh). */
  points: TrendPoint[];
  generatedAt: string;
}
