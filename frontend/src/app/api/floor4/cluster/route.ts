import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { clusterView } from "@/services/dashboard/clusterMembers";
import { floor4Options } from "@/services/dashboard/floor4Mapping";
import { IOsenseError } from "@/services/iosense";

/**
 * GET /api/floor4/cluster?id=<cluster id>: a cluster of the signed-in account with its parameters (the sensors of its
 * members, with their names, units and how many devices have them), for the Operator Parameter of EDIT. It is read from
 * the account now; 404 when the account has no such cluster. Nothing is made or changed in IOsense.
 */
export async function GET(request: Request) {
  const session = await getFloorSession();
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[\w-]{1,120}$/.test(id)) return NextResponse.json({ success: false, error: "Send the id of a cluster." }, { status: 400 });
  try {
    const options = await floor4Options(session.token);
    const names = new Map(options.devices.map((d) => [d.devID, new Map(d.sensors.map((s) => [s.sensorId, s.sensorName]))]));
    const data = await clusterView(session.token, id, options.clusters.find((c) => c.id === id)?.name, (devID, sensor) => names.get(devID)?.get(sensor));
    if (!data) return NextResponse.json({ success: false, error: "This cluster is not in your IOsense account." }, { status: 404 });
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    console.error("[clusters] could not read a cluster:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The cluster could not be read from IOsense." }, { status: 502 });
  }
}
