import { NextResponse } from "next/server";
import { getFloor5Session } from "@/services/dashboard/floorScope";
import { Floor5LayoutError, floor5View, saveFloor5Layout } from "@/services/dashboard/floor5Store";

const noStore = { headers: { "Cache-Control": "no-store" } };

/** GET /api/floor5/layout: the lists of the 5th floor's cards, for the signed-in user's organisation. */
export async function GET() {
  const session = await getFloor5Session("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const { lists, ownLists } = floor5View(session.organisation);
  return NextResponse.json({ success: true, data: { lists, ownLists } }, noStore);
}

/** PUT /api/floor5/layout { layout }: saves the lists. It writes this app's own settings only; nothing is sent to a device. */
export async function PUT(request: Request) {
  const session = await getFloor5Session("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { layout?: unknown } | null;
    const { lists, ownLists } = saveFloor5Layout(session, body?.layout);
    return NextResponse.json({ success: true, data: { lists, ownLists } }, noStore);
  } catch (e) {
    if (e instanceof Floor5LayoutError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    console.error("[floor5] could not save the layout:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The layout could not be saved." }, { status: 502 });
  }
}
