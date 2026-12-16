"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { announceFloorChange } from "@/components/floorSync";
import { FLOOR_LIST } from "@/components/floors/useFloors";
import { FLOOR_SETTINGS } from "@/components/floors/useFloorSettings";

const CHECK_MS = 15_000;
const LAST_RELOAD = "security-reload-at";

/**
 * Notices, while a page is open, that what the server may show has changed, and has the page made again:
 * - Security Mode was switched: the page is loaded again, so a floor that was open when the administrator switched
 *   it ON does not stay on screen, and the normal pages come back by themselves when it is switched OFF.
 * - The master user changed this person's access (or suspended them): the server draws the page again with the
 *   access of now, so buttons, floors and locations that were taken back go, and new ones come. A page the person
 *   may not open any more is left. What was typed in a window that may stay open is kept.
 * It draws nothing and gives no right: every request is checked by the server with the access of that moment.
 */
export function SecurityWatch() {
  const router = useRouter();
  useEffect(() => {
    let gone = false;
    // The access the page was last drawn for, on a page that carries no mark of its own.
    let drawnFor: string | null = null;
    // The access the page was last drawn again for: one refresh for one change, whatever happens.
    let askedFor: string | null = null;
    const check = async () => {
      if (document.visibilityState !== "visible" || window.location.pathname === "/login") return;
      try {
        const res = await fetch("/api/security-mode", { cache: "no-store" });
        if (!res.ok || gone) return;
        const { enabled, access } = (await res.json()) as { enabled: boolean; access?: string };
        // What the page on screen was made for: the 3D page says so; every other page is only ever served with Security Mode OFF.
        const shown = document.querySelector("[data-security]")?.getAttribute("data-security") === "on";
        if (enabled !== shown) {
          // Never more than one reload in half a minute, whatever happens.
          const last = Number(sessionStorage.getItem(LAST_RELOAD) || 0);
          if (Date.now() - last < 30_000) return;
          sessionStorage.setItem(LAST_RELOAD, String(Date.now()));
          window.location.reload();
          return;
        }
        if (!access) return;
        const made = document.querySelector("[data-grants]")?.getAttribute("data-grants") ?? drawnFor;
        drawnFor = access;
        if (made === null || made === access) {
          askedFor = null;
          return;
        }
        if (askedFor === access) return;
        askedFor = access;
        router.refresh();
        // The lists this browser keeps (the floors and their settings) are read again as well.
        announceFloorChange(FLOOR_LIST);
        announceFloorChange(FLOOR_SETTINGS);
      } catch {
        // No connection: the next check tries again. The server refuses the data in any case.
      }
    };
    const timer = setInterval(check, CHECK_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      gone = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);
  return null;
}
