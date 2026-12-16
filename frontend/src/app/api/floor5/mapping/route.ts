import { NextResponse } from "next/server";
import { getFloor5Session } from "@/services/dashboard/floorScope";
import { MappingError } from "@/services/dashboard/floor4Mapping";
import { floor5View, saveFloor5Changes } from "@/services/dashboard/floor5Store";
import { IOsenseError } from "@/services/iosense";

const noStore = { headers: { "Cache-Control": "no-store" } };

/** GET /api/floor5/mapping: the units and clusters of the 5th floor with what each reads now, for the signed-in user's organisation. */
export async function GET() {
  const session = await getFloor5Session("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ success: true, data: floor5View(session.organisation) }, noStore);
}

/** PUT /api/floor5/mapping { mapping: { units, clusters } }: saves the changes. It writes this app's own settings only; nothing is sent to a device. */
export async function PUT(request: Request) {
  const session = await getFloor5Session("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { mapping?: unknown } | null;
    const data = await saveFloor5Changes(session, body?.mapping);
    return NextResponse.json({ success: true, data }, noStore);
  } catch (e) {
    if (e instanceof MappingError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    console.error("[floor5] could not save the mapping:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The mapping could not be saved." }, { status: 502 });
  }
}
