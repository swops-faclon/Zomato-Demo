import { NextResponse } from "next/server";
import { adminData, master } from "@/security/adminApi";
import { SSO_ONLY } from "@/security/subUsers";

const noStore = { headers: { "Cache-Control": "no-store" } };

/** GET /api/admin/sub-users: the Administration page's data. */
export async function GET() {
  const who = await master();
  if (who instanceof NextResponse) return who;
  return NextResponse.json({ success: true, data: adminData(who.organisation) }, noStore);
}

/** POST /api/admin/sub-users: refused. Sub-users sign in with IOsense SSO only; one is set up from the master account's IOsense list (POST /api/admin/iosense-sub-users). */
export async function POST() {
  const who = await master();
  if (who instanceof NextResponse) return who;
  return NextResponse.json({ success: false, error: SSO_ONLY }, { status: 400 });
}
