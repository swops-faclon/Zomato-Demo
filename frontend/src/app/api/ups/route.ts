import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { getUpsDetail, upsUnit } from "@/services/dashboard/upsData";
import { IOsenseError } from "@/services/iosense";

/**
 * Live readings of one UPS's page, for the browser's periodic refresh.
 * GET /api/ups?unit=<id> (ups-1 … ups-4). Read only.
 */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  }
  const unit = new URL(request.url).searchParams.get("unit") ?? "";
  if (!upsUnit(unit)) {
    return NextResponse.json({ success: false, error: "Unknown unit." }, { status: 400 });
  }
  try {
    const data = await getUpsDetail(session.token, unit);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof IOsenseError && e.isAuthError) {
      return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    }
    console.error("[ups] failed:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: (e as Error)?.message || "IOsense request failed" }, { status: 502 });
  }
}
