"use client";

import { onRefresh } from "@/components/dashboard/refresh";
import { useEffect, useRef, useState } from "react";
import { ZONE_DETAILS, type ZoneDetailConfig, type ZoneSensor } from "@/services/dashboard/config";
import { dateField, describePeriod, monthName, presetPeriod, siteParts, type Period } from "@/services/dashboard/period";
import type { CalloutId } from "@/services/dashboard/types";
import {
  leakStatus,
  PERIODICITY_LABEL,
  periodicityFor,
  temperatureStatus,
  type LeakStatus,
  type TemperatureStatus,
  type ZoneTrend,
} from "@/services/dashboard/zone";
import { ChartMenu } from "./ChartMenu";
import { exportChart, type ExportFormat, type ExportTable } from "./chartExport";
import { TimePicker, type TimeSelection } from "./TimePicker";
import { TrendChart, type ChartSeries } from "./TrendChart";

const REFRESH_MS = 60_000;

interface Badge {
  label: string;
  image: string;
  color: string;
}

/** The shared status images, one per temperature status. */
const TEMPERATURE_BADGE: Record<TemperatureStatus, Badge> = {
  normal: { label: "Normal", image: "/dashboard/status-normal.svg", color: "#00A251" },
  hot: { label: "Hot", image: "/dashboard/status-hot.svg", color: "#D92D20" },
  cold: { label: "Cold", image: "/dashboard/status-cold.svg", color: "#1291D0" },
};
/** The shared status images of a water-leak detector, by D0 value 1 to 4. */
const LEAK_BADGE: Record<LeakStatus, Badge> = {
  healthy: { label: "Healthy", image: "/dashboard/leak-healthy.svg", color: "#00A251" },
  isolate: { label: "Isolate", image: "/dashboard/leak-isolate.svg", color: "#D92D20" },
  disable: { label: "Disable", image: "/dashboard/leak-disable.svg", color: "#D92D20" },
  alarm: { label: "Alarm", image: "/dashboard/leak-alarm.svg", color: "#D92D20" },
};
const LEAK_NAMES = ["", "Healthy", "Isolate", "Disable", "Alarm"];

/**
 * Where the badge sits inside its picture: each supplied image carries a soft
 * shadow in a transparent margin, so the frame is cut to the badge itself.
 */
const BADGE_FRAME = {
  climate: { width: 83, height: 27, left: -32.2, top: -2.7, imageWidth: 118, imageHeight: 55 },
  leak: { width: 93, height: 34, left: -11.25, top: -11.25, imageWidth: 116, imageHeight: 57 },
};

/** The lines of the trend chart for each kind of zone. */
const CHART_SERIES: Record<"climate" | "leak", ChartSeries[]> = {
  climate: [
    { key: "temperature", label: "Temperature", unit: "°C", color: "#F04E23", marker: "circle" },
    { key: "humidity", label: "Humidity", unit: "%", color: "#4B4FC6", marker: "diamond" },
  ],
  leak: [
    {
      key: "d0",
      label: "Status",
      unit: "",
      color: "#2E3B4B",
      marker: "circle",
      ticks: [0, 1, 2, 3, 4],
      step: true,
      tickLabel: (value) => LEAK_NAMES[value] ?? "",
      valueLabel: (value) => LEAK_NAMES[value] ?? `Unknown (${value})`,
    },
  ],
};
const CHART_TITLE = { climate: "Temperature & Humidity Trend", leak: "Status Trend" };

async function fetchZoneTrend(zone: CalloutId, period: Period, signal: AbortSignal, source = "/api/zone-trend"): Promise<ZoneTrend> {
  const res = await fetch(
    `${source}?${new URLSearchParams({ zone, start: String(period.startTime), end: String(period.endTime) })}`,
    { cache: "no-store", signal },
  );
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "Could not read the zone data");
  return json.data as ZoneTrend;
}

function Card({ title, testId, children }: { title: string; testId: string; children?: React.ReactNode }) {
  return (
    <div
      data-testid={testId}
      className="flex h-[58px] min-w-0 flex-1 basis-[200px] items-center justify-between gap-3 rounded-md border border-[#E0E0E0] bg-white px-4"
    >
      <span className="truncate text-[16px] text-[#646465]">{title}</span>
      {children}
    </div>
  );
}

const two = (n: number) => String(n).padStart(2, "0");

/** The chart's points as a table: the time each point stands for, then one column per line. */
function trendTable(data: ZoneTrend, sheetName: string, series: ChartSeries[]): ExportTable {
  const timeText = (time: number) => {
    const { year, month, day, hour } = siteParts(time);
    if (data.periodicity === "month") return `${monthName(month)} ${year}`;
    const date = `${two(day)} ${monthName(month)} ${year}`;
    return data.periodicity === "hour" ? `${date} ${two(hour)}:00` : date;
  };
  const cell = (s: ChartSeries, value: number | null | undefined) =>
    value === null || value === undefined ? null : s.valueLabel ? s.valueLabel(value) : Math.round(value * 100) / 100;
  return {
    sheetName,
    headers: ["Time", ...series.map((s) => (s.unit ? `${s.label} (${s.unit})` : s.label))],
    rows: data.points.map((p) => [timeText(p.time), ...series.map((s) => cell(s, p.values[s.key]))]),
  };
}

/** A sensor's latest value as its card shows it. A status code is shown whole, a measurement with two decimals. */
function valueText(sensor: ZoneSensor, value: number | null | undefined): string {
  if (value === null || value === undefined) return "";
  return sensor.unit ? `${value.toFixed(2)} ${sensor.unit}` : String(value);
}

/**
 * Pop-up of one zone or room of the floor plan: its status, the latest
 * reading of each of its sensors, and their trend. It has its own time
 * picker, which sets the period of the trend chart only; the dashboard's
 * picker neither sets nor follows it, and every pop-up starts from Today.
 */
export function ZoneDetail({
  zone,
  live,
  onClose,
  config = ZONE_DETAILS[zone],
  source,
}: {
  zone: CalloutId;
  live: boolean;
  onClose: () => void;
  /** A zone of another floor: its own title and sensors; left out, the 5th floor's zone. */
  config?: ZoneDetailConfig;
  /** Where that floor's zone data is read; left out, the 5th floor's. */
  source?: string;
}) {
  const series = CHART_SERIES[config.kind];
  // The pop-up's own period: Today, each time it is opened.
  const [selection, setSelection] = useState<TimeSelection>(() => ({
    preset: "today",
    period: presetPeriod("today", Date.now()),
  }));
  const [data, setData] = useState<ZoneTrend | null>(null);
  const [loading, setLoading] = useState(live);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDivElement>(null);
  // The chart's box: what "View In full Screen" enlarges and where the drawn chart is found.
  const trend = useRef<HTMLDivElement>(null);
  const [fullScreen, setFullScreen] = useState(false);
  const { preset } = selection;
  const { startTime, endTime } = selection.period;

  useEffect(() => {
    // Signed out: the layout only, nothing to read.
    if (!live) return;
    const controller = new AbortController();
    const load = async () => {
      // A ready-made range follows the clock ("Today" ends now, not when it was picked).
      const period = preset === "custom" ? { startTime, endTime } : presetPeriod(preset, Date.now());
      try {
        setData(await fetchZoneTrend(zone, period, controller.signal, source));
        setError("");
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error)?.message || "Could not read the zone data");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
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
  }, [zone, live, preset, startTime, endTime, source]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Escape first closes an open time panel or chart menu, or leaves full screen; only then the pop-up.
      if (e.key !== "Escape" || document.fullscreenElement) return;
      if (!document.querySelector('[data-testid="zone-time-panel"], [data-testid="zone-menu-list"]')) onClose();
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

  const toggleFullScreen = () => {
    const request = document.fullscreenElement ? document.exitFullscreen() : trend.current?.requestFullscreen();
    request?.catch(() => setError("Full screen is not available in this browser window"));
  };

  const download = (format: ExportFormat) => {
    if (!data) return;
    const day = (time: number) => dateField(time).replace(/\//g, "-");
    exportChart(format, {
      fileName: `${config.slug}-trend-${day(data.period.startTime)}_${day(data.period.endTime)}`,
      title: `${config.title}: ${CHART_TITLE[config.kind]}, ${describePeriod(data.period)} (${PERIODICITY_LABEL[data.periodicity]})`,
      legend: series.map((s) => ({ label: s.unit ? `${s.label} (${s.unit})` : s.label, color: s.color })),
      chart: trend.current?.querySelector<SVGSVGElement>('[data-testid="zone-chart"] svg[role="img"]') ?? null,
      table: trendTable(data, `${config.title} trend`.replace(/[\\/?*[\]:]/g, " "), series),
    }).catch((e) => setError((e as Error)?.message || "The download could not be made"));
  };

  const pick = (next: TimeSelection) => {
    // The old period's points are not shown under the new period's name.
    if (live) setLoading(true);
    setSelection(next);
  };

  const latest = (key: string) => data?.latest[key]?.value ?? null;
  // The status comes from the same reading its card shows: temperature for a room, D0 for a leak detector.
  let statusId: string | null = null;
  let badge: Badge | null = null;
  let statusWords = "";
  if (config.kind === "climate") {
    const status = temperatureStatus(latest("temperature"));
    statusId = status;
    badge = status ? TEMPERATURE_BADGE[status] : null;
  } else {
    const status = leakStatus(latest("d0"));
    statusId = status ?? (data ? "unavailable" : null);
    badge = status && status !== "unknown" ? LEAK_BADGE[status] : null;
    statusWords = status === "unknown" ? "Unknown" : status === null && data ? "Unavailable" : "";
  }
  const frame = BADGE_FRAME[config.kind];
  const legend = config.kind === "climate" ? Object.values(TEMPERATURE_BADGE) : Object.values(LEAK_BADGE);
  // While loading, the chart already says how the newly picked period will be drawn.
  const periodicity = loading || !data ? periodicityFor(selection.period) : data.periodicity;

  return (
    <div
      data-testid="zone-overlay"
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
        aria-label={config.title}
        tabIndex={-1}
        data-testid="zone-dialog"
        data-zone={zone}
        data-kind={config.kind}
        data-loading={loading}
        data-preset={preset}
        data-period={data ? `${data.period.startTime}/${data.period.endTime}` : ""}
        data-device={[...new Set(config.sensors.map((s) => s.devID))].join(",")}
        className="flex max-h-full w-full max-w-[1180px] flex-col overflow-y-auto rounded-lg bg-white p-5 text-[#2B2B2B] shadow-[0_12px_40px_rgba(0,0,0,0.3)] outline-none"
      >
        <div className="mb-4 flex shrink-0 items-center justify-between gap-4">
          <h2 data-testid="zone-title" className="text-[18px] font-semibold leading-none">{config.title}</h2>
          <button
            type="button"
            aria-label="Close"
            data-testid="zone-close"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[#2B2B2B] outline-none hover:bg-[#F3F4F6] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true">
              <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <ul className="mb-4 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 self-start rounded-lg border border-[#E3E3E3] px-3 py-2 text-[13px] text-[#323232]">
          <li>{config.kind === "climate" ? "Temperature Status:" : "Leak Status:"}</li>
          {legend.map((entry) => (
            <li key={entry.label} className="flex items-center gap-1.5">
              <span className="flex h-[14px] w-[14px] items-center justify-center rounded-full border-2" style={{ borderColor: entry.color }}>
                <span className="h-[6px] w-[6px] rounded-full" style={{ background: entry.color }} />
              </span>
              {entry.label}
            </li>
          ))}
        </ul>

        {error ? (
          <p role="status" data-testid="zone-error" className="mb-3 shrink-0 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">
            {error}
          </p>
        ) : null}

        <div className="mb-4 flex shrink-0 flex-wrap gap-3">
          <Card title="Status" testId="zone-status">
            {badge ? (
              <span data-status={statusId} className="relative block shrink-0" style={{ width: frame.width, height: frame.height }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a small local SVG, as supplied */}
                <img
                  src={badge.image}
                  alt={badge.label}
                  width={frame.imageWidth}
                  height={frame.imageHeight}
                  className="absolute max-w-none"
                  style={{ left: frame.left, top: frame.top }}
                />
              </span>
            ) : statusWords ? (
              <span data-status={statusId} className="shrink-0 rounded border border-[#D6D3D3] px-3 py-1.5 text-[14px] font-semibold text-[#646465]">
                {statusWords}
              </span>
            ) : null}
          </Card>
          {config.sensors.map((sensor) => (
            <Card key={sensor.key} title={sensor.label} testId={`zone-${sensor.key}`}>
              <span className="shrink-0 text-[20px] font-semibold leading-none">{valueText(sensor, data?.latest[sensor.key]?.value)}</span>
            </Card>
          ))}
        </div>

        <div ref={trend} data-testid="zone-trend" className="shrink-0 rounded-md border border-[#E0E0E0] bg-white p-4">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="text-[17px] font-semibold leading-none">{CHART_TITLE[config.kind]}</h3>
            <ChartMenu
              fullScreen={fullScreen}
              onFullScreen={toggleFullScreen}
              onDownload={download}
              canDownload={!loading && !!data && data.points.length > 0}
            />
          </div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <TimePicker selection={selection} loading={false} onChange={pick} idPrefix="zone-time" hideCustom panel="centered" />
            <p
              data-testid="zone-periodicity"
              className="flex h-[40px] items-center gap-2 rounded border border-[#E1E4E8] bg-[#F3F4F6] px-3 text-[13px]"
            >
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
