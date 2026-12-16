import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { LayoutError, saveFloor4Places } from "@/services/dashboard/floor4Layout";

/**
 * PUT /api/floor4/places { places, extras? }: saves where the equipment stands on the floor plan
 * (and the equipment with no dashboard card) for the signed-in user's organisation. Names and
 * places only: no device, sensor or mapping is read or changed, and nothing is sent to a device.
 */
export async function PUT(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { places?: unknown; extras?: unknown } | null;
    const layout = saveFloor4Places(session, { places: body?.places, extras: body?.extras });
    return NextResponse.json({ success: true, data: { layout } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof LayoutError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    console.error("[floor4] could not save the equipment places:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The equipment places could not be saved." }, { status: 500 });
  }
}
