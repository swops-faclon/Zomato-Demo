"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { YogaLocation, YogaPurifier } from "@/services/dashboard/types";
import { monthName, siteParts } from "@/services/dashboard/period";
import { yogaSlug } from "@/services/dashboard/yoga";
import { formatNumber } from "./format";
import { Panel } from "./Panel";
import { StatusSummary } from "./StatusSummary";
import { defaultYogaOffPrefs, YogaOffHistory, type YogaOffPrefs } from "./YogaOffHistory";

function Badge({ state }: { state: "on" | "off" }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a small local SVG, as supplied
    <img
      src={`/dashboard/unit-${state}.svg`}
      alt={state.toUpperCase()}
      width={state === "on" ? 27 : 32}
      height={16}
      className="h-[1.15em] w-auto shrink-0"
    />
  );
}

const LIST_WIDTH = 300;

const two = (n: number) => String(n).padStart(2, "0");
/** "16 Oct 2026, 17:04" in site time. */
function timeText(iso: string): string {
  const { year, month, day, hour, minute } = siteParts(Date.parse(iso));
  return `${two(day)} ${monthName(month)} ${year}, ${two(hour)}:${two(minute)}`;
}

/**
 * An info icon that opens the list of a location's purifiers: each one's
 * name, latest reading and ON / OFF badge. The list is drawn over the page,
 * above the icon, so the card around it does not cut it off.
 */
function PurifierInfo({
  testId,
  label,
  purifiers,
  empty,
  oldNote,
}: {
  testId: string;
  label: string;
  purifiers: YogaPurifier[];
  empty: string;
  /** Said above the list when the device has stopped reporting; empty otherwise. */
  oldNote: string;
}) {
  const [at, setAt] = useState<{ left: number; bottom: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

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
      left: Math.max(8, Math.min(box.left - 40, window.innerWidth - LIST_WIDTH - 8)),
      bottom: window.innerHeight - box.top + 8,
    });
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={at !== null}
        data-testid={testId}
        onClick={toggle}
        className="flex shrink-0 cursor-pointer items-center justify-center rounded-full outline-none hover:bg-[#ECEEF0] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a small local SVG, as supplied */}
        <img src="/dashboard/info.svg" alt="" width={16} height={16} className="h-[1.1em] w-[1.1em]" />
      </button>
      {at
        ? createPortal(
            <div
              ref={list}
              role="dialog"
              aria-label={label}
              data-testid={`${testId}-list`}
              className="fixed z-50 max-h-[70vh] overflow-y-auto rounded-lg bg-white py-1.5 text-[#2B2B2B] shadow-[0_8px_28px_rgba(16,24,40,0.24)]"
              style={{ left: at.left, bottom: at.bottom, width: LIST_WIDTH }}
            >
              {oldNote ? (
                <p role="status" data-testid={`${testId}-old`} className="mx-2 mb-1 rounded border border-[#F2D58A] bg-[#FFF8E1] px-2.5 py-1.5 text-[12px] leading-snug text-[#7A5600]">
                  {oldNote}
                </p>
              ) : null}
              {purifiers.length === 0 ? <p className="px-4 py-3 text-[13px] text-[#646465]">{empty}</p> : null}
              {purifiers.map((p) => (
                <div
                  key={p.sensor}
                  data-testid={`${testId}-${p.sensor}`}
                  data-status={p.status ?? "unavailable"}
                  data-value={p.value ?? ""}
                  className="flex items-center justify-between gap-3 px-4 py-2.5"
                >
                  <span className="min-w-0 text-[13px] leading-snug text-[#3A3A3A]">{p.name}</span>
                  <span className="flex shrink-0 items-center gap-2 text-[14px]">
                    {p.status ? (
                      <>
                        <span className="font-semibold text-[#2B2B2B]">
                          {formatNumber(p.value, 0)} {p.unit}
                        </span>
                        <Badge state={p.status} />
                      </>
                    ) : (
                      // No real-time reading: neither ON nor OFF is claimed.
                      <span className="rounded bg-[#F3F4F5] px-2 py-1 text-[12px] font-semibold leading-none text-[#646465]">N/A</span>
                    )}
                  </span>
                </div>
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/** The info icon beside a location's OFF count: opens the OFF event history pop-up. */
function HistoryButton({ testId, label, onClick }: { testId: string; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-haspopup="dialog"
      data-testid={testId}
      onClick={onClick}
      className="flex shrink-0 cursor-pointer items-center justify-center rounded-full outline-none hover:bg-[#ECEEF0] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a small local SVG, as supplied */}
      <img src="/dashboard/info.svg" alt="" width={16} height={16} className="h-[1.1em] w-[1.1em]" />
    </button>
  );
}

/** The yoga air purifiers at each location: how many there are, and how many are on and off. */
export function YogaCard({ locations, live, historyApi, className = "lg:flex-[491]" }: { locations: YogaLocation[]; live: boolean; /** Another floor: where its OFF history is read from, and the room the card takes there. The 5th floor's when not given. */ historyApi?: string; className?: string }) {
  // The location whose OFF history pop-up is open. Each location keeps its own view and periods,
  // apart from the other's and from the dashboard's time picker.
  const [history, setHistory] = useState<string | null>(null);
  const [periods, setPeriods] = useState<Record<string, YogaOffPrefs>>({});
  const openHistory = (slug: string) => {
    setPeriods((all) => (all[slug] ? all : { ...all, [slug]: defaultYogaOffPrefs(Date.now()) }));
    setHistory(slug);
  };
  const closeHistory = useCallback(() => setHistory(null), []);
  const shown = history ? locations.find((l) => yogaSlug(l.label) === history) : undefined;
  // The summary of the card: every purifier of every location, when each has a usable reading.
  const counted = live && locations.length > 0 && locations.every((l) => l.missing === 0 && l.on !== null && l.off !== null);
  const summary = counted ? locations.flatMap((l) => [...Array<"on">(l.on ?? 0).fill("on"), ...Array<"off">(l.off ?? 0).fill("off")]) : null;
  return (
    <Panel
      title="YOGA (Air Purifier) Devices"
      testId="yoga-card"
      className={className}
      aside={summary ? <StatusSummary testId="yoga-summary" states={summary} /> : undefined}
    >
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
        {locations.map((location) => {
          const slug = yogaSlug(location.label);
          // The readings are the device's last ones; when it has stopped reporting, the list says since when.
          const oldNote =
            location.stale && location.lastReading
              ? `${location.devID} last sent data on ${timeText(location.lastReading)}. No real-time data, so the status shows N/A.`
              : "";
          const withheld = location.missing > 0;
          const withheldNote = `${location.missing} of ${location.total} purifiers have no reading in the last 5 minutes`;
          // How much of the bar is filled: the share of the purifiers that are ON. Nothing when the counts are withheld or unknown.
          const share = !withheld && location.on !== null && location.total ? Math.min(1, location.on / location.total) : 0;
          return (
            <div key={location.label} className="flex min-h-0 min-w-0 flex-col">
              <p className="mb-2 shrink-0 text-[14px] leading-none text-[#2B2B2B]">{location.label}</p>
              <div className="flex min-h-0 flex-1 flex-col justify-between gap-1 overflow-hidden rounded border border-[#E5E5E5] px-2 py-1.5 text-[14px]">
                <div className="flex items-center justify-between gap-2">
                  {/* How many are ON: the main number of the box. With a reading missing, the count is withheld, not guessed. */}
                  <span data-testid={`yoga-${slug}-on`} data-value={location.on ?? ""} title={oldNote || undefined} className="flex min-w-0 items-center gap-2">
                    <Badge state="on" />
                    {withheld ? (
                      <span className="truncate font-semibold text-[#646465]" title={withheldNote}>
                        N/A
                      </span>
                    ) : (
                      <span className="truncate text-[1.5rem] font-semibold leading-none text-[#2B2B2B]">{formatNumber(location.on, 0)}</span>
                    )}
                  </span>
                  <span data-testid={`yoga-${slug}-total`} data-value={location.total ?? ""} className="flex shrink-0 items-center gap-1.5">
                    <span className="text-[#646465]">Total</span>
                    <span className="font-semibold text-[#2B2B2B]">{formatNumber(location.total, 0)}</span>
                    <PurifierInfo testId={`yoga-${slug}-total-info`} label={`${location.label}: every air purifier`} purifiers={location.purifiers} empty="No readings to show." oldNote={oldNote} />
                  </span>
                </div>
                <div aria-hidden="true" data-testid={`yoga-${slug}-bar`} className="h-1.5 shrink-0 overflow-hidden rounded-full bg-[#E5E7EB]">
                  <div className="h-full rounded-full bg-[#16A34A]" style={{ width: `${share * 100}%` }} />
                </div>
                <div data-testid={`yoga-${slug}-off`} data-value={location.off ?? ""} title={oldNote || undefined} className="flex items-center justify-between gap-2">
                  {/* The OFF count stands next to its label; the history button is at the right. */}
                  <span className="flex min-w-0 items-center gap-2">
                    <Badge state="off" />
                    {withheld ? (
                      <span className="truncate font-semibold text-[#646465]" title={withheldNote}>
                        N/A
                      </span>
                    ) : (
                      <span className="truncate font-semibold text-[#2B2B2B]">{formatNumber(location.off, 0)}</span>
                    )}
                  </span>
                  <HistoryButton testId={`yoga-${slug}-off-info`} label={`${location.label}: OFF event history`} onClick={() => openHistory(slug)} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {shown && history && periods[history] ? (
        <YogaOffHistory
          key={history}
          label={shown.label}
          slug={history}
          devID={shown.devID}
          purifiers={shown.purifiers}
          live={live}
          prefs={periods[history]}
          onPrefs={(next) => setPeriods((all) => ({ ...all, [history]: next }))}
          onClose={closeHistory}
          api={historyApi}
        />
      ) : null}
    </Panel>
  );
}
