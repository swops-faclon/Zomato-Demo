import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { FloorError, readFloors, setUpLocation } from "@/services/dashboard/floorStore";

/**
 * POST /api/locations/<id>/setup: sets a location up in one step: a floor on every level of its
 * building, each with the standard dashboard layout and nothing mapped. Only while the location
 * has no floor. The master user's (proxy.ts). It writes this app's own settings only.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ location: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    const made = await setUpLocation(session, (await params).location);
    return NextResponse.json({ success: true, data: { made, floors: readFloors(session.organisation) } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof FloorError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    console.error("[locations] could not set the location up:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The location could not be set up." }, { status: 500 });
  }
}
