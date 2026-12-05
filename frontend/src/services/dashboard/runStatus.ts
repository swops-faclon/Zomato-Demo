/** Rule of the equipment run status. Pure: no requests, usable in tests. */

export type RunState = "on" | "off";

/** 1 is ON, 0 is OFF. Anything else (missing, not a number, another value) is neither. */
export function runState(value: number | null | undefined): RunState | null {
  return value === 1 ? "on" : value === 0 ? "off" : null;
}

export const runSlug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
