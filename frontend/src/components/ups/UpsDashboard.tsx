"use client";

import { useEffect, useState } from "react";
import type { AhuTrend } from "@/services/dashboard/ahu";
import { presetPeriod } from "@/services/dashboard/period";
import { alarmState, type UpsDetail, type UpsReading } from "@/services/dashboard/ups";
import { periodicityFor } from "@/services/dashboard/zone";
import { Fact, NO_READING, NOT_MAPPED, Panel, usable } from "../dashboard/AhuParts";
import { formatNumber } from "../dashboard/format";
import { TimePicker, type TimeSelection } from "../dashboard/TimePicker";
import { TrendChart, type ChartSeries } from "../dashboard/TrendChart";
import { fetchUpsTrend, PHASES, REFRESH_MS, sharedTicks, UpsHeader, useUpsDetail } from "./shared";

/** What the chart can show: the tabs over it. Each has one line per phase. */
const METRICS = [
  { key: "power", tab: "Power", title: "Output Power By Phase", unit: "kW", axis: "Output Power (kW)" },
  { key: "outputCurrent", tab: "Current", title: "Output Current By Phase", unit: "A", axis: "Output Current (A)" },
];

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
 * The standard page of a UPS on the main dashboard (/ups/<id>, and each tab of /ups): a Back button
 * to the main dashboard, the unit's ON / OFF, four key numbers, the readings of its three phases, a
 * chart by phase over the page's own period, its battery, its status and its alarms. Read only.
 * `top` is drawn above the header (the tabs of the tab page). The 3D page has its own layout
 * (UpsMonitoring).
 */
export function UpsDashboard({ initialData, live, top }: { initialData: UpsDetail; live: boolean; top?: React.ReactNode }) {
  const { data, failed } = useUpsDetail(initialData, live);
  const { id } = initialData;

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
      fetchUpsTrend(id, metric.key, period, controller.signal)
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
  const inAlarm = data.alarms.filter((a) => alarmState(a.value) === "alarm").length;
  return (
    <main
      data-testid="ups-page"
      data-unit={data.id}
      data-device={data.devID}
      data-live={live}
      data-status={data.status ?? "unavailable"}
      data-generated-at={data.generatedAt}
      data-layout="standard"
      className="flex min-h-dvh flex-col gap-[12px] bg-[#EFEFEF] p-[12px] text-[#2B2B2B]"
    >
      {top}
      <UpsHeader data={data} live={live} />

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
        <Kpi name="Active Alarms" testId="ups-kpi-alarms" note={`Of ${data.alarms.length} alarm signals`}>
          {live ? inAlarm : <span className="font-normal text-[#9AA1AB]">{NOT_MAPPED}</span>}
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
                    data-testid={`ups-metric-${m.key}`}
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
          </Panel>

          <Panel title="Status" testId="ups-state">
            <Fact name="Network Strength" testId="ups-network"><Value reading={data.network} unit="" decimals={0} live={live} /></Fact>
          </Panel>

          <Panel title="Alarm Status" testId="ups-alarms">
            {data.alarms.map((alarm) => {
              const state = live ? alarmState(alarm.value) : "unknown";
              return (
                <Fact key={alarm.key} name={alarm.label} testId={`ups-alarm-${alarm.key}`}>
                  <span data-state={state} className={state === "alarm" ? "text-[#D92D20]" : state === "normal" ? "text-[#15803D]" : "font-normal text-[#9AA1AB]"}>
                    {state === "alarm" ? "Alarm" : state === "normal" ? "Normal" : live ? NO_READING : NOT_MAPPED}
                  </span>
                </Fact>
              );
            })}
          </Panel>
        </div>
      </div>
    </main>
  );
}
