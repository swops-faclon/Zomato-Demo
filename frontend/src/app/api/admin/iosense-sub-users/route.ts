import { NextResponse } from "next/server";
import { iosenseFailure, masterAccount } from "@/security/adminApi";
import { findAccountSubUser, managedSubUsers, savedSubUsers } from "@/security/iosenseSubUsers";
import { addIosenseSubUser, SubUserError } from "@/security/subUsers";

const noStore = { headers: { "Cache-Control": "no-store" } };

/**
 * GET /api/admin/iosense-sub-users: the sub-users of the signed-in IOsense master account, read live
 * from IOsense sub-user management with that account's own token, each with the access this
 * application gives them. Master user only; nobody else's people are ever listed.
 * ?saved=1 (after a change made here): the same list from the reading saved at the last load, without asking IOsense again.
 */
export async function GET(request: Request) {
  const who = await masterAccount();
  if (who instanceof NextResponse) return who;
  try {
    const { userId, email, name } = who.identity;
    const master = { userId, email, name };
    const saved = new URL(request.url).searchParams.get("saved") === "1" ? savedSubUsers(who.organisation, master) : null;
    return NextResponse.json({ success: true, data: saved ?? (await managedSubUsers(who.token, who.organisation, master)) }, noStore);
  } catch (e) {
    return iosenseFailure(e, "read the sub-users from IOsense");
  }
}

/**
 * POST /api/admin/iosense-sub-users { userId }: sets up one of the master account's IOsense
 * sub-users in this application (no access yet). Anybody IOsense does not list under this master
 * account (in its saved reading, or else read again) is refused.
 */
export async function POST(request: Request) {
  const who = await masterAccount();
  if (who instanceof NextResponse) return who;
  try {
    const body = ((await request.json().catch(() => null)) ?? {}) as { userId?: unknown };
    const person = await findAccountSubUser(who.token, who.organisation, who.identity.userId, body.userId);
    if (!person) return NextResponse.json({ success: false, error: "This person is not a sub-user of your IOsense master account." }, { status: 400 });
    const user = addIosenseSubUser(who.organisation, person, who.identity.userId);
    const { userId, email, name } = who.identity;
    const master = { userId, email, name };
    return NextResponse.json({ success: true, data: { user, ...(savedSubUsers(who.organisation, master) ?? (await managedSubUsers(who.token, who.organisation, master))) } }, noStore);
  } catch (e) {
    if (e instanceof SubUserError) return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    return iosenseFailure(e, "set up the sub-user");
  }
}
