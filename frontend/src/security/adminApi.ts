import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { locationsOverview } from "@/services/dashboard/locationOverview";
import { readSeenUsers, readSubUsers } from "./subUsers";
import { isMaster, viewerOf } from "./viewer";

/** The master user and the organisation of this request; a response when either is missing. The route guard (proxy.ts) refuses everybody else first. */
export async function master(): Promise<{ organisation: string } | NextResponse> {
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  if (!isMaster(viewer)) return NextResponse.json({ success: false, error: "Only the master user (Admin) can do this." }, { status: 403 });
  const session = await getSession();
  if (!session?.organisation) return NextResponse.json({ success: false, error: "Not signed in to IOsense. Open the application with your SSO token, then manage the sub-users." }, { status: 401 });
  return { organisation: session.organisation };
}

/** What the Administration page shows: the sub-users (no password, no hash), the IOsense logins that signed in, and the locations with their floors. */
export function adminData(organisation: string) {
  return { users: readSubUsers(organisation), seen: readSeenUsers(organisation).map(({ email, name }) => ({ email, name })), locations: locationsOverview(organisation, { kind: "master", name: "" }, true) };
}
