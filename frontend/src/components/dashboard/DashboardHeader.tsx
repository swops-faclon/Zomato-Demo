import type { ReactNode } from "react";

/** White top bar: the global time picker on the left, the customer logo on the right. */
export function DashboardHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="flex min-h-[4.3125rem] shrink-0 items-center justify-between gap-4 rounded bg-white px-4 py-2">
      {children}
      {/* eslint-disable-next-line @next/next/no-img-element -- small static logo */}
      <img
        src="/dashboard/eternal-logo.png"
        alt="eternal"
        width={2678}
        height={880}
        className="ml-auto h-[2.8125rem] w-auto shrink-0"
      />
    </header>
  );
}
