"use client";

import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { ViewerInfo } from "@/security/grants";
import { AccessButtons } from "@/components/locations/AccessButtons";
import type { AdminData } from "./adminClient";
import { LocationsInfo } from "./LocationsInfo";
import { eyebrow } from "./styles";
import { UserManagement } from "./UserManagement";

export type AdminTab = "overview" | "users";
const TABS: { value: AdminTab; text: string }[] = [
  { value: "overview", text: "Overview" },
  { value: "users", text: "User management" },
];

/**
 * The Administration page, for the master user only, in two tabs:
 * - Overview: the IOsense account the application is locked to (read on the server and given here
 *   as `overview`), and the locations with their floors, as information.
 * - User management: the Administration configuration: the sub-users set up here (added from
 *   the master account's IOsense sub-users) and what each may view, edit and delete on every location and floor.
 * The tab is kept in the address (?tab=users), so a reload or the header's Administration menu opens that one.
 */
export function AdminPage({ initial, viewer, overview }: { initial: AdminData; viewer: ViewerInfo; overview: ReactNode }) {
  const [data, setData] = useState(initial);
  // The tab is the address's: Next.js keeps this page's state when it is opened again (from the header's
  // Administration menu, or Back), so the tab is read from the address each time, never kept on its own.
  const tab: AdminTab = useSearchParams().get("tab") === "users" ? "users" : "overview";
  const choose = (value: AdminTab) => {
    // Next.js follows replaceState: useSearchParams gives the new tab, with no new request to the server.
    window.history.replaceState(null, "", value === "overview" ? "/admin" : `/admin?tab=${value}`);
  };
  return (
    <div data-testid="admin-page" data-users={data.users.length} data-tab={tab} className="loc-page flex min-h-dvh flex-col">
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
          {TABS.map((t) => (
            <button key={t.value} type="button" role="tab" id={`admin-tab-${t.value}`} aria-controls={`admin-panel-${t.value}`} aria-selected={tab === t.value} data-testid={`admin-tab-${t.value}`} onClick={() => choose(t.value)} className={`-mb-px min-h-[44px] cursor-pointer border-b-[3px] px-4 text-[14px] font-semibold ${tab === t.value ? "border-[#6D8BFF] text-[#C7D3FF]" : "border-transparent text-[#95A3BB] hover:text-[#E8EDF7]"}`}>
              {t.text}
            </button>
          ))}
        </div>
        {/* Both tabs stay mounted, so a switch keeps what was read from IOsense and what is being edited. */}
        <div role="tabpanel" id="admin-panel-overview" aria-labelledby="admin-tab-overview" data-testid="admin-overview" hidden={tab !== "overview"} className="flex flex-col gap-[18px]">
          {overview}
          <LocationsInfo locations={data.locations} />
        </div>
        <div role="tabpanel" id="admin-panel-users" aria-labelledby="admin-tab-users" hidden={tab !== "users"}>
          <UserManagement data={data} onData={setData} />
        </div>
      </main>
    </div>
  );
}
