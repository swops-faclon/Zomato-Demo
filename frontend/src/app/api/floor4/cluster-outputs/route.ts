import { NextResponse } from "next/server";
import { clusterOutputs } from "@/services/dashboard/clusterFigures";
import { CLUSTER_PARAMETERS_MAX, isClusterOperator, isOwnPreset, isParameterOperator, PARAMETER_NAME_MAX } from "@/services/dashboard/elementConfig";
import { elementPeriod, showsEnergy } from "@/services/dashboard/elementValues";
import { floor4Widgets } from "@/services/dashboard/floor4";
import { readFloor4Layout } from "@/services/dashboard/floor4Layout";
import { floor4Options } from "@/services/dashboard/floor4Mapping";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { periodProblem } from "@/services/dashboard/period";
import { IOsenseError } from "@/services/iosense";

/**
 * GET /api/floors/<id>/cluster-outputs?element=&cluster=&parameter=<Parameter Operator>&operator=<Cluster Operator>&name=…
 * with start= and end= (the period picked on the page: the element follows the Global Time Picker) or period= (its own):
 * what an element would show of a cluster of the signed-in account, before it is saved: the output of each picked
 * parameter (name=, one for each) of each device, by name, and the final output. The same calculation as the page's
 * own card. Nothing is saved here, and nothing is made or changed in IOsense.
 */
export async function GET(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  const bad = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });
  const q = new URL(request.url).searchParams;
  const widget = floor4Widgets(readFloor4Layout(session.organisation)).find((w) => w.id === q.get("element"));
  if (!widget) return bad("This element is not on this floor's page.", 404);
  const id = q.get("cluster") ?? "";
  const [parameter, operation] = [q.get("parameter"), q.get("operator")];
  const names = [...new Set(q.getAll("name"))];
  if (!/^[\w-]{1,120}$/.test(id)) return bad("Send the id of a cluster.");
  if (!isParameterOperator(parameter) || !isClusterOperator(operation) || operation === "instant" || operation === "consumption") return bad("Send a Parameter Operator and a Cluster Operator.");
  if (!names.length || names.length > CLUSTER_PARAMETERS_MAX || names.some((n) => !n || n.length > PARAMETER_NAME_MAX)) return bad("Send the parameters of the cluster.");
  const now = Date.now();
  const own = q.get("period");
  if (own !== null && !isOwnPreset(own)) return bad("Pick the time period of the element from the list.");
  const period = own !== null ? elementPeriod({ global: false, period: own }, { startTime: 0, endTime: 0 }, now) : { startTime: Number(q.get("start")), endTime: Number(q.get("end")) };
  const problem = periodProblem(period, now);
  if (problem) return bad(problem);
  try {
    const name = (await floor4Options(session.token)).clusters.find((c) => c.id === id)?.name;
    if (name === undefined) return bad("This cluster is not in your IOsense account.", 404);
    const data = await clusterOutputs(session.token, { clusterID: id, name, parameter, parameters: names, energy: showsEnergy(widget) }, operation, period, now);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof IOsenseError && e.isAuthError) return bad("Session expired", 401);
    console.error("[clusters] could not work out the outputs:", (e as Error)?.message);
    return bad("The outputs could not be read from IOsense.", 502);
  }
}
