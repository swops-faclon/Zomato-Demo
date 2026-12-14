"use client";

import { onRefresh } from "@/components/dashboard/refresh";
import { useEffect, useRef, useState } from "react";
import { ENERGY_SOURCES, type EnergySource, type EnergyTrend } from "@/services/dashboard/energy";
import { dateField, describePeriod, monthName, presetLabel, presetPeriod, siteParts, type Period } from "@/services/dashboard/period";
import { PERIODICITY_LABEL, periodicityFor } from "@/services/dashboard/zone";
import { ChartMenu } from "./ChartMenu";
import { ChartSettings, type ChartOptions } from "./ChartSettings";
import { exportChart, type ExportFormat } from "./chartExport";
import { TimePicker, type TimeSelection } from "./TimePicker";
import { TrendChart, type ChartSeries } from "./TrendChart";

const REFRESH_MS = 60_000;

/** One chart's own settings: its options and, while not linked, its own period. */
export interface EnergyChartPrefs extends ChartOptions {
  selection: TimeSelection;
}
/** What is remembered for one incomer: the feed last looked at, and each feed's chart apart. */
export interface EnergyPrefs {
  source: EnergySource;
  charts: Record<EnergySource, EnergyChartPrefs>;
}

/** A chart as it is first opened: its own time picker on Today, points and legend drawn. */
export function defaultEnergyPrefs(now: number): EnergyPrefs {
  const chart = (): EnergyChartPrefs => ({
    linked: false,
    points: true,
    labels: false,
    legends: true,
    gradient: false,
    selection: { preset: "today", period: presetPeriod("today", now) },
  });
  return { source: "eb", charts: { eb: chart(), dg: chart() } };
}

const SERIES_COLOR: Record<EnergySource, string> = { eb: "#4B4FC6", dg: "#F04E23" };
const two = (n: number) => String(n).padStart(2, "0");

async function fetchEnergyTrend(api: string, devID: string, source: EnergySource, period: Period, signal: AbortSignal): Promise<EnergyTrend> {
  const res = await fetch(
    `${api}?${new URLSearchParams({ meter: devID, source, start: String(period.startTime), end: String(period.endTime) })}`,
    { cache: "no-store", signal },
  );
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "Could not read the energy data");
  return json.data as EnergyTrend;
}

/** A labelled choice in the look of the time picker: a grey box, the label, and the value on a white pill. */
function Dropdown({
  label,
  testId,
  value,
  options,
  onChange,
}: {
  label: string;
  testId: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex h-[40px] items-center gap-2 rounded border border-[#E1E4E8] bg-[#F3F4F6] pl-3 pr-1.5 text-[13px]">
      <span className="shrink-0 font-semibold text-[#8D95A0]">{label} :</span>
      <span className="relative flex items-center">
        <select
          data-testid={testId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-[28px] cursor-pointer appearance-none rounded border border-[#D5D9DE] bg-white pl-3 pr-8 text-[13px] font-semibold text-[#2B2B2B] outline-none transition-colors hover:border-[#9AA1AB] focus-visible:border-[#2E3B4B] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/25"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <svg viewBox="0 0 12 12" aria-hidden="true" className="pointer-events-none absolute right-2.5 h-3 w-3 text-[#646465]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 4.5 6 8l3.5-3.5" />
        </svg>
      </span>
    </label>
  );
}

interface EnergyDetailProps {
  /** The incomer: its name in the source table and its energy meter. */
  label: string;
  devID: string;
  live: boolean;
  prefs: EnergyPrefs;
  onPrefs: (next: EnergyPrefs) => void;
  /** The dashboard's own time picker, which a linked chart follows. */
  global: TimeSelection;
  onClose: () => void;
  /** Where the trend is read from; another floor gives its own (same answer shape). The 5th floor's when not given. */
  api?: string;
  /**
   * The name of the meter's one feed (a design's energy meter reads one energy counter): no Source choice and
   * the chart is named so. Not given: the incomer's EB and DG feeds, as the 5th floor's source table.
   */
  feed?: string;
}

/**
 * Pop-up of one incomer of the source table: the energy it drew from the grid
 * (EB) or the generator (DG) over time. Each feed's chart keeps its own
 * settings; linked, it follows the dashboard's time picker, otherwise its own.
 */
export function EnergyDetail({ label, devID, live, prefs, onPrefs, global, onClose, api = "/api/energy-trend", feed }: EnergyDetailProps) {
  // One feed: its chart keeps the settings of the first feed's.
  const source: EnergySource = feed ? "eb" : prefs.source;
  const chart = prefs.charts[source];
  const selection = chart.linked ? global : chart.selection;
  const { preset } = selection;
  const { startTime, endTime } = selection.period;
  // What is being asked for; data read for anything else is not shown under its name.
  const key = `${devID}/${source}/${preset}/${startTime}/${endTime}`;
  const [loaded, setLoaded] = useState<{ key: string; data: EnergyTrend } | null>(null);
  const [error, setError] = useState("");
  const [fullScreen, setFullScreen] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const trend = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Signed out: the layout only, nothing to read.
    if (!live) return;
    const controller = new AbortController();
    const load = async () => {
      // A ready-made range follows the clock ("Today" ends now, not when it was picked).
      const period = preset === "custom" ? { startTime, endTime } : presetPeriod(preset, Date.now());
      try {
        const data = await fetchEnergyTrend(api, devID, source, period, controller.signal);
        setLoaded({ key, data });
        setError("");
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error)?.message || "Could not read the energy data");
      }
    };
    void load();
    const timer = setInterval(load, REFRESH_MS);
    // Also when the page's refresh button is pressed.
    const off = onRefresh(() => void load());
    return () => {
      controller.abort();
      clearInterval(timer);
      off();
    };
  }, [live, api, devID, source, preset, startTime, endTime, key]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Escape first closes an open panel or menu, or leaves full screen; only then the pop-up.
      if (e.key !== "Escape" || document.fullscreenElement) return;
      const inner = '[data-testid="energy-time-panel"], [data-testid="energy-menu-list"], [data-testid="energy-settings-list"]';
      if (!document.querySelector(inner)) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Keyboard focus moves into the pop-up once, when it opens.
  useEffect(() => dialog.current?.focus(), []);

  useEffect(() => {
    const onChange = () => setFullScreen(document.fullscreenElement === trend.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const data = loaded?.key === key ? loaded.data : null;
  const loading = live && !data && !error;
  const periodicity = data ? data.periodicity : periodicityFor(selection.period);
  const sourceName = ENERGY_SOURCES.find((s) => s.id === source)!;
  const seriesName = feed ?? sourceName.series;
  const series: ChartSeries[] = [{ key: "value", label: seriesName, unit: "kWh", color: SERIES_COLOR[source], marker: "circle", floor: 0 }];
  const title = `${seriesName} Trend`;

  const setChart = (next: Partial<EnergyChartPrefs>) =>
    onPrefs({ ...prefs, charts: { ...prefs.charts, [source]: { ...chart, ...next } } });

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
    exportChart(format, {
      fileName: `${devID}-${feed ? "" : `${source}-`}consumption-${day(data.period.startTime)}_${day(data.period.endTime)}`,
      title: `${label}: ${title}, ${describePeriod(data.period)} (${PERIODICITY_LABEL[data.periodicity]})`,
      legend: [{ label: `${seriesName} (kWh)`, color: SERIES_COLOR[source] }],
      chart: trend.current?.querySelector<SVGSVGElement>('[data-testid="zone-chart"] svg[role="img"]') ?? null,
      table: {
        sheetName: feed ? "Energy consumption" : `${sourceName.label} consumption`,
        headers: ["Time", `${seriesName} (kWh)`],
        rows: data.points.map((p) => [timeText(p.time), p.values.value === null ? null : Math.round(p.values.value * 100) / 100]),
      },
    }).catch((e) => setError((e as Error)?.message || "The download could not be made"));
  };

  return (
    <div
      data-testid="energy-overlay"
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
        aria-label={label}
        tabIndex={-1}
        data-testid="energy-dialog"
        data-device={devID}
        data-source={source}
        data-sensor={data?.sensor ?? ""}
        data-linked={chart.linked}
        data-loading={loading}
        data-preset={preset}
        data-period={data ? `${data.period.startTime}/${data.period.endTime}` : ""}
        className="flex max-h-full w-full max-w-[1180px] flex-col overflow-y-auto rounded-lg bg-white p-5 text-[#2B2B2B] shadow-[0_12px_40px_rgba(0,0,0,0.3)] outline-none"
      >
        <div className="mb-4 flex shrink-0 items-center justify-between gap-4">
          <h2 data-testid="energy-title" className="truncate text-[18px] font-semibold leading-none">{label}</h2>
          <button
            type="button"
            aria-label="Close"
            data-testid="energy-close"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[#2B2B2B] outline-none hover:bg-[#F3F4F6] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true">
              <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {error ? (
          <p role="status" data-testid="energy-error" className="mb-3 shrink-0 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">
            {error}
          </p>
        ) : null}

        <div ref={trend} data-testid="energy-trend" className="shrink-0 rounded-md border border-[#E0E0E0] bg-white p-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="h-5 w-1 shrink-0 rounded-full" style={{ background: SERIES_COLOR[source] }} />
              <h3 data-testid="energy-chart-title" className="truncate text-[17px] font-semibold leading-none">{title}</h3>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <ChartSettings idPrefix="energy" options={chart} onChange={(next) => setChart(next)} />
              <ChartMenu
                idPrefix="energy"
                fullScreen={fullScreen}
                onFullScreen={toggleFullScreen}
                onDownload={download}
                canDownload={!loading && !!data && data.points.length > 0}
              />
            </div>
          </div>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            {feed ? null : (
              <Dropdown
                label="Source"
                testId="energy-source"
                value={source}
                options={ENERGY_SOURCES.map((s) => ({ value: s.id, label: s.label }))}
                onChange={(value) => onPrefs({ ...prefs, source: value as EnergySource })}
              />
            )}
            {/* The incomers carry one mapped parameter per feed: the energy counter the table reads. */}
            <Dropdown
              label="Parameter"
              testId="energy-parameter"
              value="consumption"
              options={[{ value: "consumption", label: "Energy Consumption (kWh)" }]}
              onChange={() => undefined}
            />
            {chart.linked ? (
              // Linked: the dashboard's picker is the only one; its range is shown, not a second picker.
              <p
                data-testid="energy-linked-range"
                className="flex h-[40px] min-w-0 items-center gap-2 rounded border border-[#E1E4E8] bg-[#F3F4F6] px-3 text-[13px]"
              >
                <span className="shrink-0 font-semibold text-[#8D95A0]">Global Time Picker :</span>
                <span className="shrink-0 rounded bg-[#2E3B4B] px-2 py-1 text-[12px] font-semibold leading-none text-white">{presetLabel(preset)}</span>
                <span className="truncate">{describePeriod(selection.period)}</span>
              </p>
            ) : (
              <TimePicker
                selection={chart.selection}
                loading={false}
                onChange={(next) => setChart({ selection: next })}
                idPrefix="energy-time"
                hideCustom
                panel="centered"
              />
            )}
            <p
              data-testid="energy-periodicity"
              className="ml-auto flex h-[40px] items-center gap-2 rounded border border-[#E1E4E8] bg-[#F3F4F6] px-3 text-[13px]"
            >
              <span className="font-semibold text-[#8D95A0]">Periodicity :</span>
              {PERIODICITY_LABEL[periodicity]}
            </p>
          </div>
          <TrendChart
            points={data ? data.points : []}
            series={series}
            periodicity={periodicity}
            loading={loading}
            showPoints={chart.points}
            showLabels={chart.labels}
            showLegend={chart.legends}
            gradient={chart.gradient}
          />
        </div>
      </div>
    </div>
  );
}
