import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { can, locationOfAddedFloor, viewerOf } from "@/security/viewer";
import { FLOOR4_IMAGE_MAX, planImageKind } from "@/services/dashboard/floor4Layout";
import { addFloorPicture, changeFloorModel, floorModelLines, floorModelView, ModelError, readFloorModelAgain } from "@/services/dashboard/floorModelStore";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { floorOfKey } from "@/services/dashboard/floors";
import { HOME_LOCATION } from "@/services/dashboard/locations";

/** The picture of a large plan takes a while to read. */
export const maxDuration = 300;

const signedOut = () => NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
const failed = (e: unknown, what: string) => {
  if (e instanceof ModelError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
  console.error(`[floor-model] could not ${what}:`, (e as Error)?.message);
  return NextResponse.json({ success: false, error: `The 3D model could not be ${what === "read" ? "read" : "saved"}.` }, { status: 500 });
};

/** Who is asking, and whether they may edit this floor (the same grants as the rest of the floor's page). */
async function person(key: string | undefined) {
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  const floor = floorOfKey(key);
  const location = floor && key ? locationOfAddedFloor(key.slice(0, key.length - floor.length - "::floor:".length), floor) : HOME_LOCATION;
  return { name: viewer && "name" in viewer ? viewer.name : "", mayEdit: location !== null && can(viewer, location, floor ?? "4", "edit") };
}
const view = async (key: string | undefined) => NextResponse.json({ success: true, data: floorModelView(key, (await person(key)).mayEdit) }, { headers: { "Cache-Control": "no-store" } });

/**
 * GET /api/floor4/model (and /api/floors/<id>/model): the floor's 3D model, read from its own picture. The draft, what
 * the reading asks to check and the history are given only to someone who may edit the floor.
 * GET …/model?tag=<tag of the last answer>: only { unchanged: true } when nothing of it changed.
 * GET …/model?lines=<time>: the lines of the plan, as a picture.
 */
export async function GET(request: Request) {
  const session = await getFloorSession("view");
  if (!session) return signedOut();
  if (new URL(request.url).searchParams.has("lines")) {
    const png = floorModelLines(session.organisation);
    if (!png) return NextResponse.json({ success: false, error: "No model is saved." }, { status: 404 });
    return new NextResponse(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
  }
  const tag = new URL(request.url).searchParams.get("tag");
  const data = floorModelView(session.organisation, (await person(session.organisation)).mayEdit);
  return NextResponse.json({ success: true, data: tag && tag === data.tag ? { unchanged: true } : data }, { headers: { "Cache-Control": "no-store" } });
}

/** POST …/model: reads the floor's picture again. With the form field "file": reads another picture of the same floor and adds to the draft what it shows. */
export async function POST(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return signedOut();
  try {
    if (!(request.headers.get("content-type") ?? "").startsWith("multipart/form-data")) await readFloorModelAgain(session);
    else {
      if (Number(request.headers.get("content-length") ?? 0) > FLOOR4_IMAGE_MAX + 64 * 1024) throw new ModelError("The image is larger than 5 MB.");
      const sent = (await request.formData().catch(() => null))?.get("file");
      if (!(sent instanceof Blob)) throw new ModelError("Send the image as the form field “file”.");
      if (sent.size > FLOOR4_IMAGE_MAX) throw new ModelError("The image is larger than 5 MB.");
      const bytes = Buffer.from(await sent.arrayBuffer());
      const kind = planImageKind(bytes);
      if (!kind) throw new ModelError("Use a PNG, JPG or SVG image.");
      await addFloorPicture(session, bytes, kind.ext === "svg");
    }
    return view(session.organisation);
  } catch (e) {
    return failed(e, "read");
  }
}

/** PUT …/model { action: "draft" | "publish" | "restore" | "discard", model?, version?, stamp }: what an administrator does with the model. Geometry and places only: no device, sensor or mapping is read or changed. */
export async function PUT(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return signedOut();
  try {
    changeFloorModel(session, await request.json().catch(() => null), (await person(session.organisation)).name);
    return view(session.organisation);
  } catch (e) {
    return failed(e, "save");
  }
}
