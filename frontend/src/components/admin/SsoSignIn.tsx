"use client";

import { useState } from "react";

const field = "mt-1.5 w-full rounded border border-[#CBD5E2] bg-white px-3 py-2 font-mono text-[13px] font-normal text-[#192839] outline-none focus:border-[#2F55D4] focus:shadow-[0_0_0_3px_rgba(47,85,212,0.15)]";

/**
 * The sign-in screen: an IOsense SSO token, pasted here (the rule of 2026-12-10). No user ID, no
 * password. The token goes to the server in the body of a POST (never in the address), is exchanged
 * with IOsense once, and the server asks IOsense who it is: the master account becomes the master
 * user, a sub-user it set up gets the access it was given (api/auth/sso). A token works once, for
 * about 60 seconds, so the button is pressed once.
 */
export function SsoSignIn({ next, error, admin = false, portal }: { /** The page to open after the sign-in (checked on the server). */ next?: string; /** Why the last sign-in failed. */ error?: string; /** Shown for the Administration page. */ admin?: boolean; /** The IOsense portal the page was opened for (?portal=): the token is exchanged at its site (checked on the server). */ portal?: string }) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main data-testid="sso-signin-page" className="flex min-h-dvh flex-1 items-center justify-center px-4 py-10">
      <form method="post" action="/api/auth/sso" onSubmit={() => setBusy(true)} className="flex w-full max-w-[460px] flex-col gap-4 rounded-lg border border-[#CBD5E2] bg-white p-6 text-[#192839]">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">IOsense single sign-on</p>
          <h1 className="mt-1 text-[20px] font-bold">Sign in with an SSO token</h1>
        </div>
        <p data-testid="signed-out-message" className="text-[14px] leading-relaxed text-[#40566D]">
          {admin ? "Administration is for the IOsense master account. " : ""}
          Paste the SSO token of your IOsense login. The master account manages the sub-users; a sub-user sees the locations and floors the master account gave them.
        </p>
        {error ? (
          <p role="alert" data-testid="login-error" className="rounded border border-[#B42318] bg-[#FDF5F4] px-3 py-2.5 text-[13px] text-[#B42318]">{error}</p>
        ) : null}
        <label className="block text-[12.5px] font-semibold text-[#40566D]">
          SSO TOKEN
          <input
            type="text"
            name="token"
            required
            autoFocus
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={512}
            value={token}
            data-testid="sso-token"
            onChange={(e) => setToken(e.target.value)}
            className={field}
          />
          <span className="mt-1.5 block text-[12px] font-normal leading-relaxed">A token works once, for about 60 seconds. Paste a fresh one and sign in at once.</span>
        </label>
        {next && next !== "/" ? <input type="hidden" name="next" value={next} /> : null}
        {portal ? <input type="hidden" name="portal" value={portal} /> : null}
        <button type="submit" disabled={busy || !token.trim()} data-testid="sso-submit" className="min-h-[44px] cursor-pointer rounded bg-[#2F55D4] px-4 text-[14px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
