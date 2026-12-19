import { redirect } from "next/navigation";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { endExpiredSession } from "@/auth/dal";
import { floor5ConfigFor } from "@/services/dashboard/floor5Store";
import { getSession } from "@/auth/session";
import { BmsLoadingScreen } from "@/components/loading/BmsLoadingScreen";
import { TestDashboard } from "@/components/test3d/TestDashboard";
import { ACCESS_COOKIE, opensPages, readAccessToken, readsData } from "@/security/access";
import { accessMark, can, opens, viewerInfo, viewerOf } from "@/security/viewer";
import { HOME_LOCATION, homeLocation } from "@/services/dashboard/locations";
import { findLocationFor } from "@/services/dashboard/locationStore";
import { isSecurityModeOn } from "@/security/mode";
import { defaultAccounts } from "@/security/users";
import { getDashboardData } from "@/services/dashboard/data";
import type { DashboardData } from "@/services/dashboard/types";
import { IOsenseError } from "@/services/iosense";

/**
 * Server side of the 3D test page: the same live readings as the main dashboard.
 * /test is Gurgaon's building; /test?location=<id> is another location's, with its own levels and floors.
 */
async function TestLoader({ searchParams }: { searchParams: Promise<{ location?: string | string[] }> }) {
  const asked = (await searchParams).location;
  // Live values: always read at request time. First, so that the sign-in (which checks the time) is read at request time too.
  await connection();
  const session = await getSession();
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  const sub = viewer?.kind === "sub";
  // Security Mode ON: only the building overview is shown, so no reading is asked for at all.
  // A sub-user is an identified person: the page is drawn open for them, with the floors they were not given shut.
  const modeOn = isSecurityModeOn();
  const security = modeOn && !sub;
  // The user verified at reception, if any. Only an Admin or an Employer is given the monitoring data.
  const access = security ? readAccessToken(store.get(ACCESS_COOKIE)?.value) : null;
  const locked = security && !readsData(access);
  // Security Mode ON: reception stands in the home building and this page is the only one there is, so it stays when that
  // location was deleted. Nothing of the location is in it any more: its floors are gone.
  const location = findLocationFor(session?.organisation, typeof asked === "string" ? asked : HOME_LOCATION) ?? (security && !opensPages(access) ? homeLocation() : undefined);
  if (viewer?.kind === "blocked" || !location) redirect("/");
  // Nobody signed in (Security Mode OFF): the sign-in first, then this very view (proxy.ts does the same before the page is reached).
  if (viewer === null && !modeOn) redirect(`/signin?${new URLSearchParams({ next: location.id === HOME_LOCATION ? "/test" : `/test?location=${location.id}` })}`);
  // A sub-user needs the location's 3D view, which is not the same as its dashboards.
  if (!opens(viewer, location.id, "threeD")) redirect("/?denied=1");
  // Security Mode ON: reception and the visitor's floor are Gurgaon's. Another location's building is for an Admin (and a sub-user who was given it).
  if (security && !opensPages(access) && location.id !== HOME_LOCATION) redirect("/test");
  let live: DashboardData | null = null;
  if (session && !locked && location.builtIn && can(viewer, location.id, "5", "view")) {
    try {
      live = await getDashboardData(session.token, undefined, floor5ConfigFor(session.organisation));
    } catch (e) {
      if (e instanceof IOsenseError && e.isAuthError) endExpiredSession();
      console.error("[test3d] could not load live data:", (e as Error)?.message);
    }
  }
  // The key starts the page afresh when the setting changes, so nothing of a floor stays on screen.
  // Another location has no 5th floor: its floors read their own values, so the page is live when the user is signed in.
  const isLive = location.builtIn ? !!live : !!session && !locked;
  return <div data-grants={accessMark(viewer)} className="contents"><TestDashboard key={`${security ? "secured" : "open"}-${location.id}`} initialData={live ?? (await getDashboardData(null))} live={isLive} security={security} modeOn={modeOn} access={access} accounts={security ? defaultAccounts() : null} location={location} viewer={viewerInfo(viewer)} /></div>;
}

/** /test: the 3D floor of the BMS, apart from the main dashboard. New layout work is done here. */
export default function TestPage({ searchParams }: { searchParams: Promise<{ location?: string | string[] }> }) {
  return (
    <>
      {/* Over the page from the press of the Test button until the 3D view is ready (2.5 seconds at least). */}
      <BmsLoadingScreen />
      <Suspense fallback={null}>
        <TestLoader searchParams={searchParams} />
      </Suspense>
    </>
  );
}
