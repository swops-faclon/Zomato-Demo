"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useLocation, useViewer } from "@/components/locations/LocationContext";
import { mayOpen } from "@/security/grants";
import { location3dHref } from "@/services/dashboard/locations";
import { FloorTabs } from "./FloorTabs";

/** The floor tabs, and under them the white top bar: the floor's own time picker on the left, the link to the 3D page on the right. */
export function DashboardHeader({ children, floor = 5, actions, live = true }: { /** False on a signed-out page: the tabs then ask the server for nothing. */ live?: boolean; children?: ReactNode; floor?: number; /** Buttons of the floor's own page, in front of the link to the 3D page. */ actions?: ReactNode }) {
  const location = useLocation();
  const viewer = useViewer();
  return (
    <>
    {/* The tab strip of the floors, over the top bar. */}
    <FloorTabs floor={floor} live={live} />
    <header className="flex min-h-[4.3125rem] shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded bg-white px-4 py-2">
      {children}
      {/* On a narrow screen the buttons go to the next line; the page never scrolls sideways. */}
      <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
        {actions}
      {/* Opens the 3D test page; the main dashboard itself is not changed by it. */}
        {mayOpen(viewer, location.id, "threeD") ? (
        <Link
          href={location3dHref(location.id)}
          prefetch={false}
          data-testid="test-page-link"
          className="shrink-0 rounded border border-[#CFD3D8] bg-white px-3 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]"
        >
          3D Model Dashboard
        </Link>
        ) : null}
      </div>
    </header>
    </>
  );
}
