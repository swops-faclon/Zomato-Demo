import { NextResponse } from "next/server";
import { ensureFloorModel } from "@/services/dashboard/floorModelStore";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { DesignReadError, readDesign } from "@/services/dashboard/designReader";
import { dropFloorDesign, editFloorDesign, FLOOR4_IMAGE_MAX, floor4ImageUrl, LayoutError, planImageKind, readFloorDesign, saveFloorDesign } from "@/services/dashboard/floor4Layout";
import { pruneFloor4Mapping } from "@/services/dashboard/floor4Mapping";
import { floorOfKey } from "@/services/dashboard/floors";

const noStore = { headers: { "Cache-Control": "no-store" } };
const signedOut = () => NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
const failed = (e: unknown, what: string) => {
  if (e instanceof LayoutError || e instanceof DesignReadError) return NextResponse.json({ success: false, error: e.message }, { status: e instanceof LayoutError ? e.status : 400 });
  console.error(`[design] could not ${what}:`, (e as Error)?.message);
  return NextResponse.json({ success: false, error: `The design could not be ${what === "read the design" ? "read" : "saved"}.` }, { status: 500 });
};

/** GET /api/floors/<id>/design: the floor's design (null when its page is not drawn from one) and its picture. */
export async function GET() {
  const session = await getFloorSession("edit");
  if (!session) return signedOut();
  return NextResponse.json({ success: true, data: { design: readFloorDesign(session.organisation), image: floor4ImageUrl(session.organisation) } }, noStore);
}

/**
 * POST /api/floors/<id>/design (form field "file": a PNG, JPG or SVG of at most 5 MB): reads the picture of
 * the floor's dashboard design on this server and draws the floor's page from it (its cards, tiles, plan and
 * names on the plan). A card, tile or name that was there before keeps its mapping; the mapping of what is no
 * longer there goes. It writes this app's own settings only; nothing is sent to a device.
 */
export async function POST(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return signedOut();
  try {
    if (!floorOfKey(session.organisation)) throw new LayoutError("Only a floor that was added can be drawn from a design.");
    if (Number(request.headers.get("content-length") ?? 0) > FLOOR4_IMAGE_MAX + 64 * 1024) throw new LayoutError("The image is larger than 5 MB.");
    const form = await request.formData().catch(() => null);
    const sent = form?.get("file");
    if (!(sent instanceof Blob)) throw new LayoutError("Send the design as the form field “file”.");
    if (sent.size > FLOOR4_IMAGE_MAX) throw new LayoutError("The image is larger than 5 MB.");
    const bytes = Buffer.from(await sent.arrayBuffer());
    const kind = planImageKind(bytes);
    if (!kind) throw new LayoutError("Use a PNG, JPG or SVG image.");
    const { design, plan } = await readDesign(bytes, kind.ext === "svg", readFloorDesign(session.organisation));
    const layout = saveFloorDesign(session, design, plan ?? bytes);
    const mapping = pruneFloor4Mapping(session.organisation as string);
    // The 3D model of the floor is read from the new picture too, in the background.
    ensureFloorModel(session.organisation);
    return NextResponse.json({ success: true, data: { layout, image: floor4ImageUrl(session.organisation), mapping } }, noStore);
  } catch (e) {
    return failed(e, "read the design");
  }
}

/**
 * PUT /api/floors/<id>/design { sections: [{ id, title, kind, items: [{ id, label }] }], areas: [{ id, name }] }:
 * the names and kinds as the user checked them; a card, tile or name left out is taken away, with its mapping.
 */
export async function PUT(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return signedOut();
  try {
    const layout = editFloorDesign(session, await request.json().catch(() => null));
    const mapping = pruneFloor4Mapping(session.organisation as string);
    return NextResponse.json({ success: true, data: { layout, mapping } }, noStore);
  } catch (e) {
    return failed(e, "save the design");
  }
}

/**
 * DELETE /api/floors/<id>/design: build the floor by hand. Its page is no longer drawn from the design; the
 * picture stays as its floor plan, and its zones and equipment are added with EDIT FLOOR LAYOUT and EDIT LAYOUT.
 * The mapping of the design's elements goes with it.
 */
export async function DELETE() {
  const session = await getFloorSession("delete");
  if (!session) return signedOut();
  try {
    const layout = dropFloorDesign(session);
    const mapping = pruneFloor4Mapping(session.organisation as string);
    return NextResponse.json({ success: true, data: { layout, mapping } }, noStore);
  } catch (e) {
    return failed(e, "save the design");
  }
}
