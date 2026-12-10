import { NextResponse } from "next/server";
import { iosenseFailure, masterAccount } from "@/security/adminApi";
import { accountOverview } from "@/services/dashboard/accountOverview";

/**
 * GET /api/admin/account: the IOsense account this application is locked to (master user only):
 * who signed in, the organisation, the devices, clusters and sub-users of the account, and the
 * device IDs saved here checked against the account's devices.
 */
export async function GET() {
  const who = await masterAccount();
  if (who instanceof NextResponse) return who;
  try {
    return NextResponse.json({ success: true, data: await accountOverview(who.token, who.organisation, who.signIn) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return iosenseFailure(e, "read the IOsense account");
  }
}
