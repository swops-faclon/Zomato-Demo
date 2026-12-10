"use client";

import { createContext, useContext, type ReactNode } from "react";
import { mayManage, mayOn, type ViewerInfo } from "@/security/grants";
import { findLocation, homeLocation, type LocationInfo } from "@/services/dashboard/locations";

/**
 * The location a page of the main dashboard is drawn for, and who is looking at it. Set by the
 * location's page on the server; left out (no provider), it is Gurgaon with nobody identified,
 * exactly as the pages were before the locations came.
 */
interface Place {
  location: LocationInfo;
  viewer: ViewerInfo | null;
}
const PlaceContext = createContext<Place>({ location: homeLocation(), viewer: null });

export function LocationProvider({ location, viewer, children }: { location: string; viewer: ViewerInfo | null; children: ReactNode }) {
  return <PlaceContext.Provider value={{ location: findLocation(location) ?? homeLocation(), viewer }}>{children}</PlaceContext.Provider>;
}

export const useLocation = (): LocationInfo => useContext(PlaceContext).location;
export const useViewer = (): ViewerInfo | null => useContext(PlaceContext).viewer;

/**
 * What the person may do on a floor of this location ("4", "5" or an added floor's id). The pages
 * use it to leave out a button that the server would refuse; the server decides in every case.
 */
export function useMay(floor: string | null) {
  const { location, viewer } = useContext(PlaceContext);
  return { view: mayOn(viewer, location.id, floor, "view"), edit: mayOn(viewer, location.id, floor, "edit"), remove: mayOn(viewer, location.id, floor, "delete"), manage: mayManage(viewer) };
}
