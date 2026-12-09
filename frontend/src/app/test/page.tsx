import { Suspense } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { endExpiredSession } from "@/auth/dal";
import { floor5ConfigFor } from "@/services/dashboard/floor5Store";
import { getSession } from "@/auth/session";
import { BmsLoadingScreen } from "@/components/loading/BmsLoadingScreen";
import { TestDashboard } from "@/components/test3d/TestDashboard";
import { ACCESS_COOKIE, readAccessToken, readsData } from "@/security/access";
import { isSecurityModeOn } from "@/security/mode";
import { defaultAccounts } from "@/security/users";
import { getDashboardData } from "@/services/dashboard/data";
import type { DashboardData } from "@/services/dashboard/types";
import { IOsenseError } from "@/services/iosense";

/** Server side of the 3D test page: the same live readings as the main dashboard. */
async function TestLoader() {
  const session = await getSession();
  // Live values: always read at request time.
  await connection();
  // Security Mode ON: only the building overview is shown, so no reading is asked for at all.
  const security = isSecurityModeOn();
  // The user verified at reception, if any. Only an Admin or an Employer is given the monitoring data.
  const access = security ? readAccessToken((await cookies()).get(ACCESS_COOKIE)?.value) : null;
  const locked = security && !readsData(access);
  let live: DashboardData | null = null;
  if (session && !locked) {
    try {
      live = await getDashboardData(session.token, undefined, floor5ConfigFor(session.organisation));
    } catch (e) {
      if (e instanceof IOsenseError && e.isAuthError) endExpiredSession();
      console.error("[test3d] could not load live data:", (e as Error)?.message);
    }
  }
  // The key starts the page afresh when the setting changes, so nothing of a floor stays on screen.
  return <TestDashboard key={security ? "secured" : "open"} initialData={live ?? (await getDashboardData(null))} live={!!live} security={security} access={access} accounts={security ? defaultAccounts() : null} />;
}

/** /test: the 3D floor of the BMS, apart from the main dashboard. New layout work is done here. */
export default function TestPage() {
  return (
    <>
      {/* Over the page from the press of the Test button until the 3D view is ready (2.5 seconds at least). */}
      <BmsLoadingScreen />
      <Suspense fallback={null}>
        <TestLoader />
      </Suspense>
    </>
  );
}
