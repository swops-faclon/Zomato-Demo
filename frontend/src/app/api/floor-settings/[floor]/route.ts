import { NextResponse } from "next/server";
import { getSessionFor } from "@/services/dashboard/floorScope";
import { FloorSettingsError } from "@/services/dashboard/floorSettings";
import { readFloorSettings, saveTimePicker, settingsFloor } from "@/services/dashboard/floorSettingsStore";

const noStore = { headers: { "Cache-Control": "no-store" } };
const signedOut = () => NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
const unknown = () => NextResponse.json({ success: false, error: "This floor is not in your list of floors." }, { status: 404 });
type Context = { params: Promise<{ floor: string }> };

/** GET /api/floor-settings/<4 | 5 | added floor's id>: that floor's settings. */
export async function GET(_request: Request, { params }: Context) {
  const { floor: asked } = await params;
  const session = await getSessionFor(asked, "view");
  if (!session) return signedOut();
  const floor = settingsFloor(session.organisation, asked);
  if (!floor) return unknown();
  return NextResponse.json({ success: true, data: readFloorSettings(session.organisation, floor) }, noStore);
}

/** PUT /api/floor-settings/<floor> { timePicker }: saves how that floor's global time picker opens. */
export async function PUT(request: Request, { params }: Context) {
  const { floor: asked } = await params;
  const session = await getSessionFor(asked, "edit");
  if (!session) return signedOut();
  const floor = settingsFloor(session.organisation, asked);
  if (!floor) return unknown();
  try {
    if (readFloorSettings(session.organisation, floor).dashboardDeleted) throw new FloorSettingsError("This floor has no dashboard.");
    const body = (await request.json().catch(() => null)) as { timePicker?: unknown } | null;
    const timePicker = saveTimePicker(session, floor, body?.timePicker);
    return NextResponse.json({ success: true, data: { timePicker } }, noStore);
  } catch (e) {
    if (e instanceof FloorSettingsError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    console.error("[floor settings] could not save the time picker:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The time picker settings could not be saved." }, { status: 500 });
  }
}
