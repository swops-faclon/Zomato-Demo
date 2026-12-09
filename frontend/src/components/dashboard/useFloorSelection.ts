"use client";

import { useCallback, useEffect, useState } from "react";
import { DEFAULT_TIME_PICKER, defaultSelection, type TimePickerSettings } from "@/services/dashboard/floorSettings";
import { PERIOD_PRESETS, presetPeriod, type PeriodPreset } from "@/services/dashboard/period";
import type { TimeSelection } from "./TimePicker";

const keyOf = (floor: number) => `bms-time-floor-${floor}`;
/** The floor whose dashboard (main page or 3D page) was opened last in this browser tab. */
const LAST = "bms-time-last-floor";

/** The range kept for a floor in this browser tab, or null when there is none that can be used. */
function readKept(floor: number): TimeSelection | null {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(keyOf(floor)) ?? "null") as { preset?: PeriodPreset; startTime?: number; endTime?: number } | null;
    if (!kept || !PERIOD_PRESETS.some((p) => p.id === kept.preset)) return null;
    if (kept.preset !== "custom") return { preset: kept.preset!, period: presetPeriod(kept.preset as Exclude<PeriodPreset, "custom">, Date.now()) };
    const { startTime, endTime } = kept;
    return typeof startTime === "number" && typeof endTime === "number" && startTime < endTime ? { preset: "custom", period: { startTime, endTime } } : null;
  } catch {
    return null;
  }
}

/**
 * Called when a floor's dashboard opens (on the main page or on the 3D page): the range picked on
 * that floor before, or null when the floor opens with its default. With "remember" off in the
 * floor's time picker settings, a visit to another floor forgets the range picked here. A range
 * whose duration is no longer offered is not used.
 */
export function openSelection(floor: number, settings: TimePickerSettings): TimeSelection | null {
  try {
    const last = window.sessionStorage.getItem(LAST);
    window.sessionStorage.setItem(LAST, String(floor));
    if (!settings.remember && last !== null && last !== String(floor)) {
      window.sessionStorage.removeItem(keyOf(floor));
      return null;
    }
  } catch {
    return null;
  }
  const kept = readKept(floor);
  return kept && settings.enabled.includes(kept.preset) ? kept : null;
}

/** Keeps the range picked on a floor for this browser tab; the main page and the 3D page read the same one. */
export function keepSelection(floor: number, next: TimeSelection): void {
  try {
    window.sessionStorage.setItem(keyOf(floor), JSON.stringify({ preset: next.preset, ...next.period }));
  } catch {
    // No storage: the range still works until the page is left.
  }
}

/** Forgets the range picked on a floor, so the floor opens with its default. */
export function forgetSelection(floor: number): void {
  try {
    window.sessionStorage.removeItem(keyOf(floor));
  } catch {
    // Nothing was kept.
  }
}

/**
 * The global time picker of one floor's page of the main dashboard. Every floor has a range of
 * its own, kept under the floor's own name for this browser tab: a change on one floor's page
 * never changes another floor's. The floor opens with `initial` (the default of its saved time
 * picker settings) unless a range picked before is kept. The third value puts the floor back on
 * the default of new settings (after they are saved).
 */
export function useFloorSelection(floor: number, initial: TimeSelection, settings: TimePickerSettings = DEFAULT_TIME_PICKER): [TimeSelection, (next: TimeSelection) => void, (settings: TimePickerSettings) => void] {
  const [selection, setSelection] = useState(initial);
  useEffect(() => {
    const kept = openSelection(floor, settings);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the kept range is known only in the browser, after the first paint
    if (kept) setSelection(kept);
  }, [floor, settings]);
  const change = useCallback(
    (next: TimeSelection) => {
      setSelection(next);
      keepSelection(floor, next);
    },
    [floor],
  );
  const reset = useCallback(
    (next: TimePickerSettings) => {
      forgetSelection(floor);
      setSelection(defaultSelection(next, Date.now()));
    },
    [floor],
  );
  return [selection, change, reset];
}
