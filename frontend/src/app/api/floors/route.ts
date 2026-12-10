import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { FLOOR4_IMAGE_MAX } from "@/services/dashboard/floor4Layout";
import { can, viewerOf } from "@/security/viewer";
import { createFloor, FloorError, readFloors } from "@/services/dashboard/floorStore";
import { locationOf } from "@/services/dashboard/locations";

const noStore = { headers: { "Cache-Control": "no-store" } };
const signedOut = () => NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });

/**
 * GET /api/floors: the floors the signed-in user's organisation added, in every location, from the
 * lowest level up. A sub-user gets the floors they may see, and no other.
 */
export async function GET() {
  const session = await getSession();
  if (!session) return signedOut();
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  return NextResponse.json({ success: true, data: { floors: readFloors(session.organisation).filter((f) => can(viewer, locationOf(f), f.id, "view")) } }, noStore);
}

/**
 * POST /api/floors (form fields "name", "number", "location" (left out: Gurgaon) and the file "image"): adds a floor with the
 * picture of its plan. It writes this app's own settings only; nothing is sent to a device.
 */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return signedOut();
  try {
    if (Number(request.headers.get("content-length") ?? 0) > FLOOR4_IMAGE_MAX + 64 * 1024) throw new FloorError("The image is larger than 5 MB.");
    const form = await request.formData().catch(() => null);
    if (!form) throw new FloorError("Send the floor as a form with its name, its level and its picture.");
    const sent = form.get("image");
    if (sent instanceof Blob && sent.size > FLOOR4_IMAGE_MAX) throw new FloorError("The image is larger than 5 MB.");
    const floor = await createFloor(session, { name: form.get("name"), number: form.get("number"), location: form.get("location") }, sent instanceof Blob ? Buffer.from(await sent.arrayBuffer()) : null);
    return NextResponse.json({ success: true, data: { floor, floors: readFloors(session.organisation) } }, noStore);
  } catch (e) {
    if (e instanceof FloorError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    console.error("[floors] could not add the floor:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The floor could not be added." }, { status: 500 });
  }
}
