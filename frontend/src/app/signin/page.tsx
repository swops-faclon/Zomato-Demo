import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { safeNextPath } from "@/auth/safeNext";
import { AccessSignIn } from "@/components/admin/AccessSignIn";
import { viewerOf } from "@/security/viewer";

export const metadata: Metadata = { title: "Sign in · Zomato Demo" };

type Search = Promise<{ next?: string | string[] }>;

/**
 * /signin?next=<page>: the sign-in a person meets when they open a dashboard or a 3D view without
 * being signed in. After the sign-in the server checks their role and access, and opens the very
 * page they asked for (`next`, a path of this application only). Somebody already signed in goes there at once.
 */
async function SignIn({ searchParams }: { searchParams: Search }) {
  const { next } = await searchParams;
  const target = safeNextPath(typeof next === "string" ? next : null);
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  if (viewer !== null) redirect(target);
  return <AccessSignIn next={target} />;
}

export default function SignInRoute({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div role="status" className="flex min-h-dvh items-center justify-center text-[14px] text-[#40566D]">Loading…</div>}>
      <SignIn searchParams={searchParams} />
    </Suspense>
  );
}
