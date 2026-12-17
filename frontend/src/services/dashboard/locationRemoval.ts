import "server-only";
import { forgetLocationAccess } from "@/security/subUsers";
import { forgetElements } from "./elementStore";
import { forgetFloor4Layout } from "./floor4Layout";
import { forgetFloor5 } from "./floor5Store";
import { forgetFloorModel } from "./floorModelStore";
import { deleteDashboard, readFloorSettings } from "./floorSettingsStore";
import { readLocationFloors, removeFloor } from "./floorStore";
import { BUILT_IN_FLOORS } from "./locations";
import { findLocationFor, forgetLocation, LocationError } from "./locationStore";

/**
 * Deletes a location for good, with everything kept for it: its floors (each with its dashboard, layout, pictures,
 * zones, device mapping, pop-ups, 3D model and time settings), the access sub-users were given to it, its picture and
 * its place in the list. No other location is read or changed, and nothing is sent to IOsense: no device, sensor or
 * cluster is touched.
 *
 * The location itself goes last. If something fails before that, the location is still listed with what is left of
 * it, and deleting it again finishes the work.
 */
export function deleteLocation(session: { organisation?: string }, id: unknown) {
  const { organisation } = session;
  if (!organisation) throw new LocationError("Your organisation is not known, so the location cannot be deleted. Sign in again with a new SSO token.");
  const location = findLocationFor(organisation, id);
  if (!location) throw new LocationError("This location is not in your list of locations.", 404);
  for (const floor of readLocationFloors(organisation, location.id)) removeFloor(session, floor.id);
  if (location.builtIn) {
    for (const { key } of BUILT_IN_FLOORS) if (!readFloorSettings(organisation, key).dashboardDeleted) deleteDashboard(session, key);
    // Delete Dashboard leaves a built-in floor its picture and zones; they go with the building.
    forgetFloor4Layout(organisation, true);
    forgetElements(organisation);
    forgetFloorModel(organisation);
    forgetFloor5(organisation);
  }
  forgetLocationAccess(organisation, location.id);
  forgetLocation(organisation, location);
}
