import { connection } from "next/server";
import { endExpiredSession } from "@/auth/dal";
import { floor5ConfigFor } from "@/services/dashboard/floor5Store";
import { getSession } from "@/auth/session";
import { getDashboardData } from "@/services/dashboard/data";
import type { DashboardData } from "@/services/dashboard/types";
import { IOsenseError } from "@/services/iosense";
import { Dashboard } from "./Dashboard";

/**
 * Server side: renders the dashboard layout. Signed in, the boxes carry live
 * IOsense values; signed out, or when IOsense cannot be reached, the same
 * layout is shown with empty boxes.
 */
export async function DashboardLoader() {
  const session = await getSession();
  // Live values: always read at request time, never during a prerender pass.
  await connection();

  let liveData: DashboardData | null = null;
  if (session) {
    try {
      liveData = await getDashboardData(session.token, undefined, floor5ConfigFor(session.organisation));
    } catch (e) {
      if (e instanceof IOsenseError && e.isAuthError) endExpiredSession();
      console.error("[dashboard] could not load live data:", (e as Error)?.message);
    }
  }
  if (liveData) return <Dashboard initialData={liveData} live />;
  return <Dashboard initialData={await getDashboardData(null)} live={false} />;
}
