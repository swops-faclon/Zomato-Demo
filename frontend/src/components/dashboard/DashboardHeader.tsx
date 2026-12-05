import Link from "next/link";
import type { ReactNode } from "react";

/** White top bar: the global time picker on the left, the customer logo on the right. */
export function DashboardHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="flex min-h-[4.3125rem] shrink-0 items-center justify-between gap-4 rounded bg-white px-4 py-2">
      {children}
      {/* Opens the 3D test page; the main dashboard itself is not changed by it. */}
      <Link
        href="/test"
        prefetch={false}
        data-testid="test-page-link"
        className="ml-auto shrink-0 rounded border border-[#CFD3D8] bg-white px-3 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]"
      >
        Test
      </Link>
      {/* eslint-disable-next-line @next/next/no-img-element -- small static logo */}
      <img
        src="/dashboard/eternal-logo.png"
        alt="eternal"
        width={2678}
        height={880}
        className="h-[2.8125rem] w-auto shrink-0"
      />
    </header>
  );
}
