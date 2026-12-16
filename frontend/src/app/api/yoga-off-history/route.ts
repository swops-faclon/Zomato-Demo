import { NextResponse } from "next/server";
import { floor5ConfigFor } from "@/services/dashboard/floor5Store";
import { getFloor5Session } from "@/services/dashboard/floorScope";
import { PeriodError } from "@/services/dashboard/data";
import { getYogaOffHistory, yogaLocation } from "@/services/dashboard/yogaHistory";
import { IOsenseError } from "@/services/iosense";

/**
 * The OFF history pop-up of a yoga location: separate OFF events of each purifier.
 * GET /api/yoga-off-history?location=<slug>&start=<epoch ms>&end=<epoch ms>[&sensor=<D0…>]; with a
 * sensor, that purifier alone month by month. The period
 * is the pop-up's own and has nothing to do with the dashboard's time picker.
 */
export async function GET(request: Request) {
  const session = await getFloor5Session("view");
  if (!session) {
    return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const location = params.get("location") ?? "";
  const config = floor5ConfigFor(session.organisation);
  if (!yogaLocation(location, config)) {
    return NextResponse.json({ success: false, error: "Unknown location, or its device and sensors are not mapped yet." }, { status: 400 });
  }
  const start = params.get("start");
  const end = params.get("end");
  // Number("") is 0, so an empty value must be refused before converting.
  if (!start || !end) {
    return NextResponse.json({ success: false, error: "Send both start and end." }, { status: 400 });
  }
  try {
    const data = await getYogaOffHistory(session.token, location, { startTime: Number(start), endTime: Number(end) }, params.get("sensor") || undefined, config);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PeriodError) {
      return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    }
    if (e instanceof IOsenseError && e.isAuthError) {
      return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    }
    console.error("[yoga-off-history] failed:", (e as Error)?.message);
    return NextResponse.json(
      { success: false, error: (e as Error)?.message || "IOsense request failed" },
      { status: 502 },
    );
  }
}
