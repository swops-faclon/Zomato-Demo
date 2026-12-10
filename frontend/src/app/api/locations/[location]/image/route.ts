import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { seesAny, viewerOf } from "@/security/viewer";
import { readLocationImage } from "@/services/dashboard/locationStore";

/** GET /api/locations/<id>/image: the location's picture, for a person who may see the location. */
export async function GET(_request: Request, { params }: { params: Promise<{ location: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const id = (await params).location;
  const store = await cookies();
  if (!seesAny(viewerOf((name) => store.get(name)?.value), id)) return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  const image = readLocationImage(session.organisation, id);
  if (!image) return NextResponse.json({ success: false, error: "This location has no picture." }, { status: 404 });
  // The address carries the time the picture was saved (?v=), so the browser may keep it.
  return new NextResponse(new Uint8Array(image.bytes), { headers: { "Content-Type": image.type, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
}
