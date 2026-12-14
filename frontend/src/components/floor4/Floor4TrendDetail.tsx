"use client";

import { useFloor } from "@/components/floors/FloorContext";
import { useEffect, useRef, useState } from "react";
import { ChartMenu } from "@/components/dashboard/ChartMenu";
import { exportChart, type ExportFormat } from "@/components/dashboard/chartExport";
import { onRefresh } from "@/components/dashboard/refresh";
import { TimePicker, type TimeSelection } from "@/components/dashboard/TimePicker";
import { TrendChart, type ChartSeries } from "@/components/dashboard/TrendChart";
import type { Floor4Trend } from "@/services/dashboard/floor4Trend";
import { dateField, describePeriod, monthName, presetPeriod, siteParts, type Period } from "@/services/dashboard/period";
import { PERIODICITY_LABEL, periodicityFor } from "@/services/dashboard/zone";

const REFRESH_MS = 60_000;
const LINES = [
  { color: "#F04E23", marker: "circle" as const },
  { color: "#4B4FC6", marker: "diamond" as const },
  { color: "#008542", marker: "circle" as const },
  { color: "#008DD2", marker: "diamond" as const },
  { color: "#B66363", marker: "circle" as const },
  { color: "#7A5AF8", marker: "diamond" as const },
  { color: "#40566D", marker: "circle" as const },
  { color: "#D6A614", marker: "diamond" as const },
];

/** One reading of the element: a card with its value now, and a line of the chart. */
export interface TrendLine {
  /** The element's id on the layout. */
  id: string;
  label: string;
  unit: string;
  /** The value on the page now, as text; empty when there is none. */
  now: string;
}

async function fetchTrend(api: string, ids: string[], period: Period, signal: AbortSignal): Promise<Floor4Trend> {
  const res = await fetch(`${api}/trend?${new URLSearchParams({ ids: ids.join(","), start: String(period.startTime), end: String(period.endTime) })}`, { cache: "no-store", signal });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "Could not read the trend");
  return json.data as Floor4Trend;
}

const two = (n: number) => String(n).padStart(2, "0");

/**
 * Pop-up of one data card or element of the 4th floor, as the 5th floor's pop-ups are: the value of
 * each of its mapped readings and their trend as a line chart. It has its own time picker (Today each
 * time it opens), apart from the page's. `lines` are the mapped readings only; with none, it says so
 * and reads nothing.
 */
export function Floor4TrendDetail({ title, lines, live, start, onClose }: { title: string; lines: TrendLine[]; live: boolean; /** The period it opens with, for an element with its own time settings (the page's, or its own); left out, Today. */ start?: TimeSelection; onClose: () => void }) {
  const { api, name: floorName } = useFloor();
  // The start of an exported file's name: "4th-floor" for the 4th Floor.
  const fileStem = floorName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "floor";
  const [selection, setSelection] = useState<TimeSelection>(() => start ?? { preset: "today", period: presetPeriod("today", Date.now()) });
  const reads = live && lines.length > 0;
  const [data, setData] = useState<Floor4Trend | null>(null);
  const [loading, setLoading] = useState(reads);
  const [error, setError] = useState("");
  const [fullScreen, setFullScreen] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const trend = useRef<HTMLDivElement>(null);
  const { preset } = selection;
  const { startTime, endTime } = selection.period;
  const ids = lines.map((l) => l.id).join(",");

  useEffect(() => {
    if (!reads) return;
    const controller = new AbortController();
    const load = async () => {
      const period = preset === "custom" ? { startTime, endTime } : presetPeriod(preset, Date.now());
      try {
        setData(await fetchTrend(api, ids.split(","), period, controller.signal));
        setError("");
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error)?.message || "Could not read the trend");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    const timer = setInterval(load, REFRESH_MS);
    const off = onRefresh(() => void load());
    return () => {
      controller.abort();
      clearInterval(timer);
      off();
    };
  }, [reads, ids, preset, startTime, endTime, api]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Escape first closes an open time panel or chart menu, or leaves full screen; only then the pop-up.
      if (e.key !== "Escape" || document.fullscreenElement) return;
      if (!document.querySelector('[data-testid="f4-trend-time-panel"], [data-testid="f4-trend-menu-list"]')) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  useEffect(() => dialog.current?.focus(), []);
  useEffect(() => {
    const onChange = () => setFullScreen(document.fullscreenElement === trend.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const series: ChartSeries[] = lines.slice(0, LINES.length).map((l, i) => ({ key: l.id, label: l.label, unit: l.unit, ...LINES[i] }));
  const periodicity = loading || !data ? periodicityFor(selection.period) : data.periodicity;
  const named = (s: ChartSeries) => (s.unit ? `${s.label} (${s.unit})` : s.label);

  const toggleFullScreen = () => {
    const request = document.fullscreenElement ? document.exitFullscreen() : trend.current?.requestFullscreen();
    request?.catch(() => setError("Full screen is not available in this browser window"));
  };
  const download = (format: ExportFormat) => {
    if (!data) return;
    const day = (time: number) => dateField(time).replace(/\//g, "-");
    const timeText = (time: number) => {
      const { year, month, day: d, hour } = siteParts(time);
      if (data.periodicity === "month") return `${monthName(month)} ${year}`;
      const date = `${two(d)} ${monthName(month)} ${year}`;
      return data.periodicity === "hour" ? `${date} ${two(hour)}:00` : date;
    };
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "element";
    exportChart(format, {
      fileName: `${fileStem}-${slug}-trend-${day(data.period.startTime)}_${day(data.period.endTime)}`,
      title: `${title}: Trend, ${describePeriod(data.period)} (${PERIODICITY_LABEL[data.periodicity]})`,
      legend: series.map((s) => ({ label: named(s), color: s.color })),
      chart: trend.current?.querySelector<SVGSVGElement>('[data-testid="zone-chart"] svg[role="img"]') ?? null,
      table: {
        sheetName: `${title} trend`.replace(/[\\/?*[\]:]/g, " ").slice(0, 31),
        headers: ["Time", ...series.map(named)],
        rows: data.points.map((p) => [timeText(p.time), ...series.map((s) => (p.values[s.key] === null || p.values[s.key] === undefined ? null : Math.round((p.values[s.key] as number) * 100) / 100))]),
      },
    }).catch((e) => setError((e as Error)?.message || "The download could not be made"));
  };

  return (
    <div data-testid="f4-trend-overlay" className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-testid="f4-trend-dialog"
        data-elements={ids}
        data-loading={loading}
        data-preset={preset}
        data-period={data ? `${data.period.startTime}/${data.period.endTime}` : ""}
        className="flex max-h-full w-full max-w-[1180px] flex-col overflow-y-auto rounded-lg bg-white p-5 text-[#2B2B2B] shadow-[0_12px_40px_rgba(0,0,0,0.3)] outline-none"
      >
        <div className="mb-4 flex shrink-0 items-center justify-between gap-4">
          <h2 data-testid="f4-trend-title" className="text-[18px] font-semibold leading-none">{title}</h2>
          <button type="button" aria-label="Close" data-testid="f4-trend-close" onClick={onClose} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[#2B2B2B] outline-none hover:bg-[#F3F4F6] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40">
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true">
              <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {error ? <p role="status" data-testid="f4-trend-error" className="mb-3 shrink-0 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">{error}</p> : null}
        {lines.length === 0 ? (
          <p role="status" data-testid="f4-trend-unmapped" className="mb-3 shrink-0 rounded border border-[#F2D58A] bg-[#FFF8E1] px-3 py-1.5 text-[13px] text-[#7A5600]">Nothing is mapped to this element yet. Map it in EDIT to see its value and its trend here.</p>
        ) : (
          <div className="mb-4 flex shrink-0 flex-wrap gap-3">
            {lines.map((l) => (
              <div key={l.id} data-testid={`f4-trend-now-${l.id}`} className="flex h-[58px] min-w-0 flex-1 basis-[200px] items-center justify-between gap-3 rounded-md border border-[#E0E0E0] bg-white px-4">
                <span className="truncate text-[16px] text-[#646465]">{l.label}</span>
                <span className="shrink-0 text-[20px] font-semibold leading-none">{l.now}</span>
              </div>
            ))}
          </div>
        )}
        <div ref={trend} data-testid="f4-trend-chart" className="shrink-0 rounded-md border border-[#E0E0E0] bg-white p-4">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="text-[17px] font-semibold leading-none">Trend</h3>
            <ChartMenu fullScreen={fullScreen} onFullScreen={toggleFullScreen} onDownload={download} canDownload={!loading && !!data && data.points.length > 0} idPrefix="f4-trend" />
          </div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <TimePicker selection={selection} loading={false} onChange={(next) => { if (reads) setLoading(true); setSelection(next); }} idPrefix="f4-trend-time" hideCustom panel="centered" />
            <p data-testid="f4-trend-periodicity" className="flex h-[40px] items-center gap-2 rounded border border-[#E1E4E8] bg-[#F3F4F6] px-3 text-[13px]">
              <span className="font-semibold text-[#8D95A0]">Periodicity :</span>
              {PERIODICITY_LABEL[periodicity]}
            </p>
          </div>
          <TrendChart points={loading || !data ? [] : data.points} series={series} periodicity={periodicity} loading={loading} />
        </div>
      </div>
    </div>
  );
}
