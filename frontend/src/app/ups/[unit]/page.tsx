import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { endExpiredSession } from "@/auth/dal";
import { getSession } from "@/auth/session";
import { UpsDashboard } from "@/components/ups/UpsDashboard";
import { UpsMonitoring } from "@/components/ups/UpsMonitoring";
import { getUpsDetail, upsUnit } from "@/services/dashboard/upsData";
import type { UpsDetail } from "@/services/dashboard/ups";
import { IOsenseError } from "@/services/iosense";

/**
 * Server side of one UPS's page. Signed in, it carries live IOsense readings;
 * signed out, or when IOsense cannot be reached, the same layout with no values.
 */
async function UpsLoader({ params }: { params: Promise<{ unit: string }> }) {
  const { unit: id } = await params;
  if (!upsUnit(id)) notFound();
  const session = await getSession();
  // Live values: always read at request time.
  await connection();
  let live: UpsDetail | null = null;
  if (session) {
    try {
      live = await getUpsDetail(session.token, id);
    } catch (e) {
      if (e instanceof IOsenseError && e.isAuthError) endExpiredSession();
      console.error("[ups] could not load live data:", (e as Error)?.message);
    }
  }
  const data = live ?? (await getUpsDetail(null, id));
  if (!data) return null;
  // UPS-1 has the electrical monitoring layout; the others keep the summary layout.
  const Layout = data.alarms ? UpsMonitoring : UpsDashboard;
  return <Layout initialData={data} live={!!live} />;
}

/** /ups/<id>: the dashboard of one UPS (ups-1 … ups-4). */
export default function UpsPage({ params }: { params: Promise<{ unit: string }> }) {
  return (
    <Suspense fallback={null}>
      <UpsLoader params={params} />
    </Suspense>
  );
}
