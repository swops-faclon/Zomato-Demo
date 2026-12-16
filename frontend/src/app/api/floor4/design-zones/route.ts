import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { DesignReadError, readPlanZones } from "@/services/dashboard/designReader";
import { LayoutError, readFloor4Image, readFloorDesign, saveDesignZones } from "@/services/dashboard/floor4Layout";
import { pruneFloor4Mapping } from "@/services/dashboard/floor4Mapping";

const noStore = { headers: { "Cache-Control": "no-store" } };
const signedOut = () => NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
const failed = (e: unknown, what: string) => {
  if (e instanceof LayoutError || e instanceof DesignReadError) return NextResponse.json({ success: false, error: e.message }, { status: e instanceof LayoutError ? e.status : 400 });
  console.error(`[design-zones] could not ${what}:`, (e as Error)?.message);
  return NextResponse.json({ success: false, error: `The zones could not be ${what === "read" ? "read from the picture" : "saved"}.` }, { status: 500 });
};

/**
 * POST /api/floors/<id>/design-zones: reads the zones of the floor's own picture on this server (each coloured
 * zone, its name and the boxes drawn in it for its temperature and humidity) and returns them for the user to
 * check. Nothing is saved. A zone with the name of one the floor has keeps its id.
 */
export async function POST() {
  const session = await getFloorSession("edit");
  if (!session) return signedOut();
  try {
    const design = readFloorDesign(session.organisation);
    if (!design) throw new LayoutError("This floor is not drawn from a design. Upload a design first.");
    if (!design.plan) throw new LayoutError("The design of this floor has no floor plan to read zones from.");
    const picture = readFloor4Image(session.organisation);
    if (!picture) throw new LayoutError("This floor has no picture of its plan. Upload the design again.");
    const { areas, notes } = await readPlanZones(picture.bytes, picture.type === "image/svg+xml", design.plan, design.areas);
    return NextResponse.json({ success: true, data: { areas, notes } }, noStore);
  } catch (e) {
    return failed(e, "read");
  }
}

/**
 * PUT /api/floors/<id>/design-zones { areas: [{ id, name, box, zone, slots, showName }] }: the zones of the plan as
 * the user drew them. A zone left out is taken away, with its mapping; the design's cards do not change.
 */
export async function PUT(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return signedOut();
  try {
    const layout = saveDesignZones(session, await request.json().catch(() => null));
    const mapping = pruneFloor4Mapping(session.organisation as string);
    return NextResponse.json({ success: true, data: { layout, mapping } }, noStore);
  } catch (e) {
    return failed(e, "save");
  }
}
