import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/auth/session";
import {
  IOsenseError,
  fetchInsightResults,
  fetchUserInsights,
  findUserDevices,
  getAutoDownSampledData,
  getDataByTimeRange,
  getLastDataPoints,
  getUserDetails,
  getWidgetData,
} from "@/services/iosense";

/**
 * Data API for client components: POST /api/iosense/{functionId} with a JSON body.
 * The IOsense token never leaves the server; the session cookie authorises the call.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
const HANDLERS: Record<string, (token: string, p: any) => Promise<unknown>> = {
  getUserDetails: (token) => getUserDetails(token),
  findUserDevices: (token, p) => findUserDevices(token, num(p.page, 1), num(p.limit, 10)),
  getLastDataPoints: (token, p) => getLastDataPoints(token, list(p.devices, "devices")),
  getDataByTimeRange: (token, p) =>
    getDataByTimeRange(
      token,
      text(p.devID, "devID"),
      text(p.sensor, "sensor"),
      num(p.sTime),
      num(p.eTime),
      p.calibration !== false,
    ),
  getAutoDownSampledData: (token, p) =>
    getAutoDownSampledData(token, list(p.devConfig, "devConfig")),
  getWidgetData: (token, p) => getWidgetData(token, p),
  fetchUserInsights: (token, p) => fetchUserInsights(token, num(p.page, 1), num(p.count, 100)),
  fetchInsightResults: (token, p) =>
    fetchInsightResults(token, text(p.insightID, "insightID"), p),
};
/* eslint-enable @typescript-eslint/no-explicit-any */

class BadRequest extends Error {}

function num(value: unknown, fallback?: number): number {
  const n = value === undefined || value === null || value === "" ? fallback : Number(value);
  if (n === undefined || !Number.isFinite(n)) throw new BadRequest("A numeric parameter is missing or invalid");
  return n;
}
function text(value: unknown, name: string): string {
  if (typeof value !== "string" || !value) throw new BadRequest(`"${name}" is required`);
  return value;
}
function list<T>(value: unknown, name: string): T[] {
  if (!Array.isArray(value)) throw new BadRequest(`"${name}" must be an array`);
  return value as T[];
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ functionId: string }> },
) {
  const { functionId } = await params;
  const handler = Object.hasOwn(HANDLERS, functionId) ? HANDLERS[functionId] : undefined;
  if (!handler) {
    return NextResponse.json({ success: false, error: `Unknown function "${functionId}"` }, { status: 404 });
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  }

  try {
    const body: unknown = await request.json().catch(() => ({}));
    const data = await handler(session.token, body && typeof body === "object" ? body : {});
    return NextResponse.json({ success: true, data });
  } catch (e) {
    if (e instanceof BadRequest) {
      return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    }
    if (e instanceof IOsenseError && e.isAuthError) {
      return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    }
    console.error(`[iosense] ${functionId} failed:`, (e as Error)?.message);
    return NextResponse.json(
      { success: false, error: (e as Error)?.message || "IOsense request failed" },
      { status: 502 },
    );
  }
}
