import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { findFloor } from "@/services/dashboard/floorStore";
import { inFloor } from "@/services/dashboard/floorScope";
import * as ahuTrend from "../../../floor4/ahu-trend/route";
import * as cluster from "../../../floor4/cluster/route";
import * as clusterOutputs from "../../../floor4/cluster-outputs/route";
import * as energyTrend from "../../../floor4/energy-trend/route";
import * as design from "../../../floor4/design/route";
import * as designZones from "../../../floor4/design-zones/route";
import * as detect from "../../../floor4/detect/route";
import * as elementImage from "../../../floor4/element-image/route";
import * as elementPopup from "../../../floor4/element-popup/route";
import * as elements from "../../../floor4/elements/route";
import * as equipment from "../../../floor4/equipment/route";
import * as image from "../../../floor4/image/route";
import * as layout from "../../../floor4/layout/route";
import * as mapping from "../../../floor4/mapping/route";
import * as model from "../../../floor4/model/route";
import * as options from "../../../floor4/options/route";
import * as places from "../../../floor4/places/route";
import * as plan from "../../../floor4/plan/route";
import * as template from "../../../floor4/template/route";
import * as trend from "../../../floor4/trend/route";
import * as values from "../../../floor4/values/route";
import * as yogaOffHistory from "../../../floor4/yoga-off-history/route";
import * as zoneTrend from "../../../floor4/zone-trend/route";

/**
 * /api/floors/<id>/<what>: an added floor's data. Every added floor has the 4th floor's functions,
 * so each address runs the 4th floor's own handler of the same name, inside the floor's scope:
 * what it reads and saves is that floor's and no other's. A function added to the 4th floor's
 * routes is given to every added floor by one line here.
 */
type Handler = (request: Request) => Promise<Response>;
const ROUTES: Record<string, Partial<Record<"GET" | "PUT" | "POST" | "DELETE", Handler>>> = {
  "ahu-trend": ahuTrend,
  cluster,
  "cluster-outputs": clusterOutputs,
  "energy-trend": energyTrend,
  design,
  "design-zones": designZones,
  detect,
  "element-image": elementImage,
  "element-popup": elementPopup,
  elements,
  equipment,
  image,
  layout,
  mapping,
  model,
  options,
  places,
  plan,
  template,
  trend,
  values,
  "yoga-off-history": yogaOffHistory,
  "zone-trend": zoneTrend,
};
type Context = { params: Promise<{ floor: string; path: string[] }> };

async function run(method: "GET" | "PUT" | "POST" | "DELETE", request: Request, { params }: Context): Promise<Response> {
  const { floor: id, path } = await params;
  const handler = path.length === 1 ? ROUTES[path[0]]?.[method] : undefined;
  if (!handler) return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  // Only a floor of the signed-in user's own organisation.
  if (!findFloor(session.organisation, id)) return NextResponse.json({ success: false, error: "This floor is not in your list of floors." }, { status: 404 });
  return inFloor(id, () => handler(request));
}

export const GET = (request: Request, context: Context) => run("GET", request, context);
export const PUT = (request: Request, context: Context) => run("PUT", request, context);
export const POST = (request: Request, context: Context) => run("POST", request, context);
export const DELETE = (request: Request, context: Context) => run("DELETE", request, context);
