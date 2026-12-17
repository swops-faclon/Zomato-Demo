"use client";

import Link from "next/link";
import { useState } from "react";
import type { ViewerInfo } from "@/security/grants";
import { AdminMenu } from "./AdminMenu";

const LOOK = {
  light: {
    button: "inline-flex min-h-[40px] shrink-0 cursor-pointer items-center rounded border border-[#CBD5E2] bg-white px-3.5 text-[14px] font-semibold text-[#2F55D4] hover:bg-[#F1F5FA] disabled:cursor-not-allowed disabled:opacity-50",
    chip: "border-[#CBD5E2] bg-[#F1F5FA] text-[#40566D]",
    name: "text-[#192839]",
  },
  dark: {
    button: "inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-2 rounded-[10px] border border-[#1D2942] bg-[#10182B] px-3.5 text-[13.5px] font-semibold text-[#C9D3E4] hover:border-[#2A3858] hover:text-white disabled:cursor-not-allowed disabled:opacity-50",
    chip: "border-[#1D2942] bg-[#0C1323] text-[#95A3BB]",
    name: "text-[#E8EDF7]",
  },
};

/**
 * Who is signed in to the application, with the way in and out: the master user gets the Administration
 * drop-down, with User management (on that page, the way back to the locations), an identified person can
 * sign out, and nobody identified gets Sign in. The master account is shown by its role alone, with no name and no
 * e-mail address (the user's rule of 2026-12-17).
 * Signing out ends who the browser is signed in as and its own IOsense session, and opens the fresh SSO token sign-in.
 */
export function AccessButtons({ viewer, admin = false, tone = "light" }: { viewer: ViewerInfo; /** Shown on the Administration page itself. */ admin?: boolean; /** dark: on the dark locations page. */ tone?: keyof typeof LOOK }) {
  const look = LOOK[tone];
  const plain = look.button;
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    setBusy(true);
    try {
      await fetch("/api/access/logout", { method: "POST", cache: "no-store" });
    } finally {
      // A full load of the fresh sign-in: the server decides afresh what this browser may see.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/signin");
    }
  };
  return (
    <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
      {viewer.kind === "master" ? (
        <span data-testid="viewer-chip" data-kind={viewer.kind} className={`flex min-w-0 max-w-full items-center rounded-full border px-3.5 py-1 text-[13px] ${look.chip}`}>
          <b className={`flex min-h-7 items-center font-semibold ${look.name}`}>{viewer.signIn === "iosense" ? "Master account" : "Master user"}</b>
        </span>
      ) : viewer.kind !== "open" ? (
        // The account this browser is signed in with: role, name and (IOsense SSO) the e-mail address of the login.
        <span data-testid="viewer-chip" data-kind={viewer.kind} title={[viewer.name, viewer.email].filter(Boolean).join(" · ")} className={`flex min-w-0 max-w-full items-center gap-2 rounded-full border py-1 pl-1.5 pr-3.5 text-[13px] ${look.chip}`}>
          <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#2F55D4] text-[12px] font-bold text-white">{(viewer.name.trim()[0] ?? "?").toUpperCase()}</span>
          <span className="min-w-0 truncate">
            <b className={`font-semibold ${look.name}`}>{viewer.name}</b>
            {viewer.email ? <span data-testid="viewer-email"> · {viewer.email}</span> : null}
            <span> · {viewer.kind === "blocked" ? "Suspended" : "Sub-user"}</span>
          </span>
        </span>
      ) : null}
      {admin ? (
        <Link href="/" prefetch={false} data-testid="admin-back" className={plain}>
          ← All locations
        </Link>
      ) : viewer.kind === "master" ? (
        <AdminMenu className={plain} tone={tone} />
      ) : null}
      {viewer.kind === "open" ? (
        <Link href="/signin" prefetch={false} data-testid="access-signin" className={plain}>
          Sign in
        </Link>
      ) : (
        <button type="button" data-testid="access-signout" disabled={busy} onClick={() => void signOut()} className={plain}>
          Sign out
        </button>
      )}
    </div>
  );
}
