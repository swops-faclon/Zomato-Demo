"use client";

import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { ViewerInfo } from "@/security/grants";
import { AccessButtons } from "@/components/locations/AccessButtons";
import type { AdminData } from "./adminClient";
import { LocationsInfo } from "./LocationsInfo";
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
    <div data-testid="admin-page" data-users={data.users.length} data-tab={tab} className="flex min-h-dvh flex-col gap-3">
      <header className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 rounded bg-white px-5 py-3">
        <h1 className="text-[18px] font-bold text-[#192839]">Building Management System</h1>
        <AccessButtons viewer={viewer} admin />
      </header>
      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-5 px-1 py-4 sm:px-4">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#2F55D4]">Admin only</p>
          <h2 className="mt-1 text-[32px] font-bold leading-tight text-[#192839]">Administration</h2>
        </div>
        <div role="tablist" aria-label="Administration" className="flex flex-wrap gap-1 border-b border-[#CBD5E2]">
          {TABS.map((t) => (
            <button key={t.value} type="button" role="tab" id={`admin-tab-${t.value}`} aria-controls={`admin-panel-${t.value}`} aria-selected={tab === t.value} data-testid={`admin-tab-${t.value}`} onClick={() => choose(t.value)} className={`min-h-[44px] cursor-pointer border-b-[3px] px-4 text-[14px] font-semibold ${tab === t.value ? "border-[#2F55D4] text-[#2F55D4]" : "border-transparent text-[#40566D] hover:text-[#192839]"}`}>
              {t.text}
            </button>
          ))}
        </div>
        {/* Both tabs stay mounted, so a switch keeps what was read from IOsense and what is being edited. */}
        <div role="tabpanel" id="admin-panel-overview" aria-labelledby="admin-tab-overview" data-testid="admin-overview" hidden={tab !== "overview"} className="flex flex-col gap-5">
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
