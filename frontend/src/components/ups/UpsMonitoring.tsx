"use client";

import { useEffect, useState } from "react";
import type { AhuTrend } from "@/services/dashboard/ahu";
import { UPS_PAGE } from "@/services/dashboard/config";
import { presetPeriod } from "@/services/dashboard/period";
import { alarmState, type AlarmState, type UpsDetail, type UpsReading } from "@/services/dashboard/ups";
import { periodicityFor } from "@/services/dashboard/zone";
import { NO_READING, NOT_MAPPED, usable } from "../dashboard/AhuParts";
import { formatNumber } from "../dashboard/format";
import { TimePicker, type TimeSelection } from "../dashboard/TimePicker";
import { TrendChart, type ChartSeries } from "../dashboard/TrendChart";
import { fetchUpsTrend, PHASES, REFRESH_MS, sharedTicks, UpsHeader, useUpsDetail } from "./shared";

const CARD = "rounded-[8px] border border-[#E3E7EC] bg-white p-[14px]";
const CARD_TITLE = "text-[15px] font-semibold text-[#1F2933]";

const ALARM: Record<AlarmState, { text: string; dot: string; box: string; word: string }> = {
  alarm: { text: "Alarm", dot: "#F04438", box: "border-[#FDA29B] bg-[#FEF3F2]", word: "text-[#B42318]" },
  normal: { text: "Normal", dot: "#12B76A", box: "border-[#E3E7EC] bg-white", word: "text-[#067647]" },
  unknown: { text: "Unknown", dot: "#98A2B3", box: "border-[#E3E7EC] bg-white", word: "text-[#667085]" },
};

/** One alarm: its name and its own indicator. Red for 1, green for 0, grey for anything else. */
function Alarm({ alarm, live }: { alarm: NonNullable<UpsDetail["alarms"]>[number]; live: boolean }) {
  const state: AlarmState = live ? alarmState(alarm.value) : "unknown";
  const look = ALARM[state];
  return (
    <div
      data-testid={`ups-alarm-${alarm.key}`}
      data-sensor={alarm.sensor}
      data-value={alarm.value ?? ""}
      data-state={state}
      className={`flex min-h-[38px] items-center justify-between gap-[10px] rounded-[6px] border px-[12px] py-[6px] text-[13px] ${look.box}`}
    >
      <span className={state === "alarm" ? "font-semibold text-[#B42318]" : "text-[#344054]"}>{alarm.label}</span>
      <span className={`flex shrink-0 items-center gap-[6px] text-[12px] font-semibold ${look.word}`}>
        {live ? look.text : NOT_MAPPED}
        <span aria-hidden="true" className="block h-[12px] w-[12px] rounded-full ring-2 ring-white" style={{ background: look.dot, boxShadow: `0 0 0 1px ${look.dot}` }} />
      </span>
    </div>
  );
}

// The gauge: a half ring from 0 at the left to the top of the scale at the right.
const R = 52;
const HALF = Math.PI * R;

/** One phase's gauge: the reading as a share of the scale, and the reading itself under it. */
function Gauge({ reading, phase, unit, decimals, max, live }: { reading: UpsReading; phase: (typeof PHASES)[number]; unit: string; decimals: number; max: number; live: boolean }) {
  const known = live && usable(reading.value);
  const share = known ? Math.min(1, Math.max(0, reading.value! / max)) : 0;
  return (
    <div data-testid="ups-gauge" data-sensor={reading.sensor} data-value={reading.value ?? ""} data-max={max} className="flex min-w-0 flex-1 flex-col items-center">
      <svg viewBox="0 0 140 78" role="img" aria-label={`${phase.name} Phase: ${known ? `${formatNumber(reading.value, decimals)} ${unit}` : "no reading"}`} className="w-full max-w-[170px]">
        <path d={`M ${70 - R} 70 A ${R} ${R} 0 0 1 ${70 + R} 70`} fill="none" stroke="#EEF0F3" strokeWidth="18" />
        {share > 0 ? (
          <path d={`M ${70 - R} 70 A ${R} ${R} 0 0 1 ${70 + R} 70`} fill="none" stroke="#3B8BF5" strokeWidth="18" strokeDasharray={`${share * HALF} ${HALF}`} />
        ) : null}
      </svg>
      <p className="-mt-[26px] text-[17px] font-bold leading-tight" style={{ color: known ? phase.color : "#9AA1AB" }}>
        {known ? `${formatNumber(reading.value, decimals)} ${unit}` : live ? NO_READING : NOT_MAPPED}
      </p>
      <div className="mt-[2px] flex w-full max-w-[170px] items-baseline justify-between px-[8px] text-[10px] text-[#98A2B3]">
        <span>0</span>
        <span className="text-[11px] font-semibold text-[#475467]">{phase.name} Phase</span>
        <span>{max}</span>
      </div>
    </div>
  );
}

/** A section of three gauges: one quantity, phases R, Y and B. */
function GaugeCard({ data, section, live }: { data: UpsDetail; section: (typeof UPS_PAGE.gauges)[number]; live: boolean }) {
  const row = data.phases.find((r) => r.key === section.key);
  if (!row) return null;
  return (
    <section data-testid={`ups-gauges-${section.key}`} className={`flex flex-col ${CARD}`}>
      <h2 className={CARD_TITLE}>{section.title}</h2>
      <div className="mt-[10px] flex flex-1 items-center gap-[8px]">
        {row.values.map((reading, i) => (
          <Gauge key={reading.sensor} reading={reading} phase={PHASES[i]} unit={row.unit} decimals={row.decimals} max={section.max} live={live} />
        ))}
      </div>
    </section>
  );
}

interface ChartSpec {
  metric: string;
  title: string;
  axis: string;
  lines: { key: string; label: string; unit: string; color: string }[];
}
const phaseLines = (name: string, unit: string) => PHASES.map((p) => ({ key: p.key, label: `${name} Phase ${p.name}`, unit, color: p.color }));
const CHARTS: Record<"power" | "current" | "battery", ChartSpec> = {
  power: { metric: "power", title: "Output Power", axis: "Output Power (kW)", lines: phaseLines("Output Power", "kW") },
  current: { metric: "outputCurrent", title: "Output Current", axis: "Output Current (A)", lines: phaseLines("Output Current", "A") },
  battery: {
    metric: "battery",
    title: "Battery Voltage",
    axis: "Battery Voltage (V)",
    lines: [
      { key: "positive", label: "Battery Voltage (+)", unit: "V", color: "#7A5AF8" },
      { key: "negative", label: "Battery Voltage (-)", unit: "V", color: "#EAAA08" },
    ],
  },
};

/** A line chart of the page: its own lines, over the page's one period. */
function ChartCard({ unit, spec, selection, live }: { unit: string; spec: ChartSpec; selection: TimeSelection; live: boolean }) {
  const { preset } = selection;
  const { startTime, endTime } = selection.period;
  const key = `${unit}/${spec.metric}/${preset}/${startTime}/${endTime}`;
  const [loaded, setLoaded] = useState<{ key: string; data: AhuTrend } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const load = () => {
      // A ready-made range follows the clock ("Today" ends now, not when it was picked).
      const period = preset === "custom" ? { startTime, endTime } : presetPeriod(preset, Date.now());
      fetchUpsTrend(unit, spec.metric, period, controller.signal)
        .then((data) => {
          setLoaded({ key, data });
          setError(null);
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError({ key, message: (e as Error)?.message || "Could not read the trend" });
        });
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [live, unit, spec.metric, preset, startTime, endTime, key]);
  // Data read for another period is not shown under this one's name.
  const trend = loaded?.key === key ? loaded.data : null;
  const failed = error?.key === key ? error.message : "";
  const loading = live && !trend && !failed;
  const ticks = trend ? sharedTicks(trend.points) : undefined;
  const series: ChartSeries[] = spec.lines.map((line) => ({ ...line, marker: "circle", ticks }));
  return (
    <section
      data-testid={`ups-chart-${spec.metric}`}
      data-loading={loading}
      data-points={trend ? trend.points.length : ""}
      data-period={trend ? `${trend.period.startTime}/${trend.period.endTime}` : ""}
      data-periodicity={trend ? trend.periodicity : ""}
      data-sensors={trend ? spec.lines.map((line) => `${trend.devID}/${trend.sensors[line.key]}`).join(",") : ""}
      className={`min-w-0 ${CARD}`}
    >
      <h2 className={`mb-[6px] ${CARD_TITLE}`}>{spec.title}</h2>
      {failed ? (
        <p role="status" className="mb-2 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">{failed}</p>
      ) : null}
      <TrendChart
        points={trend ? trend.points : []}
        series={series}
        periodicity={trend ? trend.periodicity : periodicityFor(selection.period)}
        loading={loading}
        showPoints
        showLabels={false}
        showLegend
        gradient={false}
        sharedAxis={spec.axis}
      />
    </section>
  );
}

/**
 * The electrical monitoring page of a UPS (/ups/ups-1): Alarm Status, then
 * input, output, bypass and battery, as gauges of the latest readings and line
 * charts over the one period of the page's time picker. Read only.
 */
export function UpsMonitoring({ initialData, live }: { initialData: UpsDetail; live: boolean }) {
  const { data, failed } = useUpsDetail(initialData, live);
  // One period for every chart of the page.
  const [selection, setSelection] = useState<TimeSelection>(() => ({ preset: "today", period: presetPeriod("today", Date.now()) }));
  const gauge = (key: string) => {
    const section = UPS_PAGE.gauges.find((g) => g.key === key);
    return section ? <GaugeCard data={data} section={section} live={live} /> : null;
  };
  const chart = (spec: ChartSpec) => <ChartCard unit={data.id} spec={spec} selection={selection} live={live} />;
  const alarms = data.alarms ?? [];
  const active = live ? alarms.filter((a) => alarmState(a.value) === "alarm").length : 0;
  return (
    <main
      data-testid="ups-page"
      data-layout="monitoring"
      data-unit={data.id}
      data-device={data.devID}
      data-live={live}
      data-status={data.status ?? "unavailable"}
      data-generated-at={data.generatedAt}
      className="flex min-h-dvh flex-col gap-[12px] bg-[#EFEFEF] p-[12px] text-[#2B2B2B]"
    >
      <UpsHeader data={data} live={live}>
        <TimePicker selection={selection} loading={false} onChange={setSelection} idPrefix="ups-time" />
      </UpsHeader>

      {failed ? (
        <p role="status" data-testid="ups-error" className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">{failed}</p>
      ) : null}

      <section data-testid="ups-alarms" data-active={active} className={CARD}>
        <div className="flex items-center gap-[10px]">
          <h2 className={CARD_TITLE}>Alarm Status</h2>
          {live ? (
            <span className={`rounded-[4px] px-[8px] py-[3px] text-[11px] font-bold ${active ? "bg-[#FEE4E2] text-[#B42318]" : "bg-[#E7F6EC] text-[#067647]"}`}>
              {active ? `${active} ACTIVE` : "NO ACTIVE ALARM"}
            </span>
          ) : null}
        </div>
        <div className="mt-[10px] grid grid-cols-1 gap-[8px] sm:grid-cols-2 lg:grid-cols-5">
          {alarms.map((alarm) => (
            <Alarm key={alarm.key} alarm={alarm} live={live} />
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-[12px] lg:grid-cols-2">
        {gauge("inputVoltage")}
        {gauge("inputCurrent")}
      </div>
      {chart(CHARTS.power)}
      <div className="grid grid-cols-1 gap-[12px] lg:grid-cols-2">
        {gauge("outputVoltage")}
        {gauge("outputLoad")}
      </div>
      {chart(CHARTS.current)}
      <div className="grid grid-cols-1 gap-[12px] lg:grid-cols-2">
        {gauge("bypassVoltage")}
        {chart(CHARTS.battery)}
      </div>
    </main>
  );
}
