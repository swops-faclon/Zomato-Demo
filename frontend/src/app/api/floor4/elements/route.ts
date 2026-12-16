import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { ElementError, elementSettingsView, saveElementSettings } from "@/services/dashboard/elementStore";
import { mixedUnits } from "@/services/dashboard/operations";
import { IOsenseError } from "@/services/iosense";

const noStore = { headers: { "Cache-Control": "no-store" } };

/**
 * GET /api/floor4/elements: the settings of the floor's elements (Connect to Global Time Picker, own time period,
 * Cluster Operator, Configure Pop-up) and the duration the floor's time picker opens with.
 */
export async function GET() {
  const session = await getFloorSession("view");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  return NextResponse.json({ success: true, data: elementSettingsView(session.organisation) }, noStore);
}

/**
 * PUT /api/floor4/elements { elements: { [element id]: { global, period, operator, popup } } }: saves them. A Cluster
 * Operator whose inputs have different units is refused (they are never combined). This app's own settings only:
 * nothing is sent to a device, and the device / sensor mapping is not changed.
 */
export async function PUT(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { elements?: Record<string, { operator?: { inputs?: { devID: string; sensor: string }[] } | null }> } | null;
    const sent = body?.elements;
    if (sent && typeof sent === "object") {
      for (const [id, s] of Object.entries(sent)) {
        const inputs = Array.isArray(s?.operator?.inputs) ? s.operator.inputs.filter((x) => typeof x?.devID === "string" && typeof x?.sensor === "string") : [];
        const mixed = inputs.length > 1 ? await mixedUnits(session.token, inputs) : [];
        if (mixed.length) throw new ElementError(`The inputs of ${id} have different units (${mixed.join(", ")}): pick inputs of one kind (do not combine temperature, power, energy or other readings).`);
      }
    }
    saveElementSettings(session, sent);
    return NextResponse.json({ success: true, data: elementSettingsView(session.organisation) }, noStore);
  } catch (e) {
    if (e instanceof ElementError) return NextResponse.json({ success: false, error: e.message }, { status: e.status });
    if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
    console.error("[elements] could not save the settings:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The settings could not be saved." }, { status: 502 });
  }
}
