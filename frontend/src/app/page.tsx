import { Suspense } from "react";
import { DashboardLoader } from "@/components/dashboard/DashboardLoader";
import { Floor4Loader } from "@/components/floor4/Floor4Loader";

/** The floor asked for with ?floor=4; anything else is the 5th floor. */
async function FloorPage({ searchParams }: { searchParams: Promise<{ floor?: string | string[] }> }) {
  const { floor } = await searchParams;
  return floor === "4" ? <Floor4Loader /> : <DashboardLoader />;
}

/**
 * Home page: the main dashboard, two pages with a tab each. The 5th floor (/) carries the live
 * values; the 4th floor (/?floor=4) is its layout, with no values until its devices are mapped.
 * It reads the session, so it streams in.
 */
export default function HomePage({ searchParams }: { searchParams: Promise<{ floor?: string | string[] }> }) {
  return (
    <Suspense fallback={null}>
      <FloorPage searchParams={searchParams} />
    </Suspense>
  );
}
