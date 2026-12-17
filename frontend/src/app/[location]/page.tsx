import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getSession } from "@/auth/session";
import { DashboardLoader } from "@/components/dashboard/DashboardLoader";
import { Floor4Loader } from "@/components/floor4/Floor4Loader";
import { FloorLoading } from "@/components/floors/FloorLoading";
import { NoDashboards } from "@/components/floors/FloorTools";
import { GoneDashboards } from "@/components/floors/GoneDashboards";
import { LocationProvider } from "@/components/locations/LocationContext";
import { isSecurityModeOn } from "@/security/mode";
import { accessMark, can, opens, seesAny, viewerInfo, viewerOf } from "@/security/viewer";
import { readFloorSettings } from "@/services/dashboard/floorSettingsStore";
import { findFloor, readLocationFloors } from "@/services/dashboard/floorStore";
import { FLOOR_ID, floorHref } from "@/services/dashboard/floors";
import { locationHref, locationOf } from "@/services/dashboard/locations";
import { findLocationFor, readLocations, wasDeleted } from "@/services/dashboard/locationStore";

type Search = Promise<{ floor?: string | string[] }>;

/**
 * A location's dashboard: one page with a tab for each of its floors.
 * Gurgaon: /gurgaon is the 5th floor (the live values), /gurgaon?floor=4 the 4th floor, and
 * /gurgaon?floor=<id> a floor that was added. Another location has added floors only:
 * /mumbai opens its first floor, /mumbai?floor=<id> that floor. A floor is shown in its own
 * location only, and only for a signed-in user of the organisation that added it.
 * A sub-user is shown the floors they were given: any other address opens the first floor they
 * may see, or the locations page when there is none here.
 */
async function FloorPage({ location: asked, searchParams }: { location: Promise<string>; searchParams: Search }) {
  const organisation = (await getSession())?.organisation;
  const id = await asked;
  const location = findLocationFor(organisation, id);
  if (!location) {
    // Deleted since this address was opened or kept: the locations there are.
    if (wasDeleted(organisation, id)) redirect("/");
    notFound();
  }
  const { floor } = await searchParams;
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  // Nobody signed in (Security Mode OFF): the sign-in first, then this very page (proxy.ts does the same before the page is reached).
  if (viewer === null && !isSecurityModeOn()) redirect(`/signin?${new URLSearchParams({ next: `/${location.id}${typeof floor === "string" ? `?${new URLSearchParams({ floor })}` : ""}` })}`);
  if (viewer?.kind === "blocked") redirect("/");
  // A sub-user needs the location's dashboards, which is not the same as its 3D view.
  if (!opens(viewer, location.id, "dashboard")) redirect("/?denied=1");
  const sees = (key: string) => can(viewer, location.id, key, "view");
  // A dashboard that was deleted (Delete Dashboard) has no page: its address opens the first dashboard that is left,
  // and reads nothing of the deleted one.
  const gone = location.builtIn ? ["4", "5"].filter((key) => readFloorSettings(organisation, key).dashboardDeleted) : [];
  const added = readLocationFloors(organisation, location.id).filter((f) => sees(f.id));
  const page = (() => {
    if (typeof floor === "string" && FLOOR_ID.test(floor)) {
      const found = findFloor(organisation, floor);
      if (found && locationOf(found) === location.id && sees(found.id)) return <Floor4Loader floor={found} />;
    }
    if (!location.builtIn) return null;
    if (floor === "4" && !gone.includes("4") && sees("4")) return <Floor4Loader />;
    if (floor === undefined && !gone.includes("5") && sees("5")) return <DashboardLoader />;
    return null;
  })();
  const shell = (children: React.ReactNode) => (
    <LocationProvider location={location} locations={readLocations(organisation).filter((l) => seesAny(viewer, l.id))} viewer={viewerInfo(viewer)}>
      {/* The marks the watch reads (security/SecurityWatch.tsx): the setting of Security Mode and the access this page was made for. */}
      <div data-security={isSecurityModeOn() ? "on" : "off"} data-grants={accessMark(viewer)} className="contents">
        <GoneDashboards value={gone}>{children}</GoneDashboards>
      </div>
    </LocationProvider>
  );
  if (page) return shell(page);
  // The first dashboard of the location the person may open.
  const here = locationHref(location.id);
  const left = location.builtIn && !gone.includes("5") && sees("5") ? here : location.builtIn && !gone.includes("4") && sees("4") ? `${here}?floor=4` : added.map(floorHref)[0];
  if (left && !(left === here && floor === undefined)) redirect(left);
  return shell(<NoDashboards />);
}

export default function LocationPage({ params, searchParams }: { params: Promise<{ location: string }>; searchParams: Search }) {
  return (
    <Suspense fallback={<FloorLoading />}>
      <FloorPage location={params.then((p) => p.location)} searchParams={searchParams} />
    </Suspense>
  );
}
