import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { PeriodError } from "@/services/dashboard/data";
import { MappingError } from "@/services/dashboard/floor4Mapping";
import { getFloor4Trend } from "@/services/dashboard/floor4Trend";
import { IOsenseError } from "@/services/iosense";

/**
 * The pop-up chart of a 4th-floor element: what it is mapped to, per hour, day or month.
 * GET /api/floor4/trend?ids=<element id>[,<element id>]&start=<epoch ms>&end=<epoch ms>; the period is the pop-up's own.
 */
export async function GET(request: Request) {
  const session = await getFloorSession("view");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const start = params.get("start");
  const end = params.get("end");
  if (!start || !end) return NextResponse.json({ success: false, error: "Send both start and end." }, { status: 400 });
  try {
    const data = await getFloor4Trend(session, (params.get("ids") ?? "").split(",").filter(Boolean), { startTime: Number(start), endTime: Number(end) });
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PeriodError || e instanceof MappingError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    console.error("[floor4] trend failed:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The trend could not be read from IOsense." }, { status: 502 });
  }
}
