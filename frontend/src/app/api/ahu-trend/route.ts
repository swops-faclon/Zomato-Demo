import { NextResponse } from "next/server";
import { floor5ConfigFor } from "@/services/dashboard/floor5Store";
import { getFloor5Session } from "@/services/dashboard/floorScope";
import { PeriodError } from "@/services/dashboard/data";
import { getAhuTrend, trendUnit } from "@/services/dashboard/ahuTrend";
import { IOsenseError } from "@/services/iosense";

/**
 * The chart of an AHU or CSU pop-up, or of a UPS page: one metric of one unit (default its temperatures).
 * GET /api/ahu-trend?unit=<slug>&start=<epoch ms>&end=<epoch ms>[&metric=temperature|co2|valve|flow]; the period is the
 * pop-up's own and has nothing to do with the dashboard's time picker.
 */
export async function GET(request: Request) {
  const session = await getFloor5Session("view");
  if (!session) {
    return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const unit = params.get("unit") ?? "";
  const config = floor5ConfigFor(session.organisation);
  const known = trendUnit(unit, config);
  if (!known) {
    return NextResponse.json({ success: false, error: "Unknown unit, or its device and sensors are not mapped yet." }, { status: 400 });
  }
  const metric = params.get("metric") || "temperature";
  if (!known.metrics[metric]) {
    return NextResponse.json({ success: false, error: "Unknown metric." }, { status: 400 });
  }
  const start = params.get("start");
  const end = params.get("end");
  // Number("") is 0, so an empty value must be refused before converting.
  if (!start || !end) {
    return NextResponse.json({ success: false, error: "Send both start and end." }, { status: 400 });
  }
  try {
    const data = await getAhuTrend(session.token, unit, { startTime: Number(start), endTime: Number(end) }, metric, config);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PeriodError) {
      return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    }
    if (e instanceof IOsenseError && e.isAuthError) {
      return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    }
    console.error("[ahu-trend] failed:", (e as Error)?.message);
    return NextResponse.json(
      { success: false, error: (e as Error)?.message || "IOsense request failed" },
      { status: 502 },
    );
  }
}
