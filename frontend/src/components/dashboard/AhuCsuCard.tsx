"use client";

import { useCallback, useState } from "react";
import { runSlug } from "@/services/dashboard/runStatus";
import type { RunStatusItem, StatusItem } from "@/services/dashboard/types";
import { AhuDetail } from "./AhuDetail";
import { Panel } from "./Panel";
import { StatusSummary, tileTone } from "./StatusSummary";

/** The ON or OFF image; a reading that is neither 1 nor 0 gets a grey "N/A" of the same size. */
export function RunStatusBadge({ status }: { status: RunStatusItem["status"] }) {
  if (!status) {
    return (
      <span className="flex h-[1.15em] shrink-0 items-center rounded-[3px] bg-[#9AA1AB] px-[0.3em] text-[0.7em] font-bold leading-none text-white" title="Unavailable">
        N/A
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a small local SVG, as supplied
    <img src={`/dashboard/unit-${status}.svg`} alt={status.toUpperCase()} width={status === "on" ? 27 : 32} height={16} className="h-[1.15em] w-auto shrink-0" />
  );
}

/** Title and place of each box's pop-up, by the box's name on the card. */
const POPUP: Record<string, { title: string; place: string }> = {
  "AHU(ST1)": { title: "AHU 1", place: "5th Floor (ST-01)" },
  "AHU(ST3)": { title: "AHU 2", place: "5th Floor (ST-03)" },
  "Cafeteria Csu": { title: "CSU", place: "5th Floor (Cafeteria)" },
};

/**
 * One equipment of the card: its ON / OFF image, its name, and an arrow that
 * opens its pop-up dashboard.
 */
function Unit({ item, run, live, onOpen }: { item: StatusItem; run: RunStatusItem | undefined; live: boolean; onOpen: () => void }) {
  const slug = run ? runSlug(run.label) : runSlug(item.label);
  return (
    <div
      data-testid={`run-status-${slug}`}
      data-device={run?.devID ?? ""}
      data-sensor={run?.sensor ?? ""}
      data-value={run?.value ?? ""}
      data-status={run?.status ?? "unavailable"}
      className={`relative flex min-h-[2.1875rem] min-w-0 flex-1 items-center gap-2 rounded px-2 py-1 text-[14px] leading-tight max-lg:basis-[calc(50%-0.375rem)] min-[1700px]:max-w-[calc((100%-2.25rem)/4)] ${tileTone(run?.status ?? null, live)}`}
    >
      {live ? <RunStatusBadge status={run?.status ?? null} /> : null}
      <span className="min-w-0 flex-1 truncate text-[#646465]">{item.label}</span>
      <button
        type="button"
        aria-label={`${item.label}: open dashboard`}
        title={`${item.label}: open dashboard`}
        aria-haspopup="dialog"
        data-testid={`run-status-${slug}-open`}
        onClick={onOpen}
        // The whole box opens the pop-up: the button reaches to the edges of the box.
        className="flex h-[1.4em] w-[1.4em] shrink-0 cursor-pointer items-center justify-center rounded text-[#646465] outline-none after:absolute after:inset-0 after:rounded hover:text-[#2B2B2B] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
      >
        <svg viewBox="0 0 12 12" aria-hidden="true" className="h-[0.8em] w-[0.8em]" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.5 8.5l5-5M4.5 3.5h4v4" />
        </svg>
      </button>
    </div>
  );
}

/**
 * The AHU / CSU Status card: AHU ST-1, AHU ST-3 and the CSU, each with the ON
 * or OFF image of its own run-status sensor in front of its name, and an arrow
 * that opens the equipment's pop-up dashboard.
 */
export function AhuCsuCard({ items, runStatus, live }: { items: StatusItem[]; runStatus: RunStatusItem[]; live: boolean }) {
  // The box whose pop-up is open, by its place in the card.
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const shown = open === null ? undefined : items[open];
  return (
    <Panel
      title="AHU / CSU Status"
      testId="ahu-card"
      className="lg:flex-1"
      aside={live ? <StatusSummary testId="ahu-summary" states={items.map((_, i) => runStatus[i]?.status ?? null)} /> : undefined}
    >
      <div className="flex min-h-0 flex-1 flex-wrap items-stretch gap-3 lg:flex-nowrap">
        {items.map((item, i) => (
          <Unit key={item.label} item={item} run={runStatus[i]} live={live} onOpen={() => setOpen(i)} />
        ))}
      </div>
      {shown && open !== null ? (
        <AhuDetail
          key={shown.label}
          title={POPUP[shown.label]?.title ?? shown.label}
          place={POPUP[shown.origin ?? shown.label]?.place ?? ""}
          item={shown}
          run={runStatus[open]}
          live={live}
          onClose={close}
        />
      ) : null}
    </Panel>
  );
}
