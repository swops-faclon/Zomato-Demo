import { NextResponse } from "next/server";
import { adminData, master } from "@/security/adminApi";
import { addSubUser, SubUserError } from "@/security/subUsers";

const noStore = { headers: { "Cache-Control": "no-store" } };

/** GET /api/admin/sub-users: the Administration page's data. */
export async function GET() {
  const who = await master();
  if (who instanceof NextResponse) return who;
  return NextResponse.json({ success: true, data: adminData(who.organisation) }, noStore);
}

/** POST /api/admin/sub-users { kind, name, email | loginId + password, access }: adds a sub-user. An existing one is never overwritten. */
export async function POST(request: Request) {
  const who = await master();
  if (who instanceof NextResponse) return who;
  try {
    const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const user = addSubUser(who.organisation, body);
    return NextResponse.json({ success: true, data: { user, ...adminData(who.organisation) } }, noStore);
  } catch (e) {
    if (e instanceof SubUserError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    console.error("[admin] could not add the sub-user:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The sub-user could not be added." }, { status: 500 });
  }
}
