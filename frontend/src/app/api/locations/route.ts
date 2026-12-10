import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { viewerOf } from "@/security/viewer";
import { locationsOverview } from "@/services/dashboard/locationOverview";

/** GET /api/locations: the locations and floors the person may see, with the counts saved for each floor. No device id and no reading. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const store = await cookies();
  return NextResponse.json({ success: true, data: { locations: locationsOverview(session.organisation, viewerOf((name) => store.get(name)?.value)) } }, { headers: { "Cache-Control": "no-store" } });
}
