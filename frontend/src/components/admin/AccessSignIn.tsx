"use client";

import Link from "next/link";
import { useState } from "react";
import { PasswordField } from "./PasswordField";

const field = "mt-1.5 w-full rounded border border-[#CBD5E2] bg-white px-3 py-2 text-[14px] text-[#192839] outline-none focus:border-[#2F55D4] focus:shadow-[0_0_0_3px_rgba(47,85,212,0.15)]";
const label = "block text-[12.5px] font-semibold text-[#40566D]";

/**
 * The application's own sign-in: the master user (the Admin) with the User ID and the password,
 * or a sub-user with the login name and the password the master user gave. The password goes to
 * the server once, is checked there, and is kept nowhere in the browser. A sub-user who uses
 * their IOsense login does not sign in here: IOsense signs them in.
 */
export function AccessSignIn({ next }: { /** The page the person asked for: it opens after the sign-in (a path of this application, checked on the server). */ next?: string } = {}) {
  const [who, setWho] = useState<"master" | "sub">("master");
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signIn = async () => {
    if (busy) return;
    if (!id.trim() || !password) return setError(who === "master" ? "Enter the User ID and the password." : "Enter the e-mail address and the password.");
    setBusy(true);
    setError("");
    try {
      const res = await fetch(who === "master" ? "/api/access/login" : "/api/access/sub-login", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(who === "master" ? { role: "admin", userId: id.trim(), password } : { loginId: id.trim(), password }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || "The sign-in did not work.");
      // The master user stays on the Administration page; a sub-user goes to their locations.
      // With a page asked for (Open dashboards, 3D view): that very page, which the server checks against the person's access.
      window.location.assign(next && next !== "/" ? next : who === "master" ? "/admin" : "/");
    } catch (e) {
      setPassword("");
      setError((e as Error)?.message || "The sign-in did not work.");
      setBusy(false);
    }
  };
  const tab = (value: "master" | "sub", text: string) => (
    <button type="button" role="tab" aria-selected={who === value} data-testid={`signin-tab-${value}`} onClick={() => { setWho(value); setError(""); setId(""); setPassword(""); }} className={`min-h-[44px] flex-1 cursor-pointer border-b-[3px] px-3 text-[14px] font-semibold ${who === value ? "border-[#2F55D4] text-[#2F55D4]" : "border-transparent text-[#40566D]"}`}>
      {text}
    </button>
  );
  return (
    <main data-testid="access-signin-page" className="flex min-h-dvh flex-1 items-center justify-center px-4 py-10">
      <section className="w-full max-w-[440px] rounded-lg border border-[#CBD5E2] bg-white text-[#192839]">
        <header className="px-6 pt-5">
          <h1 className="text-[20px] font-bold">Sign in</h1>
          <p className="mt-1 text-[13px] leading-relaxed text-[#40566D]">{next && next !== "/" ? "Sign in to open the dashboard or 3D view you chose. " : ""}The master user manages the sub-users and their access. A sub-user sees the locations and floors they were given.</p>
        </header>
        <div role="tablist" className="mt-3 flex border-b border-[#CBD5E2] px-6">
          {tab("master", "Master user (Admin)")}
          {tab("sub", "Sub-user")}
        </div>
        <form className="flex flex-col gap-4 p-6" onSubmit={(e) => { e.preventDefault(); void signIn(); }}>
          <label className={label}>
            {who === "master" ? "USER ID" : "EMAIL"}
            <input type="text" autoComplete="username" value={id} maxLength={120} data-testid="signin-id" onChange={(e) => { setId(e.target.value); setError(""); }} className={field} />
          </label>
          <label className={label}>
            PASSWORD
            <PasswordField autoComplete="current-password" value={password} maxLength={200} data-testid="signin-password" onChange={(e) => { setPassword(e.target.value); setError(""); }} className={field} />
          </label>
          {error ? <p role="alert" data-testid="signin-error" className="text-[13px] text-[#B42318]">{error}</p> : null}
          <button type="submit" disabled={busy} data-testid="signin-submit" className="min-h-[44px] cursor-pointer rounded bg-[#2F55D4] px-4 text-[14px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Signing in…" : "Sign in"}
          </button>
          {who === "sub" ? <p className="text-[12.5px] leading-relaxed text-[#40566D]">If the master user gave you access with your IOsense login, open the application from the IOsense portal instead: no password is asked here.</p> : null}
          <Link href="/" prefetch={false} className="text-[13px] font-semibold text-[#2F55D4]">← All locations</Link>
        </form>
      </section>
    </main>
  );
}
