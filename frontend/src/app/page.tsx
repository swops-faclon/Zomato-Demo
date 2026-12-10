import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getSession } from "@/auth/session";
import { AccountPanel, AccountPanelError } from "@/components/locations/AccountPanel";
import { LocationsPage } from "@/components/locations/LocationsPage";
import { SubUserManagement } from "@/components/locations/SubUserManagement";
import { isSecurityModeOn } from "@/security/mode";
import { viewerInfo, viewerOf } from "@/security/viewer";
import { accountOverview, type AccountOverview } from "@/services/dashboard/accountOverview";
import { locationsOverview } from "@/services/dashboard/locationOverview";
import { HOME_LOCATION, locationHref } from "@/services/dashboard/locations";
import { accountIdentity } from "@/services/iosense/account";
import { IOsenseError } from "@/services/iosense/client";

type Search = Promise<{ floor?: string | string[]; denied?: string | string[] }>;

/** The IOsense account the application is locked to, read with the session's own token (master user only). */
async function Account({ token, organisation, signIn }: { token: string; organisation: string; signIn: "iosense" | "app" }) {
  let read: { account: AccountOverview } | { error: string };
  try {
    const identity = await accountIdentity(token);
    read =
      identity.role === "master"
        ? { account: await accountOverview(token, organisation, signIn) }
        : { error: identity.role === "sub" ? "The IOsense session in use is a sub-user's, not the master account's. Open the application from the IOsense portal with the master account." : "IOsense did not say whether this account is a master account. Reload the page in a moment." };
  } catch (e) {
    const expired = e instanceof IOsenseError && e.isAuthError;
    if (!expired) console.error("[locations] could not read the IOsense account:", (e as Error)?.message);
    read = { error: expired ? "The IOsense session has expired. Open the application from the IOsense portal again." : `Could not read the IOsense account: ${(e as Error)?.message || "IOsense did not answer"}.` };
  }
  return "account" in read ? <AccountPanel account={read.account} /> : <AccountPanelError message={read.error} />;
}

async function Locations({ searchParams }: { searchParams: Search }) {
  // An address from before the locations came (/?floor=4, /?floor=<id>) was a floor of Gurgaon: it still opens it.
  const { floor, denied } = await searchParams;
  if (typeof floor === "string" && floor) redirect(`${locationHref(HOME_LOCATION)}?${new URLSearchParams({ floor })}`);
  const session = await getSession();
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  const anonymous = viewer === null && !isSecurityModeOn();
  const locations = viewer?.kind === "blocked" ? [] : locationsOverview(anonymous ? undefined : session?.organisation, viewer);
  // The master user, in the organisation of the session: the account panel and the sub-user management.
  const manages = viewer?.kind === "master" && !!session?.organisation && (!viewer.organisation || viewer.organisation === session.organisation);
  return (
    // The mark the watch of Security Mode reads (security/SecurityWatch.tsx): what this page was made for.
    <div data-security={isSecurityModeOn() ? "on" : "off"} className="contents">
      {/* Nobody signed in (Security Mode OFF): the cards carry the names of the locations and nothing saved for them. */}
      <LocationsPage
        locations={locations}
        viewer={viewerInfo(viewer)}
        signedIn={!!session && !anonymous}
        anonymous={anonymous}
        denied={denied !== undefined && viewer !== null}
        account={
          manages && session ? (
            <Suspense fallback={<p role="status" data-testid="account-panel-loading" className="rounded-lg border border-[#CBD5E2] bg-white px-5 py-4 text-[14px] text-[#40566D]">Reading the IOsense account…</p>}>
              <Account token={session.token} organisation={session.organisation!} signIn={viewer.kind === "master" ? viewer.signIn : "app"} />
            </Suspense>
          ) : null
        }
        management={manages ? <SubUserManagement locations={locations} /> : null}
      />
    </div>
  );
}

/**
 * Home page, the navigation page: the IOsense account the application is locked to (master user),
 * the locations (Gurgaon, Mumbai, Bangalore), and the sub-users of the master account (master user).
 * Each location opens its own dashboard page (/gurgaon, /mumbai, /bangalore) and its own 3D view.
 * It reads the session, so it streams in.
 */
export default function HomePage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div data-testid="locations-loading" role="status" className="flex min-h-dvh items-center justify-center text-[14px] text-[#40566D]">Loading the locations…</div>}>
      <Locations searchParams={searchParams} />
    </Suspense>
  );
}
