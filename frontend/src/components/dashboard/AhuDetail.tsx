"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { AhuTrend } from "@/services/dashboard/ahu";
import { presetPeriod, type Period } from "@/services/dashboard/period";
import { runSlug } from "@/services/dashboard/runStatus";
import { periodicityFor } from "@/services/dashboard/zone";
import type { RunStatusItem, StatusItem } from "@/services/dashboard/types";
import { FanMark, NOT_MAPPED, Row, RunBadge, upToOne, usable } from "./AhuParts";
import { CsuUnitHeader, CsuUnitView, isCsu } from "./CsuUnitView";
import { AhuUnitHeader, AhuUnitView, isMapped } from "./AhuUnitView";
import { TimePicker, type TimeSelection } from "./TimePicker";
import { TrendChart, type ChartSeries } from "./TrendChart";

/** A parameter of the reference layout that is not mapped: its row, with no value and no badge. */
function Unmapped({ name }: { name: ReactNode }) {
  return (
    <Row name={name}>
      <span className="font-normal text-[#9AA1AB]" title="No device or sensor is mapped to this parameter yet">{NOT_MAPPED}</span>
    </Row>
  );
}

/**
 * The unit of the first layout (now only the CSU pop-up), seen from the side.
 * While it runs, the fan turns and air moves through it from left to right.
 */
function UnitDiagram({ running }: { running: boolean }) {
  return (
    <svg viewBox="0 0 660 190" role="img" aria-label={running ? "Air handling unit, running" : "Air handling unit, stopped"} data-testid="ahu-diagram" data-running={running} className="h-auto w-full max-w-[660px]">
      <defs>
        <pattern id="ahu-mesh" width="7" height="7" patternUnits="userSpaceOnUse">
          <rect width="7" height="7" fill="#8FA3BD" />
          <path d="M0 0l7 7M7 0L0 7" stroke="#DCE6F2" strokeWidth="1.4" />
        </pattern>
      </defs>
      <rect x="105" y="20" width="430" height="150" fill="#EAF3FE" />
      <rect x="105" y="20" width="5" height="150" fill="#D5E0EE" />
      <rect x="530" y="20" width="5" height="150" fill="#D5E0EE" />
      {/* Inlet and outlet */}
      <rect x="50" y="30" width="55" height="130" fill="#A3BCD8" />
      <rect x="45" y="26" width="5" height="138" fill="#D5E0EE" />
      <rect x="535" y="30" width="55" height="130" fill="#A3BCD8" />
      <rect x="590" y="26" width="5" height="138" fill="#D5E0EE" />
      {/* Filter, cooling coil, heating coil */}
      <rect x="132" y="24" width="34" height="142" fill="#D5E0EE" />
      <rect x="135" y="27" width="28" height="136" fill="url(#ahu-mesh)" />
      <rect x="190" y="24" width="34" height="142" fill="#D5E0EE" />
      <path d="M204 32c12 7-10 12 0 19s-10 12 0 19-10 12 0 19-10 12 0 19-10 12 0 19-10 12 0 19" fill="none" stroke="#4F9BF5" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="240" y="24" width="34" height="142" fill="#D5E0EE" />
      <path d="M254 32c12 7-10 12 0 19s-10 12 0 19-10 12 0 19-10 12 0 19-10 12 0 19-10 12 0 19" fill="none" stroke="#F27A7A" strokeWidth="2.4" strokeLinecap="round" />
      {/* Fan */}
      <circle cx="405" cy="95" r="70" fill="#C6D5EA" />
      <circle cx="405" cy="95" r="56" fill="#3B4658" />
      <g className={running ? "ahu-fan-run" : undefined} style={{ transformOrigin: "405px 95px" }}>
        {[0, 40, 80, 120, 160, 200, 240, 280, 320].map((a) => (
          <path key={a} transform={`rotate(${a} 405 95)`} d="M405 95c7-14 7-30-2-46-11 2-19 9-22 19 5 12 13 21 24 27z" fill="#8FA4C4" />
        ))}
      </g>
      <circle cx="405" cy="95" r="18" fill="#C6D5EA" />
      {/* Air moving through the unit, only while it runs */}
      {running ? (
        <g data-testid="ahu-airflow" fill="none" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          {[52, 95, 138].map((y, row) =>
            [0, 1, 2].map((n) => (
              <path key={`${y}-${n}`} d={`M-14 ${y}h18m-7-6 7 6-7 6`} className="ahu-air" style={{ animationDelay: `${n * 0.8 + row * 0.27}s` }} />
            )),
          )}
        </g>
      ) : null}
    </svg>
  );
}

/** A shared axis for the two temperature lines: five round values that hold every point of both, and the set point. */
function sharedTicks(points: AhuTrend["points"], setpoint: number | null): number[] | undefined {
  const values = points.flatMap((p) => Object.values(p.values)).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (!values.length) return undefined;
  if (setpoint !== null) values.push(setpoint);
  const low = Math.floor(Math.min(...values));
  const high = Math.ceil(Math.max(...values));
  const step = Math.max(1, Math.ceil((high - low) / 4));
  return [0, 1, 2, 3, 4].map((i) => low + i * step);
}

async function fetchTrend(unit: string, period: Period, signal: AbortSignal): Promise<AhuTrend> {
  const res = await fetch(`/api/ahu-trend?${new URLSearchParams({ unit, start: String(period.startTime), end: String(period.endTime) })}`, { cache: "no-store", signal });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "Could not read the temperature trend");
  return json.data as AhuTrend;
}

const REFRESH_MS = 60_000;

const SERIES: ChartSeries[] = [
  { key: "supply", label: "Supply Air Temperature", unit: "°C", color: "#1D6FE0", marker: "circle" },
  { key: "return", label: "Return Air Temperature", unit: "°C", color: "#EF4444", marker: "circle" },
];

interface AhuDetailProps {
  /** Name and place of the equipment. */
  title: string;
  place: string;
  /** The box of the card: its operating mode (AHU) or panel state (CSU), as the dashboard reads it. */
  item: StatusItem;
  /** The equipment's run-status reading. */
  run: RunStatusItem | undefined;
  live: boolean;
  onClose: () => void;
}

/**
 * Pop-up dashboard of one AHU or of the CSU, opened by the arrow of its box.
 * A unit whose sensors are mapped (AHU 1, AHU 2) uses the layout of
 * AhuUnitView: heading with status and mode, four key numbers, the unit's
 * picture with each reading on its part, and the chart of its supply and
 * return air temperature over the pop-up's own period, with the return air
 * set point as a dashed line. The CSU uses the same layout from its own
 * readings (CsuUnitView): BTU meter numbers, the unit with its read-only
 * switch and trip indication, and the chart of its two BTU temperatures.
 * A unit with nothing mapped falls
 * back to the first layout, drawn without values.
 */
export function AhuDetail({ title, place, item, run, live, onClose }: AhuDetailProps) {
  // The pop-up's own period, apart from the dashboard's; it is ready for the chart once its sensors are mapped.
  const [selection, setSelection] = useState<TimeSelection>(() => ({ preset: "today", period: presetPeriod("today", Date.now()) }));
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Escape first closes the open time panel; only then the pop-up.
      if (e.key === "Escape" && !document.querySelector('[data-testid="ahu-time-panel"]')) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Keyboard focus moves into the pop-up once, when it opens.
  useEffect(() => dialog.current?.focus(), []);

  const status = live ? (run?.status ?? null) : null;
  const running = status === "on";

  // The chart: read for a unit that has two temperatures to chart (an AHU's supply and return air, the CSU's BTU temperatures), over the pop-up's own period.
  const unit = run && (run.card || run.csu) ? runSlug(run.label) : null;
  const { preset } = selection;
  const { startTime, endTime } = selection.period;
  const key = `${unit}/${preset}/${startTime}/${endTime}`;
  const [loaded, setLoaded] = useState<{ key: string; data: AhuTrend } | null>(null);
  const [trendError, setTrendError] = useState<{ key: string; message: string } | null>(null);
  useEffect(() => {
    if (!live || !unit) return;
    const controller = new AbortController();
    const load = () => {
      // A ready-made range follows the clock ("Today" ends now, not when it was picked).
      const period = preset === "custom" ? { startTime, endTime } : presetPeriod(preset, Date.now());
      fetchTrend(unit, period, controller.signal)
        .then((data) => {
          setLoaded({ key, data });
          setTrendError(null);
        })
        .catch((e) => {
          if (!controller.signal.aborted) setTrendError({ key, message: (e as Error)?.message || "Could not read the temperature trend" });
        });
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [live, unit, preset, startTime, endTime, key]);
  // Data read for another period is not shown under this one's name.
  const trend = loaded?.key === key ? loaded.data : null;
  const trendFailed = trendError?.key === key ? trendError.message : "";
  const trendLoading = live && !!unit && !trend && !trendFailed;
  const mapped = isMapped(run) ? run : null;
  const csu = isCsu(run) ? run : null;
  // The return air set point: a level across the chart, when it is read.
  const setpointValue = mapped?.parameters.returnSetpoint.value;
  const setpoint = live && usable(setpointValue) ? setpointValue : null;
  const ticks = trend ? sharedTicks(trend.points, mapped ? setpoint : null) : undefined;
  // The CSU's two lines are its BTU temperatures.
  const series = SERIES.map((line, i) => ({ ...line, ...(csu ? { label: `BTU Temperature ${i + 1}` } : null), ticks }));
  const controls = (
    <>
      <TimePicker selection={selection} loading={trendLoading} onChange={setSelection} idPrefix="ahu-time" panel="centered" />
      <div className="flex shrink-0 items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- small static logo */}
        <img src="/dashboard/eternal-logo.png" alt="eternal" width={2678} height={880} className="h-[40px] w-auto mix-blend-multiply" />
        <button
          type="button"
          aria-label="Close"
          data-testid="ahu-close"
          onClick={onClose}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[#2B2B2B] outline-none hover:bg-[#F3F4F6] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true">
            <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </>
  );
  return (
    <div
      data-testid="ahu-overlay"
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
        aria-label={`${title}, ${place}`}
        tabIndex={-1}
        data-testid="ahu-dialog"
        data-device={run?.devID ?? ""}
        data-sensor={run?.sensor ?? ""}
        data-status={status ?? "unavailable"}
        className="flex max-h-full w-full max-w-[1500px] flex-col gap-3 overflow-y-auto rounded-lg bg-[#EFEFEF] p-3 text-[#2B2B2B] shadow-[0_12px_40px_rgba(0,0,0,0.3)] outline-none"
      >
        {mapped ? (
          <>
            <AhuUnitHeader title={title} place={place} run={mapped} live={live} status={status} controls={controls} />
            <AhuUnitView run={mapped} live={live} status={status} />
          </>
        ) : csu ? (
          <>
            <CsuUnitHeader title={title} place={place} run={csu} live={live} status={status} controls={controls} />
            <CsuUnitView run={csu} live={live} status={status} />
          </>
        ) : (
          <>
            <div className="flex shrink-0 items-center justify-between gap-4 rounded bg-white px-4 py-2">{controls}</div>

            <div className="grid shrink-0 grid-cols-1 gap-3 lg:grid-cols-[24fr_24fr_49fr]">
              {/* A running unit: red frame and pale red heading, as in the supplied design. */}
              <section data-testid="ahu-unit-card" data-running={running} className={`overflow-hidden rounded border-2 bg-white ${running ? "border-[#FF8080]" : "border-[#8C8C8C]"}`}>
                <div className={`flex items-center justify-between gap-3 px-3.5 py-4 ${running ? "bg-[#FFF1F1]" : "bg-[#F0F0F0]"}`}>
                  <div className="min-w-0">
                    <h2 data-testid="ahu-title" className="truncate text-[22px] leading-tight">{title}</h2>
                    <p data-testid="ahu-place" className="mt-1.5 truncate text-[15px]">{place}</p>
                  </div>
                  <FanMark running={running} hub={running ? "#FFF1F1" : "#F0F0F0"} />
                </div>
                <Row name="Status" testId="ahu-status">
                  <RunBadge status={status} live={live} title={run ? `${run.devID} / ${run.sensor}: ${run.value}` : undefined} />
                </Row>
                <Row name="Control Mode" testId="ahu-mode">
                  {live && item.state ? item.state : <span className="font-normal text-[#9AA1AB]">{live ? "Unavailable" : NOT_MAPPED}</span>}
                </Row>
                <Unmapped name="Return Air Temp" />
                <Unmapped name="Supply Air Temp" />
                <Unmapped name="ΔT" />
              </section>

              {/* No device or sensor is mapped to these parameters: the rows are drawn without a value. */}
              <section data-testid="ahu-parameters" data-mapped="false" className="rounded bg-white">
                <div className="grid grid-cols-2">
                  <Unmapped name="Filter Status-1" />
                  <Unmapped name="Filter Status-2" />
                </div>
                <div className="grid grid-cols-2 border-t border-[#EFEFEF]">
                  <Unmapped name={<>Fire Damper<br />Open Status-1</>} />
                  <Unmapped name={<>Fire Damper<br />Open Status-2</>} />
                </div>
                <div className="border-t border-[#EFEFEF]">
                  <Unmapped name={<>Indoor CO<sub>2</sub> Level</>} />
                  <Unmapped name="Chilled Water Valve Feedback" />
                  <Unmapped name="Fresh Air Damper Feedback" />
                  <Unmapped name="Return Air Temp Setpoint" />
                  <Unmapped name={<>CO<sub>2</sub> Setpoint</>} />
                </div>
              </section>

              <section className="flex min-h-[200px] items-center justify-center rounded bg-white p-6">
                <UnitDiagram running={running} />
              </section>
            </div>
          </>
        )}

        <section
          data-testid="ahu-trend"
          data-loading={trendLoading}
          data-points={trend ? trend.points.length : ""}
          data-period={trend ? `${trend.period.startTime}/${trend.period.endTime}` : ""}
          data-sensors={trend ? `${trend.devID}/${trend.sensors.supply},${trend.devID}/${trend.sensors.return}` : ""}
          className="shrink-0 rounded bg-white p-3"
        >
          <h3 className="mb-2 text-[16px] font-semibold">{csu ? "BTU Temperature 1 And 2" : "Supply And Return Air Temperature"}</h3>
          {trendFailed ? (
            <p role="status" data-testid="ahu-trend-error" className="mb-2 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">{trendFailed}</p>
          ) : null}
          {/* Without mapped sensors the chart has no points and says so. */}
          <TrendChart
            points={trend ? trend.points : []}
            series={series}
            periodicity={trend ? trend.periodicity : periodicityFor(selection.period)}
            loading={trendLoading}
            showPoints
            showLabels={false}
            showLegend
            gradient={false}
            sharedAxis={mapped ? "Air Temperature (°C)" : csu ? "Temperature (°C)" : undefined}
            reference={mapped && setpoint !== null ? { value: setpoint, label: `Return setpoint ${upToOne(setpoint)} °C`, color: "#0A8A26" } : undefined}
          />
        </section>
      </div>
    </div>
  );
}
