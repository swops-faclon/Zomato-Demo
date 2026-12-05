/** Rules of a VRV unit's pop-up. Pure: no requests, usable in the browser and in tests. */

export type PowerStatus = "on" | "off" | "unknown";
export type FaultStatus = "normal" | "malfunction" | "unknown";

/** On/off reading: 1 is ON, 0 is OFF. Anything else, or no reading, is not taken for either. */
export function powerStatus(value: number | null | undefined): PowerStatus {
  if (value === 1) return "on";
  if (value === 0) return "off";
  return "unknown";
}

/**
 * Error reading of a unit. IOsense holds no value mapping for these sensors,
 * so the rule is the dashboard owner's (2026-12-04), one per unit:
 *  - "nonZero": 0 is Normal, any other number is Malfunction.
 *  - "zeroOne": 0 is Normal, 1 is Malfunction, any other number is Unknown.
 * No reading is Unknown under both.
 */
export function faultStatus(value: number | null | undefined, rule: "nonZero" | "zeroOne" = "nonZero"): FaultStatus {
  if (value === null || value === undefined || !Number.isFinite(value)) return "unknown";
  if (value === 0) return "normal";
  if (rule === "zeroOne") return value === 1 ? "malfunction" : "unknown";
  return "malfunction";
}

/** The part of a unit's label used in test ids and file names. */
export const unitSlug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
