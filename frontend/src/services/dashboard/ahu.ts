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
