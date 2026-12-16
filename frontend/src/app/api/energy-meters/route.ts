import { NextResponse } from "next/server";
import { floor5ConfigFor } from "@/services/dashboard/floor5Store";
import { getFloor5Session } from "@/services/dashboard/floorScope";
import { PeriodError } from "@/services/dashboard/data";
import { getEnergyMeters } from "@/services/dashboard/energyMeters";
import { IOsenseError } from "@/services/iosense";

/**
 * The energy meters of the 3D page: EB and DG energy of every incomer over a period.
 * GET /api/energy-meters?start=<epoch ms>&end=<epoch ms>
 */
export async function GET(request: Request) {
  const session = await getFloor5Session("view");
  if (!session) {
    return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const start = params.get("start");
  const end = params.get("end");
  // Number("") is 0, so an empty value must be refused before converting.
  if (!start || !end) {
    return NextResponse.json({ success: false, error: "Send both start and end." }, { status: 400 });
  }
  try {
    const data = await getEnergyMeters(session.token, { startTime: Number(start), endTime: Number(end) }, floor5ConfigFor(session.organisation));
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PeriodError) {
      return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    }
    if (e instanceof IOsenseError && e.isAuthError) {
      return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    }
    console.error("[energy-meters] failed:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: (e as Error)?.message || "IOsense request failed" }, { status: 502 });
  }
}
