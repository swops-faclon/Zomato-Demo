import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { LayoutError, saveFloor4Zones } from "@/services/dashboard/floor4Layout";
import { pruneFloor4Mapping } from "@/services/dashboard/floor4Mapping";

/**
 * PUT /api/floor4/plan { zones }: saves the zones of the 4th-floor plan (name, colour and place of
 * each box) for the signed-in user's organisation. The mapping of a zone that was taken away goes
 * with it. It writes this app's own settings only; nothing is sent to a device.
 */
export async function PUT(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { zones?: unknown } | null;
    const layout = saveFloor4Zones(session, body?.zones);
    const mapping = pruneFloor4Mapping(session.organisation as string);
    return NextResponse.json({ success: true, data: { layout, mapping } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof LayoutError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    console.error("[floor4] could not save the floor plan:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The floor plan could not be saved." }, { status: 500 });
  }
}
