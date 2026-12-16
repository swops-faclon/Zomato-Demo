import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { seenByFloor } from "@/services/dashboard/floorScope";
import { readAllFloorSettings } from "@/services/dashboard/floorSettingsStore";

/** GET /api/floor-settings: the saved settings of the floors of the signed-in user's organisation, by floor ("4", "5" or an added floor's id). A floor that is not listed has the defaults. A sub-user gets the floors they may see. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ success: true, data: { floors: await seenByFloor(session.organisation, readAllFloorSettings(session.organisation)) } }, { headers: { "Cache-Control": "no-store" } });
}
