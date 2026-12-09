"use client";

import { createContext, useContext } from "react";
import { floorApi, type FloorRecord } from "@/services/dashboard/floors";

/**
 * The floor a page of the main dashboard is drawn for. The 4th floor's components are the common
 * ones of every added floor: they read where the floor's data is, and the floor's name, from here.
 * Left out (no provider), it is the 4th floor, exactly as it always was.
 */
export interface FloorInfo {
  /** The added floor's record; null on the 4th floor. */
  record: FloorRecord | null;
  number: number;
  name: string;
  /** Start of the address of the floor's data. */
  api: string;
}

export const FOURTH_FLOOR: FloorInfo = { record: null, number: 4, name: "4th Floor", api: floorApi(null) };
export const floorInfo = (record: FloorRecord | null | undefined): FloorInfo => (record ? { record, number: record.number, name: record.name, api: floorApi(record) } : FOURTH_FLOOR);

const FloorContext = createContext<FloorInfo>(FOURTH_FLOOR);
export const FloorProvider = FloorContext.Provider;
export const useFloor = () => useContext(FloorContext);
