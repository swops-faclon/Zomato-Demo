import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { getSession } from "@/auth/session";
import { AdminPage } from "@/components/admin/AdminPage";
import { SsoSignIn } from "@/components/admin/SsoSignIn";
import { adminData } from "@/security/adminApi";
import { isSecurityModeOn } from "@/security/mode";
import { viewerInfo, viewerOf } from "@/security/viewer";

export const metadata: Metadata = { title: "Administration · Zomato Demo" };

/**
 * /admin: the master user's page (the IOsense master account, signed in with SSO): User management (the master
 * account's sub-users from IOsense and the Administration configuration). Nobody else gets anything of it:
 * without it the page is the SSO sign-in and carries no data (a sub-user is sent away by proxy.ts),
 * and the page's APIs (/api/admin/) refuse everybody but the master user.
 */
async function Admin() {
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  if (viewer?.kind !== "master") return <SsoSignIn admin next="/admin" />;
  const session = await getSession();
  return (
    // The mark the watch of Security Mode reads (security/SecurityWatch.tsx): what this page was made for.
    <div data-security={isSecurityModeOn() ? "on" : "off"} className="contents">
      {session?.organisation ? (
        <AdminPage initial={adminData(session.organisation)} viewer={viewerInfo(viewer)} />
      ) : (
        <main data-testid="admin-no-session" className="flex min-h-dvh items-center justify-center px-4 text-center text-[14px] leading-relaxed text-[#40566D]">
          <p className="max-w-[480px]">Not signed in to IOsense, so your organisation is not known. Sign in with an SSO token of the master account, then open the Administration page again.</p>
        </main>
      )}
    </div>
  );
}

export default function AdminRoute() {
  return (
    <Suspense fallback={<div role="status" className="flex min-h-dvh items-center justify-center text-[14px] text-[#40566D]">Loading…</div>}>
      <Admin />
    </Suspense>
  );
}
