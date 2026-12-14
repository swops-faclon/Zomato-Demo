import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { safeNextPath } from "@/auth/safeNext";
import { SsoSignIn } from "@/components/admin/SsoSignIn";
import { viewerOf } from "@/security/viewer";

export const metadata: Metadata = { title: "Sign in · Zomato Demo" };

type Search = Promise<{ next?: string | string[]; error?: string | string[]; portal?: string | string[] }>;

/**
 * /signin?next=<page>: the sign-in a person meets when they open a dashboard or a 3D view without
 * being signed in: the box for an IOsense SSO token (a failed sign-in comes back here with the reason).
 * Somebody already signed in goes to the page they asked for (`next`, a path of this application only) at once.
 */
async function SignIn({ searchParams }: { searchParams: Search }) {
  const { next, error, portal } = await searchParams;
  const target = safeNextPath(typeof next === "string" ? next : null);
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  if (viewer !== null) redirect(target);
  return <SsoSignIn next={target} error={typeof error === "string" ? error : undefined} portal={typeof portal === "string" ? portal.slice(0, 300) : undefined} />;
}

export default function SignInRoute({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div role="status" className="flex min-h-dvh items-center justify-center text-[14px] text-[#40566D]">Loading…</div>}>
      <SignIn searchParams={searchParams} />
    </Suspense>
  );
}
