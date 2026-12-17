import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { master } from "@/security/adminApi";
import { readLocationFloors } from "@/services/dashboard/floorStore";
import { deleteLocation } from "@/services/dashboard/locationRemoval";
import { editLocation, LocationError } from "@/services/dashboard/locationStore";
import { LOCATION_IMAGE_MAX } from "@/services/dashboard/locations";
import { imageOf, onlyMaster } from "../form";

/**
 * PATCH /api/locations/<id> (form fields "name", "storeys", and the file "image" for a new picture
 * or "removeImage" = 1 to take the picture away): changes a location. Its address, floors and
 * grants stay. The master user's only. It writes this app's own settings only.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ location: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const refused = await onlyMaster();
  if (refused) return refused;
  try {
    if (Number(request.headers.get("content-length") ?? 0) > LOCATION_IMAGE_MAX + 64 * 1024) throw new LocationError("The image is larger than 5 MB.");
    const form = await request.formData().catch(() => null);
    if (!form) throw new LocationError("Send the location as a form with its name and its number of floors.");
    const id = (await params).location;
    const location = editLocation(session, id, { name: form.get("name"), storeys: form.get("storeys"), removeImage: form.get("removeImage") }, await imageOf(form), readLocationFloors(session.organisation, id));
    return NextResponse.json({ success: true, data: { location } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof LocationError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    console.error("[locations] could not change the location:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The location could not be changed." }, { status: 500 });
  }
}

/**
 * DELETE /api/locations/<id>: deletes a location for good, with its floors, dashboards, pictures and the access given
 * to it (locationRemoval.ts). The master user's only. It changes this app's own settings only. A location that is not
 * in the list (deleted already) gives 404.
 */
export async function DELETE(_request: Request, { params }: { params: Promise<{ location: string }> }) {
  if (!(await getSession())) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  // The master user, in their own organisation only.
  const who = await master();
  if (who instanceof NextResponse) return who;
  try {
    const id = (await params).location;
    deleteLocation(who, id);
    return NextResponse.json({ success: true, data: { deleted: id } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof LocationError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    console.error("[locations] could not delete the location:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The location could not be deleted completely. Try again." }, { status: 500 });
  }
}
