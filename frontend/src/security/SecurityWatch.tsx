"use client";

import { useEffect } from "react";

const CHECK_MS = 15_000;
const LAST_RELOAD = "security-reload-at";

/**
 * Notices a change of Security Mode while a page is open and loads the page again, so the server
 * decides afresh what may be shown: a floor that was open when the administrator switched
 * Security Mode ON does not stay on screen, and the normal pages come back by themselves when it
 * is switched OFF. It draws nothing and changes nothing: it only reads the setting.
 */
export function SecurityWatch() {
  useEffect(() => {
    let gone = false;
    const check = async () => {
      if (document.visibilityState !== "visible" || window.location.pathname === "/login") return;
      try {
        const res = await fetch("/api/security-mode", { cache: "no-store" });
        if (!res.ok || gone) return;
        const { enabled } = (await res.json()) as { enabled: boolean };
        // What the page on screen was made for: the 3D page says so; every other page is only ever served with Security Mode OFF.
        const shown = document.querySelector("[data-security]")?.getAttribute("data-security") === "on";
        if (enabled === shown) return;
        // Never more than one reload in half a minute, whatever happens.
        const last = Number(sessionStorage.getItem(LAST_RELOAD) || 0);
        if (Date.now() - last < 30_000) return;
        sessionStorage.setItem(LAST_RELOAD, String(Date.now()));
        window.location.reload();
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
  }, []);
  return null;
}
