import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { PeriodError } from "@/services/dashboard/data";
import { readFloor4Equipment } from "@/services/dashboard/floor4EquipmentStore";
import { popupUnits } from "@/services/dashboard/floor4Equipment";
import { readFloor4Layout } from "@/services/dashboard/floor4Layout";
import { yogaSlug } from "@/services/dashboard/yoga";
import { getLocationOffHistory } from "@/services/dashboard/yogaHistory";
import { IOsenseError } from "@/services/iosense";

/**
 * The OFF history pop-up of a 4th-floor yoga location, the same as the 5th floor's, from the device
 * and purifiers the signed-in user's organisation gave that location.
 * GET /api/floor4/yoga-off-history?location=<slug of its name>&start=<epoch ms>&end=<epoch ms>[&sensor=<sensor id>]
 */
export async function GET(request: Request) {
  const session = await getFloorSession("view");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const slug = params.get("location") ?? "";
  // A Yoga location of the layout, or of a design's units card.
  const place = popupUnits(readFloor4Layout(session.organisation)).find((u) => u.kinds.includes("yoga") && yogaSlug(u.label) === slug);
  const config = place ? readFloor4Equipment(session.organisation)[place.id] : undefined;
  if (!place || config?.kind !== "yoga" || !config.purifiers?.length) return NextResponse.json({ success: false, error: "Unknown location." }, { status: 400 });
  const start = params.get("start");
  const end = params.get("end");
  // Number("") is 0, so an empty value must be refused before converting.
  if (!start || !end) return NextResponse.json({ success: false, error: "Send both start and end." }, { status: 400 });
  try {
    const data = await getLocationOffHistory(session.token, { label: place.label, devID: config.devID, purifiers: config.purifiers }, { startTime: Number(start), endTime: Number(end) }, params.get("sensor") || undefined);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PeriodError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    console.error("[floor4] yoga OFF history failed:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The OFF history could not be read from IOsense." }, { status: 502 });
  }
}
