import { NextResponse } from "next/server";
import { adminData, master } from "@/security/adminApi";
import { setRoleAccess, SubUserError } from "@/security/subUsers";

/**
 * PUT /api/admin/roles/<IOsense role id> { access }: the access this application gives everybody in
 * that IOsense role (unless a person is given Custom access). The role must be one IOsense gave for
 * the master account at the last reading. Master user only; it writes this app's own settings only.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ role: string }> }) {
  const who = await master();
  if (who instanceof NextResponse) return who;
  try {
    const body = ((await request.json().catch(() => null)) ?? {}) as { access?: unknown };
    const role = setRoleAccess(who.organisation, (await params).role, body.access);
    return NextResponse.json({ success: true, data: { role, ...adminData(who.organisation) } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof SubUserError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    console.error("[admin] could not save the access of the role:", (e as Error)?.message);
    return NextResponse.json({ success: false, error: "The access of the role could not be saved." }, { status: 500 });
  }
}
