import Link from "next/link";

/**
 * The sign-in screen: IOsense single sign-on only (the rule of 2026-12-10). There is no user ID and
 * no password here. The IOsense portal opens the application with a one-time token; the server asks
 * IOsense who it is: the master account becomes the master user, a sub-user it set up gets the
 * access it was given (api/auth/sso).
 */
export function SsoSignIn({ portal, admin = false }: { /** The IOsense portal's address. */ portal: string; /** Shown for the Administration page. */ admin?: boolean }) {
  return (
    <main data-testid="sso-signin-page" className="flex min-h-dvh flex-1 items-center justify-center px-4 py-10">
      <section className="flex w-full max-w-[440px] flex-col gap-4 rounded-lg border border-[#CBD5E2] bg-white p-6 text-[#192839]">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">IOsense single sign-on</p>
          <h1 className="mt-1 text-[20px] font-bold">Sign in with IOsense</h1>
        </div>
        <p className="text-[14px] leading-relaxed text-[#40566D]">
          {admin ? "Administration is for the IOsense master account. " : ""}
          Open this application from the IOsense portal. You are signed in with your IOsense login: the master account manages the sub-users, and a sub-user sees the locations and floors the master account gave them.
        </p>
        <a href={portal} data-testid="sso-portal-link" className="inline-flex min-h-[44px] items-center justify-center rounded bg-[#2F55D4] px-4 text-[14px] font-semibold text-white hover:bg-[#3E56F1]">
          Go to the IOsense portal
        </a>
        <Link href="/" prefetch={false} className="text-[13px] font-semibold text-[#2F55D4]">← All locations</Link>
      </section>
    </main>
  );
}
