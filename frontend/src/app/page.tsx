import { Suspense } from "react";
import { getSession } from "@/auth/session";
import { DashboardLoader } from "@/components/dashboard/DashboardLoader";
import { Floor4Loader } from "@/components/floor4/Floor4Loader";
import { FloorLoading } from "@/components/floors/FloorLoading";
import { NoDashboard } from "@/components/floors/FloorTools";
import { readFloorSettings } from "@/services/dashboard/floorSettingsStore";
import { findFloor } from "@/services/dashboard/floorStore";
import { FLOOR_ID } from "@/services/dashboard/floors";

/**
 * The floor asked for: ?floor=4 is the 4th floor, ?floor=<id of an added floor> is that floor
 * (only for a signed-in user of the organisation that added it); anything else is the 5th floor.
 */
async function FloorPage({ searchParams }: { searchParams: Promise<{ floor?: string | string[] }> }) {
  const { floor } = await searchParams;
  const organisation = (await getSession())?.organisation;
  // A floor whose dashboard was deleted (Delete Dashboard) shows that, and reads nothing.
  const deleted = (key: string) => readFloorSettings(organisation, key).dashboardDeleted;
  if (floor === "4") return deleted("4") ? <NoDashboard floor={{ key: "4", level: 4, name: "4th Floor" }} /> : <Floor4Loader />;
  if (typeof floor === "string" && FLOOR_ID.test(floor)) {
    const added = findFloor(organisation, floor);
    if (added) return deleted(added.id) ? <NoDashboard floor={{ key: added.id, level: added.number, name: added.name }} /> : <Floor4Loader floor={added} />;
  }
  return deleted("5") ? <NoDashboard floor={{ key: "5", level: 5, name: "5th Floor" }} /> : <DashboardLoader />;
}

/**
 * Home page: the main dashboard, one page with a tab for each floor. The 5th floor (/) carries the
 * live values; the 4th floor (/?floor=4) and every added floor (/?floor=<id>) show the values of what
 * is mapped on them. It reads the session, so it streams in: the tabs and a loading line are shown
 * at once, and the floor takes their place when it is ready.
 */
export default function HomePage({ searchParams }: { searchParams: Promise<{ floor?: string | string[] }> }) {
  return (
    <Suspense fallback={<FloorLoading />}>
      <FloorPage searchParams={searchParams} />
    </Suspense>
  );
}
