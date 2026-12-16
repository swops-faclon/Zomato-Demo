import { NextResponse } from "next/server";
import { floor5ConfigFor } from "@/services/dashboard/floor5Store";
import { getFloor5Session } from "@/services/dashboard/floorScope";
import { getDashboardData, PeriodError } from "@/services/dashboard/data";
import { IOsenseError } from "@/services/iosense";

/**
 * Live dashboard values for the browser's periodic refresh.
 * Optional ?start=<epoch ms>&end=<epoch ms> sets the period of the
 * consumption figures; without them it is the current month.
 */
export async function GET(request: Request) {
  const session = await getFloor5Session("view");
  if (!session) {
    return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const start = params.get("start");
  const end = params.get("end");
  if ((start === null) !== (end === null)) {
    return NextResponse.json({ success: false, error: "Send both start and end, or neither." }, { status: 400 });
  }
  // Number("") is 0, so an empty value must be refused before converting.
  const period = start && end ? { startTime: Number(start), endTime: Number(end) } : undefined;
  if (start !== null && !period) {
    return NextResponse.json({ success: false, error: "Enter a valid start and end." }, { status: 400 });
  }
  try {
    const data = await getDashboardData(session.token, period, floor5ConfigFor(session.organisation));
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PeriodError) {
      return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    }
    if (e instanceof IOsenseError && e.isAuthError) {
      return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    }
    console.error("[dashboard] failed:", (e as Error)?.message);
    return NextResponse.json(
      { success: false, error: (e as Error)?.message || "IOsense request failed" },
      { status: 502 },
    );
  }
}
