import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getSession } from "@/auth/session";
import { DashboardLoader } from "@/components/dashboard/DashboardLoader";
import { Floor4Loader } from "@/components/floor4/Floor4Loader";
import { FloorLoading } from "@/components/floors/FloorLoading";
import { NoDashboards } from "@/components/floors/FloorTools";
import { GoneDashboards } from "@/components/floors/GoneDashboards";
import { readFloorSettings } from "@/services/dashboard/floorSettingsStore";
import { findFloor, readFloors } from "@/services/dashboard/floorStore";
import { FLOOR_ID, floorHref } from "@/services/dashboard/floors";

/**
 * The floor asked for: ?floor=4 is the 4th floor, ?floor=<id of an added floor> is that floor
 * (only for a signed-in user of the organisation that added it); anything else is the 5th floor.
 */
async function FloorPage({ searchParams }: { searchParams: Promise<{ floor?: string | string[] }> }) {
  const { floor } = await searchParams;
  const organisation = (await getSession())?.organisation;
  // A dashboard that was deleted (Delete Dashboard) has no page: its address opens the first dashboard that is left,
  // and reads nothing of the deleted one.
  const gone = ["4", "5"].filter((key) => readFloorSettings(organisation, key).dashboardDeleted);
  const page = (() => {
    if (floor === "4" && !gone.includes("4")) return <Floor4Loader />;
    if (typeof floor === "string" && FLOOR_ID.test(floor)) {
      const added = findFloor(organisation, floor);
      if (added) return <Floor4Loader floor={added} />;
    }
    if (floor !== "4" && !gone.includes("5")) return <DashboardLoader />;
    return null;
  })();
  if (page) return <GoneDashboards value={gone}>{page}</GoneDashboards>;
  const left = !gone.includes("5") ? "/" : !gone.includes("4") ? "/?floor=4" : readFloors(organisation).map(floorHref)[0];
  if (left) redirect(left);
  return (
    <GoneDashboards value={gone}>
      <NoDashboards />
    </GoneDashboards>
  );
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
