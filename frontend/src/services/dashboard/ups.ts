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
  /** Alarm Status of the monitoring layout; only on a unit that has it (UPS-1). */
  alarms?: (UpsReading & { key: string; label: string })[];
  /** ISO time of the newest reading; null when there is none. */
  time: string | null;
  generatedAt: string;
}

export type AlarmState = "alarm" | "normal" | "unknown";

/** An alarm reading: 1 is an alarm, 0 is normal, anything else (missing, not a number, another value) is unknown. */
export function alarmState(value: number | null | undefined): AlarmState {
  return value === 1 ? "alarm" : value === 0 ? "normal" : "unknown";
}
