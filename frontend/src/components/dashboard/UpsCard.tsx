import Link from "next/link";
import { UPS_UNITS } from "@/services/dashboard/config";
import { runSlug } from "@/services/dashboard/runStatus";
import type { RunStatusItem } from "@/services/dashboard/types";
import { RunStatusBadge } from "./AhuCsuCard";
import { Panel } from "./Panel";

/**
 * The UPS Status card: each UPS with the ON or OFF image of its own Network
 * Strength reading in front of its name, and an arrow that opens the UPS's own
 * page. "Tab Page" opens the four UPS dashboards on one page. Read only.
 */
export function UpsCard({ units, live }: { units: RunStatusItem[]; live: boolean }) {
  return (
    <Panel testId="ups-card" className="lg:flex-1">
      <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
        <h2 className="text-[14px] font-semibold leading-none text-[#2B2B2B]">UPS Status</h2>
        <Link
          href="/ups"
          // Opened on a click only: the card makes no request of its own.
          prefetch={false}
          data-testid="ups-tab-page"
          title="Open all four UPS dashboards on one page"
          className="-my-[0.3em] flex shrink-0 items-center rounded border border-[#CFD3D8] bg-white px-[0.7em] py-[0.3em] text-[0.8125rem] font-semibold leading-none text-[#2B2B2B] outline-none hover:bg-[#F3F4F6] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
        >
          Tab Page
        </Link>
      </div>
      <div className="flex min-h-0 flex-1 flex-wrap items-stretch gap-3 lg:flex-nowrap">
        {units.map((unit, i) => (
          <div
            key={unit.label}
            data-testid={`ups-status-${runSlug(unit.label)}`}
            data-device={unit.devID}
            data-sensor={unit.sensor}
            data-value={unit.value ?? ""}
            data-status={unit.status ?? "unavailable"}
            className="flex min-h-[2.1875rem] min-w-0 flex-1 items-center gap-2 rounded bg-[#F3F4F5] px-2 py-1 text-[14px] leading-tight max-lg:basis-[calc(50%-0.375rem)]"
          >
            {live && unit.status ? <RunStatusBadge status={unit.status} /> : null}
            <span className="truncate text-[#646465]">{unit.label}</span>
            <Link
              href={`/ups/${UPS_UNITS[i].id}`}
              // Opened on a click only: the card makes no request of its own.
              prefetch={false}
              aria-label={`${unit.label}: open dashboard`}
              title={`${unit.label}: open dashboard`}
              data-testid={`ups-status-${runSlug(unit.label)}-open`}
              className="flex h-[1.4em] w-[1.4em] shrink-0 cursor-pointer items-center justify-center rounded text-[#646465] outline-none hover:bg-[#E4E6E9] hover:text-[#2B2B2B] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
            >
              <svg viewBox="0 0 12 12" aria-hidden="true" className="h-[0.8em] w-[0.8em]" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3.5 8.5l5-5M4.5 3.5h4v4" />
              </svg>
            </Link>
          </div>
        ))}
      </div>
    </Panel>
  );
}
