"use client";

import { useEffect, useState } from "react";
import { onFloorChange } from "@/components/floorSync";
import { DEFAULT_FLOOR_SETTINGS, type FloorSettings } from "@/services/dashboard/floorSettings";

/** The number a change of any floor's settings is announced under (floorSync): no floor has it. */
export const FLOOR_SETTINGS = -1;

// The settings last read in this browser tab.
let kept: Record<string, FloorSettings> = {};

/**
 * The saved settings of the organisation's floors (time picker, dashboard deleted), by "4", "5" or
 * an added floor's id. Read when the page opens and again when settings are saved or a dashboard is
 * deleted or created (in this tab or another). `read` is false until the first answer.
 */
export function useFloorSettings(enabled = true): { of: (floor: string) => FloorSettings; all: Record<string, FloorSettings>; read: boolean } {
  const [all, setAll] = useState(kept);
  const [read, setRead] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const load = () =>
      fetch("/api/floor-settings", { cache: "no-store", signal: controller.signal })
        .then(async (res) => {
          const json = await res.json().catch(() => null);
          if (!res.ok || !json?.success) return;
          kept = json.data.floors as Record<string, FloorSettings>;
          setAll(kept);
          setRead(true);
        })
        .catch(() => undefined);
    void load();
    const stop = onFloorChange(FLOOR_SETTINGS, () => void load());
    return () => {
      controller.abort();
      stop();
    };
  }, [enabled]);
  return { of: (floor) => all[floor] ?? DEFAULT_FLOOR_SETTINGS, all, read };
}
