"use client";

import { useState } from "react";
import type { ViewerInfo } from "@/security/grants";
import { AccessButtons } from "@/components/locations/AccessButtons";
import type { AdminData } from "./adminClient";
import { eyebrow } from "./styles";
import { UserManagement } from "./UserManagement";

/**
 * The Administration page, for the master user only: User management, the sub-users set up here (added from the master
 * account's IOsense sub-users) and what each may view, edit and delete on every location and floor.
 */
export function AdminPage({ initial, viewer }: { initial: AdminData; viewer: ViewerInfo }) {
  const [data, setData] = useState(initial);
  return (
    <div data-testid="admin-page" data-users={data.users.length} className="loc-page flex min-h-dvh flex-col">
      <header className="flex min-h-16 shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b border-white/[.08] bg-[rgba(7,11,21,.55)] px-4 py-3 sm:px-8">
        <h1 className="text-[17px] font-bold">Building Management System</h1>
        <AccessButtons viewer={viewer} admin tone="dark" />
      </header>
      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-[18px] px-3 pb-10 pt-7 sm:px-4">
        <div>
          <p className={eyebrow}>Admin only</p>
          <h2 className="mt-1.5 text-[32px] font-bold leading-tight tracking-[-0.015em]">Administration</h2>
        </div>
        <div role="tablist" aria-label="Administration" className="flex flex-wrap gap-1 border-b border-[#1D2942]">
          <span role="tab" id="admin-tab-users" aria-controls="admin-panel-users" aria-selected data-testid="admin-tab-users" className="-mb-px inline-flex min-h-[44px] items-center border-b-[3px] border-[#6D8BFF] px-4 text-[14px] font-semibold text-[#C7D3FF]">
            User management
          </span>
        </div>
        <div role="tabpanel" id="admin-panel-users" aria-labelledby="admin-tab-users">
          <UserManagement data={data} onData={setData} />
        </div>
      </main>
    </div>
  );
}
