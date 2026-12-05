/** Rules of the AHU pop-up card. Pure: no requests, usable in tests. */

export type ControlMode = "AUTO" | "MANUAL";

/** 1 is AUTO, 0 is MANUAL. Anything else (missing, not a number, another value) is neither. */
export function controlMode(value: number | null | undefined): ControlMode | null {
  return value === 1 ? "AUTO" : value === 0 ? "MANUAL" : null;
}

/** Return air temperature minus supply air temperature; null unless both are real readings. */
export function deltaT(returnAir: number | null | undefined, supplyAir: number | null | undefined): number | null {
  if (typeof returnAir !== "number" || typeof supplyAir !== "number") return null;
  if (!Number.isFinite(returnAir) || !Number.isFinite(supplyAir)) return null;
  return returnAir - supplyAir;
}

export type FilterState = "CLEAN" | "DIRTY";
/** 0 is CLEAN, 1 is DIRTY. Anything else is neither. */
export function filterState(value: number | null | undefined): FilterState | null {
  return value === 0 ? "CLEAN" : value === 1 ? "DIRTY" : null;
}

export type DamperState = "CLOSE" | "OPEN";
/** 0 is CLOSE, 1 is OPEN. Anything else is neither. */
export function damperState(value: number | null | undefined): DamperState | null {
  return value === 0 ? "CLOSE" : value === 1 ? "OPEN" : null;
}

/** The sensors of the parameter list of an AHU pop-up, by what they measure. */
export interface AhuParameterSensors {
  co2: string;
  chilledWater: string;
  freshAirDamper: string;
  returnSetpoint: string;
  co2Setpoint: string;
  filter1: string;
  filter2: string;
  damper1: string;
  damper2: string;
}
export type AhuParameter = keyof AhuParameterSensors;

/** Answer of GET /api/ahu-trend: the supply and return air temperature of one unit over a period. */
export interface AhuTrend {
  unit: string;
  devID: string;
  /** temperature, co2 or valve for an AHU; temperature or flow for the CSU. */
  metric: string;
  /**
   * The sensor of each line, by the key of its values. temperature: supply and
   * return (the CSU: BTU temperature 1 and 2); co2: co2; valve: chilledWater
   * and freshAirDamper; flow: flow.
   */
  sensors: Record<string, string>;
  period: { startTime: number; endTime: number };
  periodicity: "hour" | "day" | "month";
  /** One point per hour, day or month: the mean of each line in it (null without readings). */
  points: { time: number; values: Record<string, number | null> }[];
  generatedAt: string;
}
