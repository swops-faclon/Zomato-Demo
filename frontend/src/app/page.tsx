import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getSession } from "@/auth/session";
import { LocationsPage } from "@/components/locations/LocationsPage";
import { isSecurityModeOn } from "@/security/mode";
import { viewerInfo, viewerOf } from "@/security/viewer";
import { locationsOverview } from "@/services/dashboard/locationOverview";
import { HOME_LOCATION, locationHref } from "@/services/dashboard/locations";

type Search = Promise<{ floor?: string | string[] }>;

async function Locations({ searchParams }: { searchParams: Search }) {
  // An address from before the locations came (/?floor=4, /?floor=<id>) was a floor of Gurgaon: it still opens it.
  const { floor } = await searchParams;
  if (typeof floor === "string" && floor) redirect(`${locationHref(HOME_LOCATION)}?${new URLSearchParams({ floor })}`);
  const session = await getSession();
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  return (
    // The mark the watch of Security Mode reads (security/SecurityWatch.tsx): what this page was made for.
    <div data-security={isSecurityModeOn() ? "on" : "off"} className="contents">
      <LocationsPage locations={viewer?.kind === "blocked" ? [] : locationsOverview(session?.organisation, viewer)} viewer={viewerInfo(viewer)} signedIn={!!session} />
    </div>
  );
}

/**
 * Home page: the locations (Gurgaon, Mumbai, Bangalore). Each opens its own dashboard page
 * (/gurgaon, /mumbai, /bangalore) and its own 3D view. It reads the session, so it streams in.
 */
export default function HomePage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div data-testid="locations-loading" role="status" className="flex min-h-dvh items-center justify-center text-[14px] text-[#40566D]">Loading the locations…</div>}>
      <Locations searchParams={searchParams} />
    </Suspense>
  );
}
