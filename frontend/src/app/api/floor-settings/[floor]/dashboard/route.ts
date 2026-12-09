import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { FloorSettingsError } from "@/services/dashboard/floorSettings";
import { createDashboard, deleteDashboard, readFloorSettings, settingsFloor } from "@/services/dashboard/floorSettingsStore";

const noStore = { headers: { "Cache-Control": "no-store" } };
const signedOut = () => NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
const unknown = () => NextResponse.json({ success: false, error: "This floor is not in your list of floors." }, { status: 404 });
type Context = { params: Promise<{ floor: string }> };

/**
 * DELETE /api/floor-settings/<4 | 5 | added floor's id>/dashboard: deletes that floor's dashboard
 * (its cards' lists, data mapping, pop-up settings and time picker settings). The floor stays.
 * A second request for a dashboard that is deleted already changes nothing.
 */
export async function DELETE(_request: Request, { params }: Context) {
  const session = await getSession();
  if (!session) return signedOut();
  const floor = settingsFloor(session.organisation, (await params).floor);
  if (!floor) return unknown();
  try {
    if (!readFloorSettings(session.organisation, floor).dashboardDeleted) deleteDashboard(session, floor);
    return NextResponse.json({ success: true, data: { dashboardDeleted: true } }, noStore);
  } catch (e) {
    if (e instanceof FloorSettingsError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    console.error("[floor settings] could not delete the dashboard:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The dashboard could not be deleted." }, { status: 500 });
  }
}

/** POST /api/floor-settings/<floor>/dashboard: starts a new dashboard on a floor whose dashboard was deleted. */
export async function POST(_request: Request, { params }: Context) {
  const session = await getSession();
  if (!session) return signedOut();
  const floor = settingsFloor(session.organisation, (await params).floor);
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
