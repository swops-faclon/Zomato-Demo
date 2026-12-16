import { NextResponse } from "next/server";
import { getSessionFor, seenFloors } from "@/services/dashboard/floorScope";
import { FloorSettingsError } from "@/services/dashboard/floorSettings";
import { createDashboard, deleteDashboard, readFloorSettings, settingsFloor } from "@/services/dashboard/floorSettingsStore";

const noStore = { headers: { "Cache-Control": "no-store" } };
const signedOut = () => NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
const unknown = () => NextResponse.json({ success: false, error: "This floor is not in your list of floors." }, { status: 404 });
type Context = { params: Promise<{ floor: string }> };

/**
 * DELETE /api/floor-settings/<4 | 5 | added floor's id>/dashboard: deletes that floor's dashboard
 * for good, everywhere: its tab, its page, its 3D view and all that was saved for it. An added
 * floor goes whole; a built-in floor (4, 5) is marked as having no dashboard and is shown nowhere.
 * No other dashboard is touched, and nothing is changed in IOsense. A second request for a
 * dashboard that is deleted already changes nothing (an added floor is then not found: 404).
 * A sub-user needs the Delete right of this floor (Edit does not give it).
 */
export async function DELETE(_request: Request, { params }: Context) {
  const { floor: asked } = await params;
  const session = await getSessionFor(asked, "delete");
  if (!session) return signedOut();
  const floor = settingsFloor(session.organisation, asked);
  if (!floor) return unknown();
  try {
    if (!readFloorSettings(session.organisation, floor).dashboardDeleted) deleteDashboard(session, floor);
    return NextResponse.json({ success: true, data: { dashboardDeleted: true, floors: await seenFloors(session.organisation) } }, noStore);
  } catch (e) {
    if (e instanceof FloorSettingsError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    console.error("[floor settings] could not delete the dashboard:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The dashboard could not be deleted." }, { status: 500 });
  }
}

/** POST /api/floor-settings/<floor>/dashboard: starts a new dashboard on a floor whose dashboard was deleted. */
export async function POST(_request: Request, { params }: Context) {
  const { floor: asked } = await params;
  const session = await getSessionFor(asked, "edit");
  if (!session) return signedOut();
  const floor = settingsFloor(session.organisation, asked);
  if (!floor) return unknown();
  try {
    createDashboard(session, floor);
    return NextResponse.json({ success: true, data: { dashboardDeleted: false } }, noStore);
  } catch (e) {
    if (e instanceof FloorSettingsError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    console.error("[floor settings] could not create the dashboard:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The dashboard could not be created." }, { status: 500 });
  }
}
