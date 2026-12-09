"use client";

import { createContext, useContext } from "react";

/**
 * The built-in floors ("4", "5") whose dashboard was deleted with Delete Dashboard, as the server
 * read them for this page: they have no tab and no page. null where the server did not say (the
 * loading line), and the list last seen in this browser is used.
 */
const GoneContext = createContext<string[] | null>(null);
export const GoneDashboards = GoneContext.Provider;
export const useGoneDashboards = () => useContext(GoneContext);

const KEY = "bms-gone-dashboards";
/** The list last seen in this browser, so a deleted dashboard's tab is not drawn while a page loads. */
export function goneSeen(): string[] {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(kept) ? kept.filter((k): k is string => k === "4" || k === "5") : [];
  } catch {
    return [];
  }
}
export function keepGone(gone: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(gone));
  } catch {}
}
