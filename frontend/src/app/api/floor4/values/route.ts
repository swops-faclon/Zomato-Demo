import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { PeriodError } from "@/services/dashboard/data";
import { getFloorValues } from "@/services/dashboard/elementValues";
import { getFloor4Values } from "@/services/dashboard/floor4Values";
import { IOsenseError } from "@/services/iosense";

/**
 * GET /api/floor4/values?start=<epoch ms>&end=<epoch ms>[&rows=period]: the live values of the 4th floor's mapped elements.
 * With rows=period (the 3D page), a row of the energy table that is mapped to a meter gives the energy used over the
 * asked range; without it (the main dashboard), what the meter used today.
 */
export async function GET(request: Request) {
  const session = await getFloorSession();
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const start = params.get("start");
  const end = params.get("end");
  if (!start || !end) return NextResponse.json({ success: false, error: "Send both start and end." }, { status: 400 });
  try {
    const period = { startTime: Number(start), endTime: Number(end) };
    // The main dashboard reads each element by its settings (Connect to Global Time Picker, Cluster Operator); the 3D page as before.
    const data = params.get("rows") === "period" ? await getFloor4Values(session, period, undefined, "period") : await getFloorValues(session, period);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PeriodError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    console.error("[floor4] values failed:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The values could not be read from IOsense." }, { status: 502 });
  }
}
