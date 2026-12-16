import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { LayoutError, startFloorFromStandard } from "@/services/dashboard/floor4Layout";

/**
 * POST /api/floors/<id>/template: an added floor that is still empty gets the standard dashboard
 * layout (zones, card lists, plan drawing). Names and layout only: no device, sensor or mapping is
 * copied or changed. The 4th floor itself, and a floor that already has zones or equipment, are refused.
 */
export async function POST() {
  const session = await getFloorSession("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    return NextResponse.json({ success: true, data: { ...startFloorFromStandard(session), mapping: {} } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof LayoutError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    console.error("[floor4] could not start from the standard layout:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The standard layout could not be saved." }, { status: 500 });
  }
}
