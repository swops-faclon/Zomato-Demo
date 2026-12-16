import { NextResponse } from "next/server";
import { getEditorSession } from "@/services/dashboard/floorScope";
import { floor4Options } from "@/services/dashboard/floor4Mapping";
import { IOsenseError } from "@/services/iosense";

/** GET /api/floor4/options: the devices (with their sensors) and the clusters of the signed-in user's IOsense account. */
export async function GET() {
  const session = await getEditorSession();
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    return NextResponse.json({ success: true, data: await floor4Options(session.token) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    console.error("[floor4] could not read devices and clusters:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The devices and clusters could not be read from IOsense." }, { status: 502 });
  }
}
