import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { PeriodError } from "@/services/dashboard/data";
import { isEnergySource } from "@/services/dashboard/energy";
import { getEnergyTrend } from "@/services/dashboard/energyTrend";
import { rowWidget } from "@/services/dashboard/floor4";
import { readFloor4Layout } from "@/services/dashboard/floor4Layout";
import { readFloor4Mapping } from "@/services/dashboard/floor4Mapping";
import { IOsenseError } from "@/services/iosense";

/**
 * The pop-up of a row of the 4th floor's energy table, the same as the 5th floor's: the EB or DG
 * energy of the meter mapped to the row, for the signed-in user's organisation. On a design floor the meter
 * is a tile of an energy card, which reads the one sensor mapped to it (the source is then not used).
 * GET /api/floor4/energy-trend?meter=<row or tile id>&source=eb|dg&start=<epoch ms>&end=<epoch ms>
 */
export async function GET(request: Request) {
  const session = await getFloorSession("view");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const meter = params.get("meter") ?? "";
  const source = params.get("source") ?? "";
  const layout = readFloor4Layout(session.organisation);
  const designMeter = layout.design?.sections.some((s) => s.kind === "energy" && s.items.some((i) => i.id === meter)) ?? false;
  if (!designMeter && !layout.energy.rows.some((r) => r.id === meter)) return NextResponse.json({ success: false, error: "Unknown energy source." }, { status: 400 });
  if (!isEnergySource(source)) return NextResponse.json({ success: false, error: "Source must be eb or dg." }, { status: 400 });
  const start = params.get("start");
  const end = params.get("end");
  // Number("") is 0, so an empty value must be refused before converting.
  if (!start || !end) return NextResponse.json({ success: false, error: "Send both start and end." }, { status: 400 });
  // Only the device and sensor the organisation itself mapped to this row and feed are read.
  const mapped = readFloor4Mapping(session.organisation)[designMeter ? meter : rowWidget(meter, source)];
  if (mapped?.mode !== "sensor") return NextResponse.json({ success: false, error: designMeter ? "This meter is not mapped to a sensor yet." : `${source.toUpperCase()} of this source is not mapped yet.` }, { status: 400 });
  try {
    const data = await getEnergyTrend(session.token, mapped.devID, source, { startTime: Number(start), endTime: Number(end) }, mapped.sensor);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PeriodError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    console.error("[floor4] energy trend failed:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The energy data could not be read from IOsense." }, { status: 502 });
  }
}
