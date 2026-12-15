"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { onFloorChange } from "@/components/floorSync";
import type { FloorModelView } from "@/services/dashboard/floorModel";

const REFRESH_MS = 60_000;
/** While the picture is being read, the model is asked for this often. */
const READING_MS = 2_000;

/**
 * The 3D model of the open floor (floorModel.ts), read from the floor's own address: when the floor is opened, every
 * minute, at once when a change of the floor is announced, and every two seconds while its picture is being read.
 */
export function useFloorModel(api: string, active: boolean, floor: number): { view: FloorModelView | null; keep: (next: FloorModelView) => void; reload: () => void } {
  const [held, setHeld] = useState<{ api: string; view: FloorModelView } | null>(null);
  const last = useRef<{ api: string; tag: string } | null>(null);
  const again = useRef<(() => void) | null>(null);
  const keep = useCallback(
    (next: FloorModelView) => {
      last.current = { api, tag: next.tag };
      setHeld({ api, view: next });
    },
    [api],
  );
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let busy = false;
    let more = false;
    const load = async () => {
      if (busy) {
        more = true;
        return;
      }
      busy = true;
      if (timer) clearTimeout(timer);
      let wait = REFRESH_MS;
      try {
        const tag = last.current?.api === api ? last.current.tag : "";
        const res = await fetch(`${api}/model${tag ? `?tag=${tag}` : ""}`, { cache: "no-store", signal: controller.signal });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) throw new Error(json?.error || "The 3D model could not be read");
        if (!json.data.unchanged) {
          const view = json.data as FloorModelView;
          keep(view);
          reading = view.state === "reading";
        }
        if (reading) wait = READING_MS;
      } catch (e) {
        if (!controller.signal.aborted) console.warn("[3d] floor model:", (e as Error)?.message);
      } finally {
        busy = false;
        if (!controller.signal.aborted) {
          timer = setTimeout(() => void load(), more ? 0 : wait);
          more = false;
        }
      }
    };
    let reading = false;
    // A floor opened again is read in full: what was kept of it may be of another time.
    last.current = null;
    again.current = () => void load();
    void load();
    const stop = onFloorChange(floor, () => void load());
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
      stop();
      again.current = null;
    };
  }, [api, active, floor, keep]);
  return { view: held && held.api === api ? held.view : null, keep, reload: useCallback(() => again.current?.(), []) };
}
