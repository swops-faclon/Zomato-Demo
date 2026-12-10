import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { getSession } from "@/auth/session";
import { AccountSection } from "@/components/admin/AccountSection";
import { AdminPage, type AdminTab } from "@/components/admin/AdminPage";
import { SsoSignIn } from "@/components/admin/SsoSignIn";
import { adminData } from "@/security/adminApi";
import { isSecurityModeOn } from "@/security/mode";
import { viewerInfo, viewerOf } from "@/security/viewer";

export const metadata: Metadata = { title: "Administration · Zomato Demo" };

type Search = Promise<{ tab?: string | string[] }>;

/**
 * /admin: the master user's page (the IOsense master account, signed in with SSO), in two tabs:
 * Overview (the IOsense account and the locations) and User management (the master account's
 * sub-users from IOsense and the Administration configuration). Nobody else gets anything of it:
 * without it the page is the SSO sign-in and carries no data (a sub-user is sent away by proxy.ts),
 * and the page's APIs (/api/admin/) refuse everybody but the master user.
 */
async function Admin({ searchParams }: { searchParams: Search }) {
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  if (viewer?.kind !== "master") return <SsoSignIn admin next="/admin" />;
  const { tab } = await searchParams;
  const session = await getSession();
  // The account panel only for the session of the master user's own organisation.
  const own = !!session?.organisation && (!viewer.organisation || viewer.organisation === session.organisation);
  return (
    // The mark the watch of Security Mode reads (security/SecurityWatch.tsx): what this page was made for.
    <div data-security={isSecurityModeOn() ? "on" : "off"} className="contents">
      {session?.organisation ? (
        <AdminPage
          initial={adminData(session.organisation)}
          viewer={viewerInfo(viewer)}
          tab={(tab === "users" ? "users" : "overview") satisfies AdminTab}
          overview={
            own ? (
              <Suspense fallback={<p role="status" data-testid="account-panel-loading" className="rounded-lg border border-[#CBD5E2] bg-white px-5 py-4 text-[14px] text-[#40566D]">Reading the IOsense account…</p>}>
                <AccountSection token={session.token} organisation={session.organisation} signIn={viewer.signIn} />
              </Suspense>
            ) : null
          }
        />
      ) : (
        <main data-testid="admin-no-session" className="flex min-h-dvh items-center justify-center px-4 text-center text-[14px] leading-relaxed text-[#40566D]">
          <p className="max-w-[480px]">Not signed in to IOsense, so your organisation is not known. Sign in with an SSO token of the master account, then open the Administration page again.</p>
        </main>
      )}
    </div>
  );
}

export default function AdminRoute({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div role="status" className="flex min-h-dvh items-center justify-center text-[14px] text-[#40566D]">Loading…</div>}>
      <Admin searchParams={searchParams} />
    </Suspense>
  );
}
