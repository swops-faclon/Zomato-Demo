import { NextResponse } from "next/server";
import { floor5ConfigFor } from "@/services/dashboard/floor5Store";
import { getFloor5Session } from "@/services/dashboard/floorScope";
import { PeriodError } from "@/services/dashboard/data";
import { getZoneTrend, isZoneId } from "@/services/dashboard/zoneTrend";
import { IOsenseError } from "@/services/iosense";

/**
 * A zone pop-up: the latest readings of the zone's sensors and their trend.
 * GET /api/zone-trend?zone=<id>&start=<epoch ms>&end=<epoch ms>; the period is the
 * pop-up's own and has nothing to do with the dashboard's time picker.
 */
export async function GET(request: Request) {
  const session = await getFloor5Session("view");
  if (!session) {
    return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const zone = params.get("zone") ?? "";
  const config = floor5ConfigFor(session.organisation);
  if (!isZoneId(zone, config)) {
    return NextResponse.json({ success: false, error: "Unknown zone, or its device and sensors are not mapped yet." }, { status: 400 });
  }
  const start = params.get("start");
  const end = params.get("end");
  // Number("") is 0, so an empty value must be refused before converting.
  if (!start || !end) {
    return NextResponse.json({ success: false, error: "Send both start and end." }, { status: 400 });
  }
  try {
    const data = await getZoneTrend(session.token, zone, { startTime: Number(start), endTime: Number(end) }, config);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PeriodError) {
      return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    }
    if (e instanceof IOsenseError && e.isAuthError) {
      return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    }
    console.error("[zone-trend] failed:", (e as Error)?.message);
    return NextResponse.json(
      { success: false, error: (e as Error)?.message || "IOsense request failed" },
      { status: 502 },
    );
  }
}
