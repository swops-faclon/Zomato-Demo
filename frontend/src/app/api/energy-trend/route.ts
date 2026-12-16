import { NextResponse } from "next/server";
import { floor5ConfigFor } from "@/services/dashboard/floor5Store";
import { getFloor5Session } from "@/services/dashboard/floorScope";
import { PeriodError } from "@/services/dashboard/data";
import { isEnergySource } from "@/services/dashboard/energy";
import { energyMeterSensor, getEnergyTrend } from "@/services/dashboard/energyTrend";
import { IOsenseError } from "@/services/iosense";

/**
 * An energy source's pop-up: the EB or DG energy of one incomer over a period.
 * GET /api/energy-trend?meter=<devID>&source=eb|dg&start=<epoch ms>&end=<epoch ms>
 */
export async function GET(request: Request) {
  const session = await getFloor5Session("view");
  if (!session) {
    return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const meter = params.get("meter") ?? "";
  const source = params.get("source") ?? "";
  const config = floor5ConfigFor(session.organisation);
  if (!meter || !config.ENERGY_METERS.some((m) => m.devID === meter)) {
    return NextResponse.json({ success: false, error: "Unknown energy source." }, { status: 400 });
  }
  if (!isEnergySource(source)) {
    return NextResponse.json({ success: false, error: "Source must be eb or dg." }, { status: 400 });
  }
  const start = params.get("start");
  const end = params.get("end");
  // Number("") is 0, so an empty value must be refused before converting.
  if (!start || !end) {
    return NextResponse.json({ success: false, error: "Send both start and end." }, { status: 400 });
  }
  try {
    const data = await getEnergyTrend(session.token, meter, source, { startTime: Number(start), endTime: Number(end) }, energyMeterSensor(meter, source, config));
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PeriodError) {
      return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    }
    if (e instanceof IOsenseError && e.isAuthError) {
      return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    }
    console.error("[energy-trend] failed:", (e as Error)?.message);
    return NextResponse.json(
      { success: false, error: (e as Error)?.message || "IOsense request failed" },
      { status: 502 },
    );
  }
}
