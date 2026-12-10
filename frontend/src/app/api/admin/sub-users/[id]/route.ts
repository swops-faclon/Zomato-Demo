import { NextResponse } from "next/server";
import { changeSubUser, removeSubUser, SubUserError } from "@/security/subUsers";
import { adminData, master } from "@/security/adminApi";

const noStore = { headers: { "Cache-Control": "no-store" } };
type Context = { params: Promise<{ id: string }> };
const failed = (e: unknown, what: string) => {
  if (e instanceof SubUserError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
  console.error(`[admin] could not ${what} the sub-user:`, (e as Error)?.message);
  return NextResponse.json({ success: false, error: `The sub-user could not be ${what}d.` }, { status: 500 });
};

/** PUT /api/admin/sub-users/<id> { name?, access? (own ticks: Custom), accessFrom? ("role" | "custom"), suspended? }: changes what is sent, nothing else. */
export async function PUT(request: Request, { params }: Context) {
  const who = await master();
  if (who instanceof NextResponse) return who;
  try {
    const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const user = changeSubUser(who.organisation, (await params).id, body);
    return NextResponse.json({ success: true, data: { user, ...adminData(who.organisation) } }, noStore);
  } catch (e) {
    return failed(e, "change");
  }
}

/** DELETE /api/admin/sub-users/<id>: takes the sub-user away. No floor and no other user is changed. */
export async function DELETE(_request: Request, { params }: Context) {
  const who = await master();
  if (who instanceof NextResponse) return who;
  try {
    removeSubUser(who.organisation, (await params).id);
    return NextResponse.json({ success: true, data: adminData(who.organisation) }, noStore);
  } catch (e) {
    return failed(e, "remove");
  }
}
