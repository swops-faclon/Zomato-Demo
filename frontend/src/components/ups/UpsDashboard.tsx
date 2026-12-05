"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { AhuTrend } from "@/services/dashboard/ahu";
import { presetPeriod, type Period } from "@/services/dashboard/period";
import { flagState, type UpsDetail, type UpsReading } from "@/services/dashboard/ups";
import { periodicityFor } from "@/services/dashboard/zone";
import { Chip, Fact, NO_READING, NOT_MAPPED, Panel, RunBadge, usable } from "../dashboard/AhuParts";
import { formatNumber } from "../dashboard/format";
import { TimePicker, type TimeSelection } from "../dashboard/TimePicker";
import { TrendChart, type ChartSeries } from "../dashboard/TrendChart";

const REFRESH_MS = 60_000;
const PHASES = [
  { key: "r", name: "R", color: "#EF4444" },
  { key: "y", name: "Y", color: "#EAAA08" },
  { key: "b", name: "B", color: "#1D6FE0" },
];

/** What the chart can show: the tabs over it. Each has one line per phase. */
const METRICS = [
  { key: "load", tab: "Load", title: "Output Load By Phase", unit: "%", axis: "Output Load (%)" },
  { key: "power", tab: "Power", title: "Output Power By Phase", unit: "kW", axis: "Output Power (kW)" },
  { key: "outputVoltage", tab: "Output Voltage", title: "Output Voltage By Phase", unit: "V", axis: "Output Voltage (V)" },
  { key: "inputVoltage", tab: "Input Voltage", title: "Input Voltage By Phase", unit: "V", axis: "Input Voltage (V)" },
];

async function fetchDetail(unit: string, signal: AbortSignal): Promise<UpsDetail> {
  const res = await fetch(`/api/ups?${new URLSearchParams({ unit })}`, { cache: "no-store", signal });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "Could not read the UPS");
  return json.data as UpsDetail;
}

async function fetchTrend(unit: string, metric: string, period: Period, signal: AbortSignal): Promise<AhuTrend> {
  const res = await fetch(`/api/ahu-trend?${new URLSearchParams({ unit, metric, start: String(period.startTime), end: String(period.endTime) })}`, { cache: "no-store", signal });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "Could not read the trend");
  return json.data as AhuTrend;
}

/** Five round steps that hold every point of the three lines. */
function sharedTicks(points: AhuTrend["points"]): number[] | undefined {
  const values = points.flatMap((p) => Object.values(p.values)).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (!values.length) return undefined;
  const low = Math.floor(Math.min(...values));
  const step = Math.max(1, Math.ceil((Math.ceil(Math.max(...values)) - low) / 4));
  return [0, 1, 2, 3, 4].map((i) => low + i * step);
}

const clock = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "";

/** A reading with its unit; "--" when signed in without a reading, "—" when signed out. */
function Value({ reading, unit, decimals = 1, live }: { reading: UpsReading | { value: number | null }; unit: string; decimals?: number; live: boolean }) {
  if (!usable(reading.value)) return <span className="font-normal text-[#9AA1AB]">{live ? NO_READING : NOT_MAPPED}</span>;
  return (
    <>
      {formatNumber(reading.value, decimals)}
      {unit ? <span className="ml-[4px] text-[0.8em] font-medium text-[#667085]">{unit}</span> : null}
    </>
  );
}

/** One key number at the top of the page. */
function Kpi({ name, testId, children, note }: { name: string; testId: string; children: React.ReactNode; note?: string }) {
  return (
    <section data-testid={testId} className="rounded-[8px] border border-[#E3E7EC] bg-white px-[16px] py-[12px]">
      <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#667085]">{name}</h3>
      <p className="mt-[4px] text-[24px] font-bold leading-tight text-[#1F2933]">{children}</p>
      {note ? <p className="mt-[2px] text-[12px] text-[#667085]">{note}</p> : null}
    </section>
  );
}

/**
 * The page of one UPS (/ups/<id>): a Back button to the main dashboard, the
 * unit's ON / OFF, four key numbers, the readings of its three phases, its
 * battery, and a chart by phase over the page's own period. Read only.
 */
export function UpsDashboard({ initialData, live }: { initialData: UpsDetail; live: boolean }) {
  const [data, setData] = useState(initialData);
  const [failed, setFailed] = useState("");
  const { id } = initialData;

  // The readings follow IOsense every minute.
  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      fetchDetail(id, controller.signal)
        .then((next) => {
          setData(next);
          setFailed("");
        })
        .catch((e) => {
          if (!controller.signal.aborted) setFailed((e as Error)?.message || "Could not read the UPS");
        });
    }, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [live, id]);

  // The chart, over the page's own period.
  const [selection, setSelection] = useState<TimeSelection>(() => ({ preset: "today", period: presetPeriod("today", Date.now()) }));
  const [picked, setPicked] = useState(METRICS[0].key);
  const metric = METRICS.find((m) => m.key === picked) ?? METRICS[0];
  const { preset } = selection;
  const { startTime, endTime } = selection.period;
  const key = `${id}/${metric.key}/${preset}/${startTime}/${endTime}`;
  const [loaded, setLoaded] = useState<{ key: string; data: AhuTrend } | null>(null);
  const [trendError, setTrendError] = useState<{ key: string; message: string } | null>(null);
  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const load = () => {
      // A ready-made range follows the clock ("Today" ends now, not when it was picked).
      const period = preset === "custom" ? { startTime, endTime } : presetPeriod(preset, Date.now());
      fetchTrend(id, metric.key, period, controller.signal)
        .then((next) => {
          setLoaded({ key, data: next });
          setTrendError(null);
        })
        .catch((e) => {
          if (!controller.signal.aborted) setTrendError({ key, message: (e as Error)?.message || "Could not read the trend" });
        });
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [live, id, metric.key, preset, startTime, endTime, key]);
  const trend = loaded?.key === key ? loaded.data : null;
  const trendFailed = trendError?.key === key ? trendError.message : "";
  const trendLoading = live && !trend && !trendFailed;
  const ticks = trend ? sharedTicks(trend.points) : undefined;
  const series: ChartSeries[] = PHASES.map((p) => ({ key: p.key, label: `Phase ${p.name}`, unit: metric.unit, color: p.color, marker: "circle", ticks }));

  const groups = [...new Set(data.phases.map((row) => row.group))];
  return (
    <main
      data-testid="ups-page"
      data-unit={data.id}
      data-device={data.devID}
      data-live={live}
      data-status={data.status ?? "unavailable"}
      data-generated-at={data.generatedAt}
      className="flex min-h-dvh flex-col gap-[12px] bg-[#EFEFEF] p-[12px] text-[#2B2B2B]"
    >
      <header className="flex flex-wrap items-center gap-x-[16px] gap-y-[8px] rounded-[8px] bg-white px-[16px] py-[10px]">
        <Link
          href="/"
          prefetch={false}
          data-testid="ups-back"
          aria-label="Back to the main dashboard"
          className="flex h-[36px] shrink-0 items-center gap-[8px] rounded-[6px] border border-[#D0D5DD] px-[12px] text-[14px] font-semibold text-[#1F2933] outline-none hover:bg-[#F3F4F6] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" className="h-[14px] w-[14px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9.5 3.5 5 8l4.5 4.5" />
          </svg>
          Back
        </Link>
        <div className="min-w-0">
          <div className="flex items-center gap-[10px]">
            <h1 data-testid="ups-title" className="truncate text-[20px] font-semibold leading-tight">{data.label}</h1>
            <span data-testid="ups-status" title={live ? `${data.devID} / ${data.network.sensor}: ${data.network.value ?? "no reading"}` : undefined} className="flex items-center">
              <RunBadge status={live ? data.status : null} live={live} />
            </span>
          </div>
          <p className="mt-[2px] text-[12px] text-[#667085]">
            UPS Room · 5th Floor{live && data.time ? ` · Updated ${clock(data.time)}` : ""}
          </p>
        </div>
        <span className="flex-1" />
        {live ? null : (
          <p role="status" data-testid="ups-signed-out" className="text-[13px] text-[#667085]">Not signed in to IOsense: no values are shown.</p>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element -- small static logo */}
        <img src="/dashboard/eternal-logo.png" alt="eternal" width={2678} height={880} className="h-[40px] w-auto shrink-0 mix-blend-multiply" />
      </header>

      {failed ? (
        <p role="status" data-testid="ups-error" className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">{failed}</p>
      ) : null}

      <div className="grid grid-cols-2 gap-[12px] lg:grid-cols-4">
        <Kpi name="Output Load" testId="ups-kpi-load" note="Average of the three phases">
          <Value reading={{ value: data.loadPercent }} unit="%" live={live} />
        </Kpi>
        <Kpi name="Output Power" testId="ups-kpi-power" note="Total of the three phases">
          <Value reading={{ value: data.outputKw }} unit="kW" live={live} />
        </Kpi>
        <Kpi name="Battery Voltage" testId="ups-kpi-battery" note="Positive side">
          <Value reading={data.battery.positive} unit="V" live={live} />
        </Kpi>
        <Kpi name="Output Frequency" testId="ups-kpi-frequency">
          <Value reading={data.frequency.output} unit="Hz" live={live} />
        </Kpi>
      </div>

      <div className="grid grid-cols-1 gap-[12px] lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-[12px]">
          <Panel title="Three-phase readings" testId="ups-phases" device={data.devID}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-[14px]">
                <thead>
                  <tr className="border-t border-[#F0F2F5] text-[12px] text-[#667085]">
                    <th className="px-[16px] py-[8px] text-left font-semibold">Reading</th>
                    {PHASES.map((p) => (
                      <th key={p.key} className="px-[16px] py-[8px] text-right font-semibold">
                        <span className="mr-[6px] inline-block h-[8px] w-[8px] rounded-full" style={{ background: p.color }} />
                        Phase {p.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {groups.map((group) =>
                    data.phases
                      .filter((row) => row.group === group)
                      .map((row) => (
                        <tr key={row.key} data-testid={`ups-row-${row.key}`} className="border-t border-[#F0F2F5]">
                          <td className="px-[16px] py-[9px] text-[#1F2933]">
                            <span className="mr-[8px] inline-block w-[56px] text-[11px] font-bold uppercase tracking-[0.06em] text-[#667085]">{group}</span>
                            {row.label}
                          </td>
                          {row.values.map((reading) => (
                            <td key={reading.sensor} data-sensor={reading.sensor} data-value={reading.value ?? ""} className="px-[16px] py-[9px] text-right font-bold text-[#1F2933]">
                              <Value reading={reading} unit={row.unit} decimals={row.decimals} live={live} />
                            </td>
                          ))}
                        </tr>
                      )),
                  )}
                </tbody>
              </table>
            </div>
          </Panel>

          <section
            data-testid="ups-trend"
            data-loading={trendLoading}
            data-points={trend ? trend.points.length : ""}
            data-metric={metric.key}
            data-sensors={trend ? PHASES.map((p) => `${trend.devID}/${trend.sensors[p.key]}`).join(",") : ""}
            className="rounded-[8px] border border-[#E3E7EC] bg-white p-[12px]"
          >
            <div className="mb-[8px] flex flex-wrap items-center gap-x-[12px] gap-y-[6px]">
              <h3 className="text-[16px] font-semibold">{metric.title}</h3>
              <span className="flex-1" />
              <div role="tablist" aria-label="Chart" className="flex flex-wrap gap-[4px]">
                {METRICS.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    role="tab"
                    aria-selected={m.key === metric.key}
                    data-testid={`ups-tab-${m.key}`}
                    onClick={() => setPicked(m.key)}
                    className={`cursor-pointer rounded-[6px] px-[12px] py-[5px] text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40 ${m.key === metric.key ? "bg-[#1F2933] font-semibold text-white" : "text-[#475467] hover:bg-[#F3F4F6]"}`}
                  >
                    {m.tab}
                  </button>
                ))}
              </div>
              <TimePicker selection={selection} loading={trendLoading} onChange={setSelection} idPrefix="ups-time" panel="centered" />
            </div>
            {trendFailed ? (
              <p role="status" data-testid="ups-trend-error" className="mb-2 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">{trendFailed}</p>
            ) : null}
            <TrendChart
              points={trend ? trend.points : []}
              series={series}
              periodicity={trend ? trend.periodicity : periodicityFor(selection.period)}
              loading={trendLoading}
              showPoints
              showLabels={false}
              showLegend
              gradient={false}
              sharedAxis={metric.axis}
            />
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-[12px]">
          <Panel title="Battery" testId="ups-battery">
            <Fact name="Battery Voltage +ve" testId="ups-battery-positive"><Value reading={data.battery.positive} unit="V" live={live} /></Fact>
            <Fact name="Battery Voltage −ve" testId="ups-battery-negative"><Value reading={data.battery.negative} unit="V" live={live} /></Fact>
            {data.extended?.battery.map((x) => (
              <Fact key={x.key} name={x.label} testId={`ups-${x.key}`}><Value reading={x} unit={x.unit} live={live} /></Fact>
            ))}
          </Panel>

          <Panel title="Frequency" testId="ups-frequency">
            <Fact name="Input"><Value reading={data.frequency.input} unit="Hz" live={live} /></Fact>
            <Fact name="Output"><Value reading={data.frequency.output} unit="Hz" live={live} /></Fact>
            <Fact name="Bypass"><Value reading={data.frequency.bypass} unit="Hz" live={live} /></Fact>
          </Panel>

          <Panel title="Status" testId="ups-state">
            <Fact name="Network Strength" testId="ups-network"><Value reading={data.network} unit="" decimals={0} live={live} /></Fact>
            <Fact name={data.extended ? "Input Power Mode" : "UPS Running Status"} testId="ups-mode"><Value reading={data.mode} unit="" decimals={0} live={live} /></Fact>
            {data.extended?.flags.map((flag) => {
              const state = flagState(flag.value);
              return (
                <Fact key={flag.key} name={flag.label} testId={`ups-flag-${flag.key}`}>
                  {!live || !state ? (
                    <span className="font-normal text-[#9AA1AB]">{live ? NO_READING : NOT_MAPPED}</span>
                  ) : flag.fault ? (
                    <Chip text={state === "Yes" ? "ACTIVE" : "NORMAL"} tone={state === "Yes" ? "bad" : "good"} />
                  ) : (
                    <Chip text={state.toUpperCase()} tone="neutral" />
                  )}
                </Fact>
              );
            })}
          </Panel>
        </div>
      </div>
    </main>
  );
}
