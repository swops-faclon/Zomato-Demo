import { NextResponse } from "next/server";
import { getFloor5Session } from "@/services/dashboard/floorScope";
import { Floor5LayoutError, floor5View, saveFloor5Zones } from "@/services/dashboard/floor5Store";

const noStore = { headers: { "Cache-Control": "no-store" } };

/** GET /api/floor5/plan: the zones of the 5th-floor plan and the organisation's own picture (null: the built-in one). */
export async function GET() {
  const session = await getFloor5Session("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ success: true, data: floor5View(session.organisation).plan }, noStore);
}

/** PUT /api/floor5/plan { zones }: saves the zones. It writes this app's own settings only; nothing is sent to a device. */
export async function PUT(request: Request) {
  const session = await getFloor5Session("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { zones?: unknown } | null;
    return NextResponse.json({ success: true, data: saveFloor5Zones(session, body?.zones).plan }, noStore);
  } catch (e) {
    if (e instanceof Floor5LayoutError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    console.error("[floor5] could not save the floor plan:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The floor plan could not be saved." }, { status: 502 });
  }
}
