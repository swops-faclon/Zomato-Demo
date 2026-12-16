"use client";

import { useMay } from "@/components/locations/LocationContext";
import { useFloor } from "./FloorContext";

/**
 * What the person may do on the floor the components are drawn for (FloorContext). `key` names the floor for a
 * window that serves the 5th floor as well. The editors use it to leave out what takes something away, for a person
 * who may edit and not delete; the server refuses such a save in any case (services/dashboard/keptElements.ts).
 */
export function useMayHere(key?: string) {
  const { record } = useFloor();
  return useMay(key ?? record?.id ?? "4");
}
