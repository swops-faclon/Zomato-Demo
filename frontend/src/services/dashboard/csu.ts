/** Rules of the CSU pop-up card. Pure: no requests, usable in tests. Nothing here writes to a device. */

export type TripState = "TRIP" | "NORMAL";
/** 1 is a trip, 0 is no trip. Anything else (missing, not a number, another value) is not known. */
export function tripState(value: number | null | undefined): TripState | null {
  return value === 1 ? "TRIP" : value === 0 ? "NORMAL" : null;
}

export type CsuMode = "AUTO" | "MANUAL" | "INVALID";
/**
 * The control mode from its two sensors: AUTO when the auto sensor reads 1,
 * MANUAL when the manual sensor reads 1, INVALID when both read 1 at once,
 * and null (not known) when neither is confirmed.
 */
export function csuMode(auto: number | null | undefined, manual: number | null | undefined): CsuMode | null {
  if (auto === 1 && manual === 1) return "INVALID";
  if (auto === 1) return "AUTO";
  if (manual === 1) return "MANUAL";
  return null;
}

/** The words shown for a control mode. */
export const CSU_MODE_TEXT: Record<CsuMode, string> = { AUTO: "AUTO", MANUAL: "MANUAL", INVALID: "Invalid Mode" };

/** One live reading with the sensor it came from. */
export interface CsuReading {
  sensor: string;
  value: number | null;
  /** The engineering unit configured in IOsense for the sensor; empty when there is none. */
  unit: string;
}

/** The readings of the CSU pop-up, beyond its run status. */
export interface CsuMonitor {
  /** The panel device: trip and control mode. */
  devID: string;
  trip: CsuReading & { state: TripState | null };
  auto: CsuReading;
  manual: CsuReading;
  mode: CsuMode | null;
  /** The BTU meter: flow and the two temperatures. */
  btu: {
    devID: string;
    flow: CsuReading;
    temp1: CsuReading;
    temp2: CsuReading;
    /** BTU Temperature 2 minus BTU Temperature 1; null unless both are read. */
    deltaT: number | null;
    /** ISO time of the meter's reading; null when there is none. */
    time: string | null;
  };
}
