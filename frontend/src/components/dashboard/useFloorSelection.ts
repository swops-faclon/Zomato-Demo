"use client";

import { useCallback, useEffect, useState } from "react";
import { PERIOD_PRESETS, presetPeriod, type PeriodPreset } from "@/services/dashboard/period";
import type { TimeSelection } from "./TimePicker";

const keyOf = (floor: number) => `bms-time-floor-${floor}`;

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
 * The global time picker of one floor's page of the main dashboard. Every floor has a range of
 * its own, kept under the floor's own name for this browser tab: a change on one floor's page
 * never changes another floor's, and each floor's range is still there after a visit to another tab.
 */
export function useFloorSelection(floor: number, initial: TimeSelection): [TimeSelection, (next: TimeSelection) => void] {
  const [selection, setSelection] = useState(initial);
  useEffect(() => {
    const kept = readKept(floor);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the kept range is known only in the browser, after the first paint
    if (kept) setSelection(kept);
  }, [floor]);
  const change = useCallback(
    (next: TimeSelection) => {
      setSelection(next);
      try {
        window.sessionStorage.setItem(keyOf(floor), JSON.stringify({ preset: next.preset, ...next.period }));
      } catch {
        // No storage: the range still works until the page is left.
      }
    },
    [floor],
  );
  return [selection, change];
}
