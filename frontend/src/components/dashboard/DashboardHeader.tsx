import Link from "next/link";
import type { ReactNode } from "react";
import { FloorTabs } from "./FloorTabs";

/** The floor tabs, and under them the white top bar: the floor's own time picker on the left, the link to the 3D page on the right. */
export function DashboardHeader({ children, floor = 5 }: { children?: ReactNode; floor?: number }) {
  return (
    <>
    {/* The tab strip of the floors, over the top bar. */}
    <FloorTabs floor={floor} />
    <header className="flex min-h-[4.3125rem] shrink-0 items-center justify-between gap-4 rounded bg-white px-4 py-2">
      {children}
      {/* Opens the 3D test page; the main dashboard itself is not changed by it. */}
      <Link
        href="/test"
        prefetch={false}
        data-testid="test-page-link"
        className="ml-auto shrink-0 rounded border border-[#CFD3D8] bg-white px-3 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]"
      >
        3D Model Dashboard
      </Link>
    </header>
    </>
  );
}
