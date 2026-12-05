"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { monthName, siteParts } from "@/services/dashboard/period";
import { runSlug } from "@/services/dashboard/runStatus";
import type { RunStatusItem, StatusItem } from "@/services/dashboard/types";
import { formatNumber } from "./format";
import { Panel } from "./Panel";

const DETAIL_WIDTH = 270;
const two = (n: number) => String(n).padStart(2, "0");
/** "05 Dec 2026, 13:15" in site time. */
function timeText(iso: string): string {
  const { year, month, day, hour, minute } = siteParts(Date.parse(iso));
  return `${two(day)} ${monthName(month)} ${year}, ${two(hour)}:${two(minute)}`;
}

/** The ON or OFF image; a reading that is neither 1 nor 0 gets a grey "N/A" of the same size. */
function Badge({ status }: { status: RunStatusItem["status"] }) {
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

/** One line of the details list. */
function Detail({ name, value, testId }: { name: string; value: string; testId?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-2 text-[13px]">
      <span className="text-[#646465]">{name}</span>
      <span data-testid={testId} className="text-right font-semibold text-[#2B2B2B]">{value}</span>
    </div>
  );
}

/**
 * One equipment of the card: its ON / OFF image, its name, and an arrow that
 * opens the details behind the image (the reading, its sensor and time, and
 * the operating mode or state the box showed before).
 */
function Unit({ item, run, live }: { item: StatusItem; run: RunStatusItem | undefined; live: boolean }) {
  const [at, setAt] = useState<{ left: number; bottom: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const slug = run ? runSlug(run.label) : runSlug(item.label);
  const isAhu = item.label.startsWith("AHU");

  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!button.current?.contains(target) && !list.current?.contains(target)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
    };
  }, [at]);

  const toggle = () => {
    if (at) return setAt(null);
    const box = button.current!.getBoundingClientRect();
    setAt({
      left: Math.max(8, Math.min(box.left - DETAIL_WIDTH / 2, window.innerWidth - DETAIL_WIDTH - 8)),
      bottom: window.innerHeight - box.top + 8,
    });
  };

  const statusText = run?.status ? run.status.toUpperCase() : "Unavailable";
  return (
    <div
      data-testid={`run-status-${slug}`}
      data-device={run?.devID ?? ""}
      data-sensor={run?.sensor ?? ""}
      data-value={run?.value ?? ""}
      data-status={run?.status ?? "unavailable"}
      className="flex min-h-[2.1875rem] min-w-0 flex-1 items-center gap-2 rounded bg-[#F3F4F5] px-2 py-1 text-[14px] leading-tight max-lg:basis-[calc(50%-0.375rem)]"
    >
      {live ? <Badge status={run?.status ?? null} /> : null}
      <span className="truncate text-[#646465]">{item.label}</span>
      <button
        ref={button}
        type="button"
        aria-label={`${item.label}: details`}
        title={`${item.label}: details`}
        aria-haspopup="dialog"
        aria-expanded={at !== null}
        data-testid={`run-status-${slug}-open`}
        onClick={toggle}
        className="flex h-[1.4em] w-[1.4em] shrink-0 cursor-pointer items-center justify-center rounded text-[#646465] outline-none hover:bg-[#E4E6E9] hover:text-[#2B2B2B] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
      >
        <svg viewBox="0 0 12 12" aria-hidden="true" className="h-[0.8em] w-[0.8em]" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.5 8.5l5-5M4.5 3.5h4v4" />
        </svg>
      </button>
      {at
        ? createPortal(
            <div
              ref={list}
              role="dialog"
              aria-label={`${item.label}: details`}
              data-testid={`run-status-${slug}-details`}
              className="fixed z-50 rounded-lg bg-white py-1.5 text-[#2B2B2B] shadow-[0_8px_28px_rgba(16,24,40,0.24)]"
              style={{ left: at.left, bottom: at.bottom, width: DETAIL_WIDTH }}
            >
              <p className="flex items-center gap-2 px-4 pb-1.5 pt-2 text-[14px] font-semibold">
                {live ? <Badge status={run?.status ?? null} /> : null}
                {item.label}
              </p>
              {live ? (
                <>
                  <Detail name="Status" value={statusText} testId={`run-status-${slug}-text`} />
                  <Detail name="Reading" value={run && run.value !== null ? formatNumber(run.value, 0) : "No reading"} testId={`run-status-${slug}-reading`} />
                  {run ? <Detail name="Device / sensor" value={`${run.devID} / ${run.sensor}`} /> : null}
                  {run?.time ? <Detail name="Read at" value={timeText(run.time)} /> : null}
                  <Detail name={isAhu ? "Operating mode" : "Panel state"} value={item.state ?? "Unavailable"} testId={`run-status-${slug}-mode`} />
                </>
              ) : (
                <p className="px-4 py-2 text-[13px] text-[#646465]">Not signed in, so no status is shown.</p>
              )}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

/**
 * The AHU / CSU Status card: AHU ST-1, AHU ST-3 and the CSU, each with the ON
 * or OFF image of its own run-status sensor in front of its name.
 */
export function AhuCsuCard({ items, runStatus, live }: { items: StatusItem[]; runStatus: RunStatusItem[]; live: boolean }) {
  return (
    <Panel title="AHU / CSU Status" testId="ahu-card" className="lg:flex-1">
      <div className="flex min-h-0 flex-1 flex-wrap items-stretch gap-3 lg:flex-nowrap">
        {items.map((item, i) => (
          <Unit key={item.label} item={item} run={runStatus[i]} live={live} />
        ))}
      </div>
    </Panel>
  );
}
