import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { floor4ImageUrl, LayoutError, readFloor4Layout, saveFloor4Layout } from "@/services/dashboard/floor4Layout";
import { pruneFloor4Mapping } from "@/services/dashboard/floor4Mapping";

const noStore = { headers: { "Cache-Control": "no-store" } };

/** GET /api/floor4/layout: the layout of the 4th floor and the address of its picture, for the signed-in user's organisation. */
export async function GET() {
  const session = await getFloorSession("view");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ success: true, data: { layout: readFloor4Layout(session.organisation), image: floor4ImageUrl(session.organisation) } }, noStore);
}

/**
 * PUT /api/floor4/layout { layout }: saves the lists of elements. The mapping of an element that
 * was taken away goes with it. It writes this app's own settings only; nothing is sent to a device.
 */
export async function PUT(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { layout?: unknown } | null;
    const layout = saveFloor4Layout(session, body?.layout);
    const mapping = pruneFloor4Mapping(session.organisation as string);
    return NextResponse.json({ success: true, data: { layout, mapping } }, noStore);
  } catch (e) {
    if (e instanceof LayoutError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    console.error("[floor4] could not save the layout:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The layout could not be saved." }, { status: 500 });
  }
}
