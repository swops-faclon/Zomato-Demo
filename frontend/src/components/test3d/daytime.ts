"use client";

import { useEffect, useState } from "react";

/** The time of day of the building overview, from the real clock in India (Asia/Kolkata). No 3D code here, so the page can use it without loading the scene. */
export type DayMode = "day" | "afternoon" | "evening" | "night";
export const DAY_MODES: DayMode[] = ["day", "afternoon", "evening", "night"];

/** Day 06:00–12:00, Afternoon 12:00–16:00, Evening 16:00–19:00, Night 19:00–06:00, India time. */
export function dayModeAt(date: Date): DayMode {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(date));
  if (hour >= 6 && hour < 12) return "day";
  if (hour >= 12 && hour < 16) return "afternoon";
  if (hour >= 16 && hour < 19) return "evening";
  return "night";
}

/**
 * The mode of this moment, checked again every 20 seconds, so the scene follows the clock without
 * a reload. For a look at another time of day, the address may carry ?daytime=day|afternoon|evening|night;
 * without it the clock decides.
 */
export function useDayMode(): DayMode {
  const [mode, setMode] = useState<DayMode>(() => dayModeAt(new Date()));
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("daytime") as DayMode | null;
    const preview = asked && DAY_MODES.includes(asked) ? asked : null;
    const check = () => setMode(preview ?? dayModeAt(new Date()));
    const first = setTimeout(check, 0);
    const timer = setInterval(check, 20_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  return mode;
}
