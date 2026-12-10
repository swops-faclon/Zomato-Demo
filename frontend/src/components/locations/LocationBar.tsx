"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { seesLocation } from "@/security/grants";
import { locationHref } from "@/services/dashboard/locations";
import { useLocation, useLocations, useViewer } from "./LocationContext";

/**
 * The bar over a location's floor tabs: the way back to all locations, and the location itself,
 * which can be changed here. A sub-user is offered only the locations they were given.
 */
export function LocationBar() {
  const router = useRouter();
  const location = useLocation();
  const viewer = useViewer();
  const offered = useLocations().filter((l) => l.id === location.id || !viewer || viewer.kind !== "sub" || seesLocation(viewer.access, l.id));
  return (
    <div data-testid="location-bar" data-location={location.id} className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-[8px] bg-white px-[12px] py-[8px]">
      <Link href="/" prefetch={false} data-testid="all-locations" className="shrink-0 rounded px-1 py-1 text-[14px] font-semibold text-[#2F55D4] hover:text-[#3E56F1]">
        ← All locations
      </Link>
      <label className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-[#40566D]">
        Location
        <select
          value={location.id}
          data-testid="location-select"
          onChange={(e) => router.push(locationHref(e.target.value))}
          className="min-w-0 cursor-pointer rounded border border-[#2F55D4] bg-white px-2.5 py-1.5 text-[15px] font-semibold text-[#192839] outline-none focus-visible:shadow-[0_0_0_3px_rgba(47,85,212,0.15)]"
        >
          {offered.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      {viewer && viewer.kind !== "open" ? (
        <span data-testid="viewer-chip" data-kind={viewer.kind} className="ml-auto min-w-0 truncate rounded-full border border-[#CBD5E2] bg-[#F1F5FA] px-3 py-1 text-[12.5px] text-[#40566D]">
          {viewer.kind === "master" ? "Master user" : "Sub-user"} · {viewer.name}
        </span>
      ) : null}
    </div>
  );
}
