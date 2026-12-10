"use client";

import Link from "next/link";
import { useState } from "react";
import type { ViewerInfo } from "@/security/grants";

const plain = "inline-flex min-h-[40px] shrink-0 cursor-pointer items-center rounded border border-[#CBD5E2] bg-white px-3.5 text-[14px] font-semibold text-[#2F55D4] hover:bg-[#F1F5FA] disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Who is signed in to the application, with the way in and out: the master user gets the link to
 * the Administration page, an identified person can sign out, and nobody identified gets Sign in.
 * Signing out here ends the application's own session only; the IOsense session is left as it is.
 */
export function AccessButtons({ viewer }: { viewer: ViewerInfo }) {
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    setBusy(true);
    try {
      await fetch("/api/access/logout", { method: "POST", cache: "no-store" });
    } finally {
      // A full load: the server decides afresh what this browser may see.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
    }
  };
  // A sub-user known by their IOsense login is signed in by IOsense: there is no session of ours to end.
  const ours = viewer.kind === "master" || (viewer.kind !== "open" && viewer.signIn !== "iosense");
  return (
    <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
      {viewer.kind !== "open" ? (
        <span data-testid="viewer-chip" data-kind={viewer.kind} className="min-w-0 truncate rounded-full border border-[#CBD5E2] bg-[#F1F5FA] px-3 py-1.5 text-[13px] text-[#40566D]">
          {viewer.kind === "master" ? "Master user" : "Sub-user"} · {viewer.name}
        </span>
      ) : null}
      {viewer.kind === "master" ? (
        <Link href="/admin" prefetch={false} data-testid="admin-link" className={plain}>
          Administration
        </Link>
      ) : null}
      {viewer.kind === "open" ? (
        <Link href="/signin" prefetch={false} data-testid="access-signin" className={plain}>
          Sign in
        </Link>
      ) : ours ? (
        <button type="button" data-testid="access-signout" disabled={busy} onClick={() => void signOut()} className={plain}>
          Sign out
        </button>
      ) : null}
    </div>
  );
}
