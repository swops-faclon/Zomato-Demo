import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getSession } from "@/auth/session";
import { LocationsPage } from "@/components/locations/LocationsPage";
import { isSecurityModeOn } from "@/security/mode";
import { accessMark, viewerInfo, viewerOf } from "@/security/viewer";
import { locationsOverview } from "@/services/dashboard/locationOverview";
import { HOME_LOCATION, locationHref } from "@/services/dashboard/locations";

type Search = Promise<{ floor?: string | string[]; denied?: string | string[] }>;

async function Locations({ searchParams }: { searchParams: Search }) {
  // An address from before the locations came (/?floor=4, /?floor=<id>) was a floor of Gurgaon: it still opens it.
  const { floor, denied } = await searchParams;
  if (typeof floor === "string" && floor) redirect(`${locationHref(HOME_LOCATION)}?${new URLSearchParams({ floor })}`);
  const session = await getSession();
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  const anonymous = viewer === null && !isSecurityModeOn();
  const locations = viewer?.kind === "blocked" ? [] : locationsOverview(anonymous ? undefined : session?.organisation, viewer);
  return (
    // The marks the watch reads (security/SecurityWatch.tsx): the setting of Security Mode and the access this page was made for.
    <div data-security={isSecurityModeOn() ? "on" : "off"} data-grants={accessMark(viewer)} className="contents">
      {/* Nobody signed in (Security Mode OFF): the cards carry the names of the locations and nothing saved for them. */}
      <LocationsPage
        locations={locations}
        viewer={viewerInfo(viewer)}
        signedIn={!!session && !anonymous}
        anonymous={anonymous}
        denied={denied !== undefined && viewer !== null}
      />
    </div>
  );
}

/**
 * Home page, the navigation page: the locations (Gurgaon, Mumbai, Bangalore). Each location opens its
 * own dashboard page (/gurgaon, /mumbai, /bangalore) and its own 3D view. The IOsense account and the
 * sub-user management are on the Administration page (/admin), behind the master user's Administration button.
 * It reads the session, so it streams in.
 */
export default function HomePage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div data-testid="locations-loading" role="status" className="loc-page flex min-h-dvh items-center justify-center text-[14px] text-[#95A3BB]">Loading the locations…</div>}>
      <Locations searchParams={searchParams} />
    </Suspense>
  );
}
