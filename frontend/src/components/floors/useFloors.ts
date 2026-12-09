"use client";

import { useCallback, useEffect, useState } from "react";
import { onFloorChange } from "@/components/floorSync";
import type { FloorRecord } from "@/services/dashboard/floors";

/** The number the list of floors itself is announced under (floorSync): no floor has it. */
export const FLOOR_LIST = 0;

// The list last read in this browser tab, so a page opened next shows its tabs at once.
let kept: FloorRecord[] | null = null;

/**
 * The floors the signed-in user's organisation added. Read once when a page opens, and again when
 * a floor is added, renamed or removed (in this tab or another). Signed out, there are none.
 */
export function useFloors(enabled = true): { floors: FloorRecord[]; signedIn: boolean; set: (floors: FloorRecord[]) => void } {
  const [floors, setFloors] = useState<FloorRecord[]>(kept ?? []);
  const [signedIn, setSignedIn] = useState(kept !== null);
  const set = useCallback((next: FloorRecord[]) => {
    kept = next;
    setFloors(next);
  }, []);
  useEffect(() => {
    // A signed-out page asks the server for nothing.
    if (!enabled) return;
    const controller = new AbortController();
    const load = () =>
      fetch("/api/floors", { cache: "no-store", signal: controller.signal })
        .then(async (res) => {
          const json = await res.json().catch(() => null);
          if (!res.ok || !json?.success) {
            // Signed out, or Security Mode keeps the data shut: no added floor is listed.
            kept = null;
            setFloors([]);
            setSignedIn(false);
            return;
          }
          kept = json.data.floors as FloorRecord[];
          setFloors(kept);
          setSignedIn(true);
        })
        .catch(() => undefined);
    void load();
    const stop = onFloorChange(FLOOR_LIST, () => void load());
    return () => {
      controller.abort();
      stop();
    };
  }, [enabled]);
  return { floors: enabled ? floors : [], signedIn: enabled && signedIn, set };
}
