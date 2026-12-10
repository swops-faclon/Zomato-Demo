"use client";

import { useSyncExternalStore } from "react";
import { FLOOR_PAGES } from "@/components/dashboard/FloorTabs";
import { goneSeen } from "./GoneDashboards";

/**
 * Shown while a floor's page is on its way from the server (the first opening of the dashboard):
 * the tab strip and a loading line in the place of the floor, so the screen is never blank. The
 * cards themselves are drawn by the floor's page, with its values.
 */
const noChange = () => () => {};

export function FloorLoading() {
  // The floor asked for is known in the browser only (the server sends this before it reads the address).
  const asked = useSyncExternalStore(noChange, () => new URLSearchParams(window.location.search).get("floor") ?? "", () => null);
  // A dashboard deleted in this browser has no tab here either.
  const gone = useSyncExternalStore(noChange, () => goneSeen().join(","), () => "");
  const current = asked === null ? null : asked === "4" ? 4 : asked ? null : 5;
  // Gurgaon's page has the two built-in tabs; another location's tabs come with its floors.
  const home = useSyncExternalStore(noChange, () => window.location.pathname === "/gurgaon", () => false);
  return (
    <div data-testid="floor-loading" className="flex min-h-dvh flex-col gap-3">
      <nav aria-label="Floor" className="flex min-h-[51px] shrink-0 items-center gap-[4px] overflow-x-auto rounded-[8px] bg-white px-[12px]">
        {(home ? FLOOR_PAGES : []).filter((page) => !gone.split(",").includes(String(page.floor))).map((page) => (
          <span key={page.floor} className={`-mb-px whitespace-nowrap border-b-2 px-[18px] py-[14px] text-[15px] ${page.floor === current ? "border-[#1F2933] font-semibold text-[#1F2933]" : "border-transparent text-[#98A2B3]"}`}>
            {page.label}
          </span>
        ))}
      </nav>
      <div role="status" className="flex min-h-[4.3125rem] shrink-0 items-center gap-3 rounded bg-white px-4 py-2 text-[14px] text-[#40566D]">
        <span aria-hidden className="h-[16px] w-[16px] animate-spin rounded-full border-2 border-[#D0D6E7] border-t-[#2F55D4]" />
        Loading the floor…
      </div>
      <div aria-hidden className="min-h-0 flex-1 rounded bg-white/60" />
    </div>
  );
}
