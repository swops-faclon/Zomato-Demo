import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginCard } from "@/components/LoginCard";

export const metadata: Metadata = { title: "Sign in · Zomato Demo" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function LoginContent({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  return <LoginCard error={first(params.error)} />;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <Suspense fallback={<LoginCard />}>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
