import { NextResponse } from "next/server";
import { getEditorSession } from "@/services/dashboard/floorScope";
import { clusterView } from "@/services/dashboard/clusterMembers";
import { floor4Options } from "@/services/dashboard/floor4Mapping";
import { IOsenseError } from "@/services/iosense";

/**
 * GET /api/floor4/cluster?id=<cluster id>: a cluster of the signed-in account (its name, how many devices it has, the
 * units of their readings and whether its energy meters count up), so EDIT can say which Operator Parameter and Cluster
 * Operator suit it. It is read from the account now; 404 when the account has no such cluster. Nothing is made or
 * changed in IOsense.
 */
export async function GET(request: Request) {
  const session = await getEditorSession();
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[\w-]{1,120}$/.test(id)) return NextResponse.json({ success: false, error: "Send the id of a cluster." }, { status: 400 });
  try {
    const { clusters } = await floor4Options(session.token);
    const data = await clusterView(session.token, id, clusters.find((c) => c.id === id)?.name);
    if (!data) return NextResponse.json({ success: false, error: "This cluster is not in your IOsense account." }, { status: 404 });
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    console.error("[clusters] could not read a cluster:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The cluster could not be read from IOsense." }, { status: 502 });
  }
}
