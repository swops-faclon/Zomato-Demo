import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { findFloor, FloorError, readFloors, removeFloor, renameFloor } from "@/services/dashboard/floorStore";

const noStore = { headers: { "Cache-Control": "no-store" } };
const signedOut = () => NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
const unknown = () => NextResponse.json({ success: false, error: "This floor is not in your list of floors." }, { status: 404 });
type Context = { params: Promise<{ floor: string }> };

/** GET /api/floors/<id>: one added floor of the signed-in user's organisation. */
export async function GET(_request: Request, { params }: Context) {
  const session = await getSession();
  if (!session) return signedOut();
  const floor = findFloor(session.organisation, (await params).floor);
  return floor ? NextResponse.json({ success: true, data: { floor } }, noStore) : unknown();
}

/** PATCH /api/floors/<id> { name }: gives the floor another name. */
export async function PATCH(request: Request, { params }: Context) {
  const session = await getSession();
  if (!session) return signedOut();
  const { floor: id } = await params;
  if (!findFloor(session.organisation, id)) return unknown();
  try {
    const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
    const floor = renameFloor(session, id, body?.name);
    return NextResponse.json({ success: true, data: { floor, floors: readFloors(session.organisation) } }, noStore);
  } catch (e) {
    if (e instanceof FloorError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    console.error("[floors] could not rename the floor:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The floor could not be changed." }, { status: 500 });
  }
}

/** DELETE /api/floors/<id>: takes the floor away, with its own configuration. No other floor is changed. */
export async function DELETE(_request: Request, { params }: Context) {
  const session = await getSession();
  if (!session) return signedOut();
  const { floor: id } = await params;
  if (!findFloor(session.organisation, id)) return unknown();
  try {
    removeFloor(session, id);
    return NextResponse.json({ success: true, data: { floors: readFloors(session.organisation) } }, noStore);
  } catch (e) {
    if (e instanceof FloorError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    console.error("[floors] could not remove the floor:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The floor could not be removed." }, { status: 500 });
  }
}
