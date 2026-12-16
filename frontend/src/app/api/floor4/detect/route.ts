import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { DetectError, detectConfigured, detectFloor, readDetected } from "@/services/dashboard/floorDetect";

/**
 * GET  /api/floor4/detect: whether the picture of the floor can be read on this server, and what
 *      the last reading found.
 * POST /api/floor4/detect: reads the floor's picture again (zones, rooms, equipment names and
 *      places) and gives what was found. It changes nothing of the floor: the user looks at the
 *      list in EDIT FLOOR LAYOUT, corrects it and saves. No device, sensor or mapping is read,
 *      found or changed.
 */
export const maxDuration = 300;

export async function GET() {
  const session = await getFloorSession("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ success: true, data: { configured: detectConfigured(), detected: readDetected(session.organisation) } }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST() {
  const session = await getFloorSession("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    const detected = await detectFloor(session);
    return NextResponse.json({ success: true, data: { configured: true, detected } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof DetectError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    console.error("[floor4] could not read the picture:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The picture could not be read. Try again, or enter the zones and the equipment by hand." }, { status: 500 });
  }
}
