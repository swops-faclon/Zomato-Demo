import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/auth/session";
import { locationsOverview } from "@/services/dashboard/locationOverview";
import { accountIdentity, type AccountIdentity } from "@/services/iosense/account";
import { IOsenseError } from "@/services/iosense/client";
import { readSeenUsers, readSubUsers } from "./subUsers";
import { isMaster, viewerOf } from "./viewer";

const noStore = { "Cache-Control": "no-store" };

/** The master user and the organisation of this request; a response when either is missing. The route guard (proxy.ts) refuses everybody else first. */
export async function master(): Promise<{ organisation: string; signIn: "app" | "iosense" } | NextResponse> {
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  if (!isMaster(viewer)) return NextResponse.json({ success: false, error: "Only the master user (Admin) can do this." }, { status: 403 });
  const session = await getSession();
  if (!session?.organisation) return NextResponse.json({ success: false, error: "Not signed in to IOsense. Open the application with your SSO token, then manage the sub-users." }, { status: 401 });
  // A master account signed in with SSO works in its own organisation only.
  if (viewer?.kind === "master" && viewer.organisation && viewer.organisation !== session.organisation) {
    return NextResponse.json({ success: false, error: "This browser's IOsense session is of another organisation. Open the application from the IOsense portal again." }, { status: 401 });
  }
  return { organisation: session.organisation, signIn: viewer?.kind === "master" ? viewer.signIn : "app" };
}

/**
 * The master user, with the IOsense token of the master account: what reads the account's own
 * sub-users and devices. The token must be a master account's (IOsense names no master above it);
 * the session of a sub-user would list that sub-user's people, so it is refused.
 */
export async function masterAccount(): Promise<{ organisation: string; signIn: "app" | "iosense"; token: string; identity: AccountIdentity } | NextResponse> {
  const who = await master();
  if (who instanceof NextResponse) return who;
  const session = await getSession();
  if (!session?.token) return NextResponse.json({ success: false, error: "Not signed in to IOsense." }, { status: 401 });
  try {
    const identity = await accountIdentity(session.token);
    if (identity.role !== "master") {
      return NextResponse.json({ success: false, error: identity.role === "sub" ? "The IOsense session in use is a sub-user's, not the master account's. Open the application from the IOsense portal with the master account." : "IOsense did not say whether this account is a master account. Try again in a moment." }, { status: 409, headers: noStore });
    }
    return { ...who, token: session.token, identity };
  } catch (e) {
    return iosenseFailure(e, "read the IOsense account");
  }
}

/** A failed IOsense call as an answer: an expired session asks for a new sign-in. */
export function iosenseFailure(e: unknown, what: string): NextResponse {
  if (e instanceof IOsenseError && e.isAuthError) {
    return NextResponse.json({ success: false, error: "The IOsense session has expired. Open the application from the IOsense portal again.", expired: true }, { status: 401, headers: noStore });
  }
  console.error(`[admin] could not ${what}:`, (e as Error)?.message);
  return NextResponse.json({ success: false, error: `Could not ${what}: ${(e as Error)?.message || "IOsense did not answer"}.` }, { status: 502, headers: noStore });
}

/** What the Administration page shows: the sub-users (no password, no hash), the IOsense logins that signed in, and the locations with their floors. */
export function adminData(organisation: string) {
  return { users: readSubUsers(organisation), seen: readSeenUsers(organisation).map(({ email, name }) => ({ email, name })), locations: locationsOverview(organisation, { kind: "master", name: "", signIn: "app" }, true) };
}
