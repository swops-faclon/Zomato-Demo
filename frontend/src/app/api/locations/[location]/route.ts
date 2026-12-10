import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { readLocationFloors } from "@/services/dashboard/floorStore";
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
