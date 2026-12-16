import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { MappingError, readFloor4Mapping, saveFloor4Mapping } from "@/services/dashboard/floor4Mapping";
import { IOsenseError } from "@/services/iosense";

const noStore = { headers: { "Cache-Control": "no-store" } };

/** GET /api/floor4/mapping: the saved mapping of the 4th floor, for the signed-in user's organisation. */
export async function GET() {
  const session = await getFloorSession("view");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ success: true, data: readFloor4Mapping(session.organisation) }, noStore);
}

/** PUT /api/floor4/mapping { mapping }: saves it. It writes this app's own settings only; nothing is sent to a device. */
export async function PUT(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { mapping?: unknown } | null;
    const data = await saveFloor4Mapping(session, body?.mapping);
    return NextResponse.json({ success: true, data }, noStore);
  } catch (e) {
    if (e instanceof MappingError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    console.error("[floor4] could not save the mapping:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The mapping could not be saved." }, { status: 502 });
  }
}
