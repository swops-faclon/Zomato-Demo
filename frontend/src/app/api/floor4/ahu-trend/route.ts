import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { getUnitTrend } from "@/services/dashboard/ahuTrend";
import { PeriodError } from "@/services/dashboard/data";
import { floor4TrendUnit } from "@/services/dashboard/floor4Equipment";
import { readFloor4Equipment } from "@/services/dashboard/floor4EquipmentStore";
import { IOsenseError } from "@/services/iosense";

/**
 * The chart of a 4th-floor AHU's or CSU's pop-up, the same as the 5th floor's: one metric of one unit, from
 * the device and sensors the signed-in user's organisation gave that unit.
 * GET /api/floor4/ahu-trend?unit=<unit id>&start=<epoch ms>&end=<epoch ms>[&metric=temperature|co2|valve|flow]
 */
export async function GET(request: Request) {
  const session = await getFloorSession("view");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const unit = params.get("unit") ?? "";
  const config = readFloor4Equipment(session.organisation)[unit];
  const known = config ? floor4TrendUnit(config) : null;
  if (!known) return NextResponse.json({ success: false, error: "Unknown unit." }, { status: 400 });
  const { metrics } = known;
  const metric = params.get("metric") || "temperature";
  if (!metrics[metric]) return NextResponse.json({ success: false, error: "No sensor is mapped for this chart yet." }, { status: 400 });
  const start = params.get("start");
  const end = params.get("end");
  // Number("") is 0, so an empty value must be refused before converting.
  if (!start || !end) return NextResponse.json({ success: false, error: "Send both start and end." }, { status: 400 });
  try {
    const data = await getUnitTrend(session.token, unit, known, { startTime: Number(start), endTime: Number(end) }, metric);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PeriodError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    console.error("[floor4] AHU trend failed:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The trend could not be read from IOsense." }, { status: 502 });
  }
}
