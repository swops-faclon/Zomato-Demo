import type { Metadata } from "next";
import { Suspense } from "react";
import { safeNextPath } from "@/auth/safeNext";
import { SsoSignIn } from "@/components/admin/SsoSignIn";

export const metadata: Metadata = { title: "Sign in ·" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Signed out, or a sign-in failed: the SSO token box, with the reason when there is one. */
async function LoginContent({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  return <SsoSignIn error={first(params.error)} next={safeNextPath(first(params.next))} portal={first(params.portal)?.slice(0, 300)} />;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense fallback={<SsoSignIn />}>
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}
