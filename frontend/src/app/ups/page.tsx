import { Suspense } from "react";
import { connection } from "next/server";
import { endExpiredSession } from "@/auth/dal";
import { floor5ConfigFor } from "@/services/dashboard/floor5Store";
import { getSession } from "@/auth/session";
import { UpsTabs } from "@/components/ups/UpsTabs";
import { onlyWithDashboard } from "@/security/pageGuard";
import { UPS_UNITS } from "@/services/dashboard/config";
import { getUpsDetail, upsUnit } from "@/services/dashboard/upsData";
import type { UpsDetail } from "@/services/dashboard/ups";
import { IOsenseError } from "@/services/iosense";

/** Server side of the UPS tab page: the readings of the tab that is open first. */
async function TabsLoader({ searchParams }: { searchParams: Promise<{ unit?: string | string[] }> }) {
  const { unit } = await searchParams;
  await onlyWithDashboard("5");
  // ?unit=<id> opens that UPS's tab; anything else opens the first.
  const asked = typeof unit === "string" && upsUnit(unit) ? unit : UPS_UNITS[0].id;
  const session = await getSession();
  // Live values: always read at request time.
  await connection();
  let live: UpsDetail | null = null;
  if (session) {
    try {
      live = await getUpsDetail(session.token, asked, floor5ConfigFor(session.organisation));
    } catch (e) {
      if (e instanceof IOsenseError && e.isAuthError) endExpiredSession();
      console.error("[ups] could not load live data:", (e as Error)?.message);
    }
  }
  const data = live ?? (await getUpsDetail(null, asked));
  return data ? <UpsTabs initialData={data} live={!!live} /> : null;
}

/** /ups: the four UPS dashboards on one page, one tab each. */
export default function UpsTabPage({ searchParams }: { searchParams: Promise<{ unit?: string | string[] }> }) {
  return (
    <Suspense fallback={null}>
      <TabsLoader searchParams={searchParams} />
    </Suspense>
  );
}
