/** A UPS's own page: the shape of its data. Pure: no requests, usable in the browser and in tests. */
import type { RunState } from "./runStatus";

export interface UpsReading {
  sensor: string;
  /** The reading as IOsense gave it; null when there is none. */
  value: number | null;
}

export interface UpsPhaseRow {
  key: string;
  /** Input, Output or Bypass. */
  group: string;
  label: string;
  unit: string;
  decimals: number;
  /** Phases R, Y, B. */
  values: [UpsReading, UpsReading, UpsReading];
}

export interface UpsDetail {
  id: string;
  label: string;
  devID: string;
  /** Network Strength reading and what it means (1 or more is ON); status is null when signed out. */
  network: UpsReading;
  status: RunState | null;
  phases: UpsPhaseRow[];
  /** Mean of the three output load readings (%), and the sum of the three output powers (kW). */
  loadPercent: number | null;
  outputKw: number | null;
  frequency: { input: UpsReading; output: UpsReading; bypass: UpsReading };
  battery: { positive: UpsReading; negative: UpsReading };
  mode: UpsReading;
  /** Only on a unit whose device carries these sensors (UPS-1). */
  extended?: {
    battery: (UpsReading & { key: string; label: string; unit: string })[];
    flags: (UpsReading & { key: string; label: string; fault: boolean })[];
  };
  /** ISO time of the newest reading; null when there is none. */
  time: string | null;
  generatedAt: string;
}

/** A 0 / 1 flag: 1 is "Yes", 0 is "No", anything else is not known. */
export function flagState(value: number | null | undefined): "Yes" | "No" | null {
  return value === 1 ? "Yes" : value === 0 ? "No" : null;
}
