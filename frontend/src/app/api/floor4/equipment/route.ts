import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { getFloor4Readings, readFloor4Equipment, saveFloor4Popup } from "@/services/dashboard/floor4EquipmentStore";
import { MappingError } from "@/services/dashboard/floor4Mapping";
import { IOsenseError } from "@/services/iosense";

const noStore = { headers: { "Cache-Control": "no-store" } };

/**
 * GET /api/floor4/equipment: the pop-up settings of the signed-in user's organisation (AHU, CSU, VRV
 * unit, Yoga location), and the latest readings of each unit that has them (`runs`, `vrv`, `yoga`, by
 * unit id). `?settings=1` gives the settings only.
 */
export async function GET(request: Request) {
  const session = await getFloorSession("view");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const equipment = readFloor4Equipment(session.organisation);
  if (new URL(request.url).searchParams.get("settings")) return NextResponse.json({ success: true, data: { equipment, runs: {}, vrv: {}, yoga: {} } }, noStore);
  try {
    return NextResponse.json({ success: true, data: { equipment, ...(await getFloor4Readings(session, equipment)) } }, noStore);
  } catch (e) {
    if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    console.error("[floor4] equipment readings failed:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The equipment readings could not be read from IOsense." }, { status: 502 });
  }
}

/** PUT /api/floor4/equipment { unit, config | null }: saves one unit's pop-up settings. Nothing is sent to a device. */
export async function PUT(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { unit?: unknown; config?: unknown } | null;
    return NextResponse.json({ success: true, data: await saveFloor4Popup(session, body?.unit, body?.config) }, noStore);
  } catch (e) {
    if (e instanceof MappingError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    console.error("[floor4] could not save the pop-up settings:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The settings could not be saved." }, { status: 502 });
  }
}
