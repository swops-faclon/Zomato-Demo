import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { forgetLocationAccess } from "@/security/subUsers";
import { viewerOf } from "@/security/viewer";
import { locationsOverview } from "@/services/dashboard/locationOverview";
import { addLocation, LocationError } from "@/services/dashboard/locationStore";
import { LOCATION_IMAGE_MAX } from "@/services/dashboard/locations";
import { imageOf, onlyMaster } from "./form";

const noStore = { headers: { "Cache-Control": "no-store" } };

/** GET /api/locations: the locations and floors the person may see, with the counts saved for each floor. No device id and no reading. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const store = await cookies();
  return NextResponse.json({ success: true, data: { locations: locationsOverview(session.organisation, viewerOf((name) => store.get(name)?.value)) } }, noStore);
}

/**
 * POST /api/locations (form fields "name", "storeys" and, when there is one, the file "image"): adds a
 * location with its number of floors and its picture. The master user's only. It writes this
 * app's own settings only; nothing is sent to IOsense.
 */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const refused = await onlyMaster();
  if (refused) return refused;
  try {
    if (Number(request.headers.get("content-length") ?? 0) > LOCATION_IMAGE_MAX + 64 * 1024) throw new LocationError("The image is larger than 5 MB.");
    const form = await request.formData().catch(() => null);
    if (!form) throw new LocationError("Send the location as a form with its name and its number of floors.");
    const location = addLocation(session, { name: form.get("name"), storeys: form.get("storeys") }, await imageOf(form));
    // It starts with nobody's access, also when its address was a deleted location's (an Administration page left open can have saved that one again).
    if (session.organisation) forgetLocationAccess(session.organisation, location.id);
    return NextResponse.json({ success: true, data: { location } }, noStore);
  } catch (e) {
    if (e instanceof LocationError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    console.error("[locations] could not add the location:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The location could not be added." }, { status: 500 });
  }
}
