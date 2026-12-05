"use client";

import { useEffect, useRef, useState } from "react";
import { describePeriod, presetPeriod, type Period } from "@/services/dashboard/period";
import type { YogaOffBar, YogaOffHistory as History } from "@/services/dashboard/yoga";
import { TimePicker, type TimeSelection } from "./TimePicker";

const RED = "#E5484D";

async function fetchHistory(slug: string, period: Period, signal: AbortSignal): Promise<History> {
  const res = await fetch(
    `/api/yoga-off-history?${new URLSearchParams({ location: slug, start: String(period.startTime), end: String(period.endTime) })}`,
    { cache: "no-store", signal },
  );
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "Could not read the OFF history");
  return json.data as History;
}

/** A round upper end for the count axis, and the step between its lines. */
function axis(max: number): { top: number; step: number } {
  if (max <= 4) return { top: 4, step: 1 };
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  return { top: step * Math.ceil(max / step), step };
}

/** "5th Floor ST-1 AHU Yoga Air Purifier-1" on two lines under its bar. */
function nameLines(name: string): [string, string] {
  const at = name.indexOf(" Yoga ");
  return at > 0 ? [name.slice(0, at), name.slice(at + 1)] : [name, ""];
}

const W = 1000;
const H = 400;
const LEFT = 56;
const RIGHT = 16;
const TOP = 30;
const BOTTOM = 62;

/** One red bar per purifier: how many separate times it went off. */
function OffBars({ bars, loading }: { bars: YogaOffBar[]; loading: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const { top, step } = axis(Math.max(0, ...bars.map((b) => b.offEvents ?? 0)));
  const plotW = W - LEFT - RIGHT;
  const plotH = H - TOP - BOTTOM;
  const slot = bars.length ? plotW / bars.length : plotW;
  const barW = Math.min(72, slot * 0.46);
  const y = (count: number) => TOP + plotH - (count / top) * plotH;
  const lines: number[] = [];
  for (let v = 0; v <= top; v += step) lines.push(v);
  const hovered = hover === null ? null : bars[hover];

  return (
    <div data-testid="yoga-off-chart" data-loading={loading} className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="OFF events of each air purifier" className={`block h-auto w-full transition-opacity ${loading ? "opacity-40" : ""}`}>
        {lines.map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#B9BEC6" : "#ECEEF1"} strokeWidth={1} />
            <text x={LEFT - 10} y={y(v) + 4} textAnchor="end" fontSize={13} fill="#8D95A0">{v}</text>
          </g>
        ))}
        <text x={16} y={TOP + plotH / 2} fontSize={13} fill="#646465" textAnchor="middle" transform={`rotate(-90 16 ${TOP + plotH / 2})`}>
          Number of OFF events
        </text>
        {bars.map((bar, i) => {
          const cx = LEFT + slot * i + slot / 2;
          const count = bar.offEvents;
          const height = count === null ? 0 : (count / top) * plotH;
          const [first, second] = nameLines(bar.name);
          return (
            <g
              key={bar.sensor}
              data-testid={`yoga-off-bar-${bar.sensor}`}
              data-count={count ?? ""}
              data-readings={bar.readings}
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover((h) => (h === i ? null : h))}
            >
              {/* The whole column answers the pointer, so a bar of zero can be read too. */}
              <rect x={cx - slot / 2} y={TOP} width={slot} height={plotH + BOTTOM} fill={hover === i ? "#F6F7F9" : "transparent"} />
              {count !== null && count > 0 ? (
                <rect x={cx - barW / 2} y={y(count)} width={barW} height={height} rx={4} fill={RED} opacity={hover === null || hover === i ? 1 : 0.55} />
              ) : null}
              <text x={cx} y={(count === null ? y(0) : y(count)) - 8} textAnchor="middle" fontSize={15} fontWeight={600} fill={count === null ? "#8D95A0" : count > 0 ? RED : "#2B2B2B"}>
                {count === null ? "N/A" : count}
              </text>
              <text x={cx} y={H - BOTTOM + 22} textAnchor="middle" fontSize={12.5} fill="#3A3A3A">{first}</text>
              <text x={cx} y={H - BOTTOM + 40} textAnchor="middle" fontSize={12.5} fontWeight={600} fill="#2B2B2B">{second}</text>
              <title>{`${bar.name}: ${count === null ? "no readings in this period" : `${count} OFF event${count === 1 ? "" : "s"}`}`}</title>
            </g>
          );
        })}
      </svg>
      {hovered && hover !== null ? (
        <div
          role="tooltip"
          data-testid="yoga-off-tooltip"
          className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-md bg-[#2E3B4B] px-3 py-2 text-[12px] leading-snug text-white shadow-lg"
          style={{ left: `${((LEFT + slot * hover + slot / 2) / W) * 100}%`, top: 0 }}
        >
          <p className="font-semibold">{hovered.name}</p>
          <p>
            <span className="mr-1.5 inline-block h-2 w-2 rounded-sm align-middle" style={{ background: RED }} />
            {hovered.offEvents === null ? "No readings in this period" : `OFF events: ${hovered.offEvents}`}
          </p>
        </div>
      ) : null}
      {loading ? <p className="absolute inset-0 flex items-center justify-center text-[14px] text-[#646465]">Reading the history…</p> : null}
    </div>
  );
}

interface YogaOffHistoryProps {
  /** The location: its name on the card and its slug in the API. */
  label: string;
  slug: string;
  devID: string;
  /** The purifiers of the location, shown as empty bars until the counts arrive. */
  purifiers: { name: string; sensor: string }[];
  live: boolean;
  /** The pop-up's own period; it is kept apart for each location and from the dashboard's picker. */
  selection: TimeSelection;
  onSelection: (next: TimeSelection) => void;
  onClose: () => void;
}

/**
 * Pop-up behind the info icon of a location's OFF count: how many separate
 * times each of its air purifiers went off in a period, as red bars.
 */
export function YogaOffHistory({ label, slug, devID, purifiers, live, selection, onSelection, onClose }: YogaOffHistoryProps) {
  const { preset } = selection;
  const { startTime, endTime } = selection.period;
  // What is being asked for; counts read for anything else are not shown under its name.
  const key = `${slug}/${preset}/${startTime}/${endTime}`;
  const [loaded, setLoaded] = useState<{ key: string; data: History } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Signed out: the layout only, nothing to read.
    if (!live) return;
    const controller = new AbortController();
    // A ready-made range follows the clock ("Current Month" ends now, not when it was picked).
    const period = preset === "custom" ? { startTime, endTime } : presetPeriod(preset, Date.now());
    fetchHistory(slug, period, controller.signal)
      .then((data) => {
        setLoaded({ key, data });
        setError(null);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError({ key, message: (e as Error)?.message || "Could not read the OFF history" });
      });
    return () => controller.abort();
  }, [live, slug, preset, startTime, endTime, key]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Escape first closes the open time panel; only then the pop-up.
      if (e.key === "Escape" && !document.querySelector('[data-testid="yoga-off-time-panel"]')) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Keyboard focus moves into the pop-up once, when it opens.
  useEffect(() => dialog.current?.focus(), []);

  const data = loaded?.key === key ? loaded.data : null;
  const failed = error?.key === key ? error.message : "";
  const loading = live && !data && !failed;
  const bars: YogaOffBar[] = data ? data.purifiers : purifiers.map((p) => ({ ...p, offEvents: null, readings: 0 }));
  const total = data ? data.purifiers.reduce((sum, p) => sum + (p.offEvents ?? 0), 0) : null;

  return (
    <div
      data-testid="yoga-off-overlay"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
      // Only a press on the dimmed backdrop itself closes the pop-up.
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={`${label}: OFF event history`}
        tabIndex={-1}
        data-testid="yoga-off-dialog"
        data-location={slug}
        data-device={data?.devID ?? devID}
        data-loading={loading}
        data-preset={preset}
        data-period={data ? `${data.period.startTime}/${data.period.endTime}` : ""}
        className="flex max-h-full w-full max-w-[1100px] flex-col overflow-y-auto rounded-lg bg-white p-5 text-[#2B2B2B] shadow-[0_12px_40px_rgba(0,0,0,0.3)] outline-none"
      >
        <div className="mb-4 flex shrink-0 items-center justify-between gap-4">
          <h2 data-testid="yoga-off-title" className="truncate text-[18px] font-semibold leading-none">
            {label}: Yoga Air Purifier OFF History
          </h2>
          <button
            type="button"
            aria-label="Close"
            data-testid="yoga-off-close"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[#2B2B2B] outline-none hover:bg-[#F3F4F6] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true">
              <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {failed ? (
          <p role="status" data-testid="yoga-off-error" className="mb-3 shrink-0 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">
            {failed}
          </p>
        ) : null}
        {!live ? (
          <p role="status" data-testid="yoga-off-signed-out" className="mb-3 shrink-0 rounded border border-[#F2D58A] bg-[#FFF8E1] px-3 py-1.5 text-[13px] text-[#7A5600]">
            Not signed in to IOsense, so no history is shown.
          </p>
        ) : null}

        <div className="shrink-0 rounded-md border border-[#E0E0E0] bg-white p-4">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="h-5 w-1 shrink-0 rounded-full" style={{ background: RED }} />
            <h3 className="truncate text-[17px] font-semibold leading-none">OFF Events per Air Purifier</h3>
          </div>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <TimePicker selection={selection} loading={loading} onChange={onSelection} idPrefix="yoga-off-time" panel="centered" />
            <p data-testid="yoga-off-total" data-value={total ?? ""} className="ml-auto flex h-[40px] items-center gap-2 rounded border border-[#E1E4E8] bg-[#F3F4F6] px-3 text-[13px]">
              <span className="font-semibold text-[#8D95A0]">Total OFF events :</span>
              <span className="font-semibold">{total ?? ""}</span>
            </p>
          </div>
          <OffBars bars={bars} loading={loading} />
          <p data-testid="yoga-off-note" className="mt-2 text-[12px] leading-snug text-[#646465]">
            {data ? `${describePeriod(data.period)}. ` : ""}
            Device {data?.devID ?? devID}. A purifier is OFF at {data?.onAbove ?? 60} mA or below. One OFF event is one unbroken OFF period, however many readings it holds.
          </p>
        </div>
      </div>
    </div>
  );
}
