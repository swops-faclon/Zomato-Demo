import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { ElementError, readElementImage, saveElementImage } from "@/services/dashboard/elementStore";
import { FLOOR4_IMAGE_MAX } from "@/services/dashboard/floor4Layout";

const bad = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });

/** GET /api/floor4/element-image?file=<name>: an image of this floor's elements in Image mode (its own floor's only). */
export async function GET(request: Request) {
  const session = await getFloorSession("view");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const image = readElementImage(session.organisation, new URL(request.url).searchParams.get("file") ?? "");
  if (!image) return NextResponse.json({ success: false, error: "No image is saved." }, { status: 404 });
  return new NextResponse(new Uint8Array(image.bytes), {
    headers: {
      "Content-Type": image.type,
      // An image never changes under its name, so a refresh of the page's values does not read it again.
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
      // The picture is only ever drawn as an image. Opened on its own, nothing inside it can run.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
      "Content-Disposition": "inline",
    },
  });
}

/**
 * POST /api/floor4/element-image?element=<id> (form field "file": a PNG, JPG or SVG of at most 5 MB): keeps an image for
 * the element's Image mode and gives its name. The element shows it once EDIT is saved with it.
 */
export async function POST(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    if (Number(request.headers.get("content-length") ?? 0) > FLOOR4_IMAGE_MAX + 64 * 1024) throw new ElementError("The image is larger than 5 MB.");
    const sent = (await request.formData().catch(() => null))?.get("file");
    if (!(sent instanceof Blob)) throw new ElementError("Send the image as the form field “file”.");
    if (sent.size > FLOOR4_IMAGE_MAX) throw new ElementError("The image is larger than 5 MB.");
    const file = saveElementImage(session, new URL(request.url).searchParams.get("element") ?? "", Buffer.from(await sent.arrayBuffer()));
    return NextResponse.json({ success: true, data: { file } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof ElementError) return bad(e.message, e.status);
    console.error("[elements] could not keep an image:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The image could not be saved." }, { status: 500 });
  }
}
