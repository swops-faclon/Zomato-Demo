import { NextResponse } from "next/server";
import { getFloorSession } from "@/services/dashboard/floorScope";
import { PeriodError } from "@/services/dashboard/data";
import { deletePopup, ElementError, readPopupImage, savePopupAreas, savePopupImage } from "@/services/dashboard/elementStore";
import { getPopupValues } from "@/services/dashboard/elementValues";
import { FLOOR4_IMAGE_MAX, planImageKind } from "@/services/dashboard/floor4Layout";
import { floor4Options } from "@/services/dashboard/floor4Mapping";
import { mixedUnits } from "@/services/dashboard/operations";
import { readPopupLayout } from "@/services/dashboard/popupReader";
import { IOsenseError } from "@/services/iosense";

const noStore = { headers: { "Cache-Control": "no-store" } };
const signedOut = () => NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
const bad = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });
const elementOf = (request: Request) => new URL(request.url).searchParams.get("element") ?? "";

function failed(e: unknown, what: string) {
  if (e instanceof ElementError) return bad(e.message, e.status);
  if (e instanceof PeriodError) return bad(e.message);
  if (e instanceof IOsenseError && e.isAuthError) return NextResponse.json({ success: false, error: "Session expired" }, { status: 401 });
  console.error(`[elements] ${what}:`, (e as Error)?.message);
  return NextResponse.json({ success: false, error: `The pop-up ${what === "values" ? "values could not be read from IOsense" : "could not be saved"}.` }, { status: 502 });
}

/**
 * GET /api/floor4/element-popup?element=<id>&image=1: the layout image of the element's pop-up.
 * GET /api/floor4/element-popup?element=<id>&start=<ms>&end=<ms>: the figure of each area of the pop-up, over the period
 * the element reads (the picked one when it is connected to the Global Time Picker, else its own).
 */
export async function GET(request: Request) {
  const session = await getFloorSession("view");
  if (!session) return signedOut();
  const params = new URL(request.url).searchParams;
  const element = elementOf(request);
  if (params.get("image")) {
    const image = readPopupImage(session.organisation, element);
    if (!image) return NextResponse.json({ success: false, error: "No image is saved." }, { status: 404 });
    return new NextResponse(new Uint8Array(image.bytes), {
      headers: {
        "Content-Type": image.type,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        // The picture is only ever drawn as an image. Opened on its own, nothing inside it can run.
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
        "Content-Disposition": "inline",
      },
    });
  }
  const start = Number(params.get("start"));
  const end = Number(params.get("end"));
  if (!params.get("start") || !params.get("end") || !Number.isFinite(start) || !Number.isFinite(end)) return bad("Send both start and end.");
  try {
    const data = await getPopupValues(session, element, { startTime: start, endTime: end });
    if (!data) return NextResponse.json({ success: false, error: "This element has no pop-up." }, { status: 404 });
    return NextResponse.json({ success: true, data }, noStore);
  } catch (e) {
    return failed(e, "values");
  }
}

/**
 * POST /api/floor4/element-popup?element=<id> (form field "file": a PNG, JPG or SVG of at most 5 MB): saves it as the
 * element's pop-up layout image, reads its cards, tiles and names on this server, and gives them as the pop-up's areas
 * (in place of the earlier image's). Configure Pop-up is on.
 */
export async function POST(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return signedOut();
  try {
    if (Number(request.headers.get("content-length") ?? 0) > FLOOR4_IMAGE_MAX + 64 * 1024) throw new ElementError("The image is larger than 5 MB.");
    const form = await request.formData().catch(() => null);
    const sent = form?.get("file");
    if (!(sent instanceof Blob)) throw new ElementError("Send the image as the form field “file”.");
    if (sent.size > FLOOR4_IMAGE_MAX) throw new ElementError("The image is larger than 5 MB.");
    const bytes = Buffer.from(await sent.arrayBuffer());
    const kind = planImageKind(bytes);
    if (!kind) throw new ElementError("Use a PNG, JPG or SVG image.");
    const { size, areas, notes } = await readPopupLayout(bytes, kind.ext === "svg");
    const popup = savePopupImage(session, elementOf(request), bytes, size, areas);
    return NextResponse.json({ success: true, data: { popup, notes } }, noStore);
  } catch (e) {
    return failed(e, "image");
  }
}

/**
 * PUT /api/floor4/element-popup { element, areas }: saves the areas of the element's pop-up and what each shows: inputs
 * worked out by an operation, a cluster of the account worked out by its two operators, or an image.
 */
export async function PUT(request: Request) {
  const session = await getFloorSession("edit");
  if (!session) return signedOut();
  try {
    const body = (await request.json().catch(() => null)) as { element?: unknown; areas?: unknown } | null;
    if (typeof body?.element !== "string") throw new ElementError("Send the element of the pop-up.");
    if (Array.isArray(body.areas)) {
      for (const a of body.areas as { label?: string; operator?: { inputs?: { devID: string; sensor: string }[] } | null }[]) {
        const inputs = Array.isArray(a?.operator?.inputs) ? a.operator.inputs.filter((x) => typeof x?.devID === "string" && typeof x?.sensor === "string") : [];
        const mixed = inputs.length > 1 ? await mixedUnits(session.token, inputs) : [];
        if (mixed.length) throw new ElementError(`The inputs of “${a?.label ?? "an area"}” have different units (${mixed.join(", ")}): pick inputs of one kind.`);
      }
    }
    // The account's clusters are asked for only when an area shows one.
    const some = Array.isArray(body.areas) && body.areas.some((a: { cluster?: unknown } | null) => !!a?.cluster);
    const clusters = some ? (await floor4Options(session.token)).clusters : [];
    const popup = savePopupAreas(session, body.element, body.areas, new Map(clusters.map((c) => [c.id, c.name.trim()])));
    return NextResponse.json({ success: true, data: { popup } }, noStore);
  } catch (e) {
    return failed(e, "areas");
  }
}

/** DELETE /api/floor4/element-popup?element=<id>: takes the element's pop-up away; a press on it works as before. */
export async function DELETE(request: Request) {
  const session = await getFloorSession("delete");
  if (!session) return signedOut();
  try {
    deletePopup(session, elementOf(request));
    return NextResponse.json({ success: true, data: null }, noStore);
  } catch (e) {
    return failed(e, "image");
  }
}
