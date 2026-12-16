import { NextResponse } from "next/server";
import { ensureFloorModel } from "@/services/dashboard/floorModelStore";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { FLOOR4_IMAGE_MAX, LayoutError, readFloor4Image, resetFloor4Image, saveFloor4Image } from "@/services/dashboard/floor4Layout";

const signedOut = () => NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });

/** GET /api/floor4/image: the signed-in user's organisation's own picture of the 4th-floor plan. */
export async function GET() {
  const session = await getFloorSession("view");
  if (!session) return signedOut();
  const image = readFloor4Image(session.organisation);
  if (!image) return NextResponse.json({ success: false, error: "No image is saved." }, { status: 404 });
  return new NextResponse(new Uint8Array(image.bytes), {
    headers: {
      "Content-Type": image.type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // The picture is only ever drawn as an image. Opened on its own, nothing inside it can run.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
      "Content-Disposition": "inline",
    },
  });
}

/** POST /api/floor4/image (form field "file"): saves a PNG, JPG or SVG of at most 5 MB as the organisation's picture. */
export async function POST(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return signedOut();
  try {
    if (Number(request.headers.get("content-length") ?? 0) > FLOOR4_IMAGE_MAX + 64 * 1024) throw new LayoutError("The image is larger than 5 MB.");
    const form = await request.formData().catch(() => null);
    const sent = form?.get("file");
    if (!(sent instanceof Blob)) throw new LayoutError("Send the image as the form field “file”.");
    if (sent.size > FLOOR4_IMAGE_MAX) throw new LayoutError("The image is larger than 5 MB.");
    const image = saveFloor4Image(session, Buffer.from(await sent.arrayBuffer()));
    // An added floor's 3D model is read from the new picture too, in the background.
    ensureFloorModel(session.organisation);
    return NextResponse.json({ success: true, data: { image } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof LayoutError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    console.error("[floor4] could not save the layout image:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The image could not be saved." }, { status: 500 });
  }
}

/** DELETE /api/floor4/image: back to the first-drawn picture. */
export async function DELETE() {
  const session = await getFloorSession("delete");
  if (!session) return signedOut();
  try {
    resetFloor4Image(session);
    return NextResponse.json({ success: true, data: { image: null } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof LayoutError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    console.error("[floor4] could not reset the layout image:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The image could not be changed." }, { status: 500 });
  }
}
