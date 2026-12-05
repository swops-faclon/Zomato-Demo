"use client";

import { onRefresh } from "@/components/dashboard/refresh";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { AhuTrend } from "@/services/dashboard/ahu";
import { UPS_PAGE } from "@/services/dashboard/config";
import { dateField, describePeriod, monthName, presetPeriod, siteParts } from "@/services/dashboard/period";
import { alarmState, type AlarmState, type UpsDetail, type UpsPhaseRow, type UpsReading } from "@/services/dashboard/ups";
import { PERIODICITY_LABEL, periodicityFor } from "@/services/dashboard/zone";
import { NO_READING, NOT_MAPPED, usable } from "../dashboard/AhuParts";
import { ChartMenu } from "../dashboard/ChartMenu";
import { ChartSettings, type ChartOptions } from "../dashboard/ChartSettings";
import { exportChart, type ExportFormat, type ExportTable } from "../dashboard/chartExport";
import { formatNumber } from "../dashboard/format";
import { TimePicker, type TimeSelection } from "../dashboard/TimePicker";
import { TrendChart, type ChartSeries } from "../dashboard/TrendChart";
import { fetchUpsTrend, PHASES, REFRESH_MS, sharedTicks, UpsHeader, useUpsDetail } from "./shared";

const CARD = "rounded-[14px] bg-white p-[18px] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_4px_16px_rgba(16,24,40,0.05)]";
const CARD_TITLE = "text-[15px] font-semibold text-[#1F2933]";
const EYEBROW = "text-[10px] font-bold uppercase tracking-[0.1em]";

/** The stages of the page, in the order power flows; each has its own colour and its place in the side rail. */
const STAGES = {
  input: { name: "Input", color: "#2E90FA", tint: "#EFF6FF" },
  output: { name: "Output", color: "#12B76A", tint: "#ECFDF3" },
  bypass: { name: "Bypass", color: "#F79009", tint: "#FFF6E9" },
  battery: { name: "Battery", color: "#7A5AF8", tint: "#F4F1FF" },
  alarms: { name: "Alarms", color: "#F04438", tint: "#FEF3F2" },
};
type Stage = keyof typeof STAGES;

const known = (readings: UpsReading[]) => readings.map((r) => r.value).filter((v): v is number => usable(v));
const meanOf = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

/** A small stage label over a card's title. */
function Eyebrow({ stage }: { stage: Stage }) {
  return (
    <span className={`inline-flex items-center gap-[6px] ${EYEBROW}`} style={{ color: STAGES[stage].color }}>
      <span className="block h-[6px] w-[6px] rounded-full" style={{ background: STAGES[stage].color }} />
      {STAGES[stage].name}
    </span>
  );
}

/** One key number at the top of the page. */
function Kpi({ stage, name, testId, value, unit, note, live, share }: { stage: Stage; name: string; testId: string; value: number | null; unit: string; note: ReactNode; live: boolean; share?: number | null }) {
  const has = live && usable(value);
  return (
    <section data-testid={testId} className={`flex min-w-0 flex-col ${CARD}`}>
      <div className="flex items-center justify-between gap-[8px]">
        <h2 className="truncate text-[13px] font-medium text-[#667085]">{name}</h2>
        <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px]" style={{ background: STAGES[stage].tint }}>
          <span className="block h-[10px] w-[10px] rounded-full" style={{ background: STAGES[stage].color }} />
        </span>
      </div>
      <p className="mt-[6px] text-[28px] font-bold leading-none text-[#101828]">
        {has ? formatNumber(value, 1) : <span className="font-normal text-[#9AA1AB]">{live ? NO_READING : NOT_MAPPED}</span>}
        {has ? <span className="ml-[5px] text-[14px] font-medium text-[#667085]">{unit}</span> : null}
      </p>
      {share !== undefined ? (
        <div className="mt-[10px] h-[6px] overflow-hidden rounded-full bg-[#EEF1F6]">
          <div className="h-full rounded-full" style={{ width: `${has && share ? Math.min(100, Math.max(0, share * 100)) : 0}%`, background: STAGES[stage].color }} />
        </div>
      ) : null}
      <p className="mt-[8px] truncate text-[12px] text-[#667085]">{live ? note : " "}</p>
    </section>
  );
}

const ALARM: Record<AlarmState, { text: string; color: string; chip: string; row: string }> = {
  alarm: { text: "Alarm", color: "#F04438", chip: "bg-[#FEE4E2] text-[#B42318]", row: "bg-[#FEF3F2]" },
  normal: { text: "Normal", color: "#12B76A", chip: "bg-[#E7F6EC] text-[#067647]", row: "" },
  unknown: { text: "Unknown", color: "#98A2B3", chip: "bg-[#EEF0F3] text-[#475467]", row: "" },
};

/** One alarm: its name, its datapoint and its own indicator. Red for 1, green for 0, grey for anything else. */
function Alarm({ alarm, live }: { alarm: NonNullable<UpsDetail["alarms"]>[number]; live: boolean }) {
  const state: AlarmState = live ? alarmState(alarm.value) : "unknown";
  const look = ALARM[state];
  return (
    <div
      data-testid={`ups-alarm-${alarm.key}`}
      data-sensor={alarm.sensor}
      data-value={alarm.value ?? ""}
      data-state={state}
      className={`flex min-h-[44px] items-center gap-[12px] rounded-[10px] px-[10px] py-[6px] ${look.row}`}
    >
      <span aria-hidden="true" className="block h-[28px] w-[4px] shrink-0 rounded-full" style={{ background: look.color }} />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[13px] ${state === "alarm" ? "font-semibold text-[#B42318]" : "font-medium text-[#1F2933]"}`}>{alarm.label}</span>
        <span className="block text-[11px] text-[#98A2B3]">{alarm.sensor}</span>
      </span>
      <span className={`shrink-0 rounded-[6px] px-[9px] py-[4px] text-[11px] font-bold ${look.chip}`}>{live ? look.text : NOT_MAPPED}</span>
    </div>
  );
}

// The gauge: a half ring from 0 at the left to the top of the scale at the right.
const R = 50;
const HALF = Math.PI * R;
const ARC = `M ${70 - R} 68 A ${R} ${R} 0 0 1 ${70 + R} 68`;

/** One phase's gauge: the reading as a share of the scale, with the reading inside it. */
function Gauge({ reading, phase, unit, decimals, max, live }: { reading: UpsReading; phase: (typeof PHASES)[number]; unit: string; decimals: number; max: number; live: boolean }) {
  const has = live && usable(reading.value);
  const share = has ? Math.min(1, Math.max(0, reading.value! / max)) : 0;
  return (
    <div data-testid="ups-gauge" data-sensor={reading.sensor} data-value={reading.value ?? ""} data-max={max} className="flex min-w-0 flex-1 flex-col items-center">
      <div className="relative w-full max-w-[230px]">
        <svg viewBox="0 0 140 76" role="img" aria-label={`${phase.name} Phase: ${has ? `${formatNumber(reading.value, decimals)} ${unit}` : "no reading"}`} className="block w-full">
          <path d={ARC} fill="none" stroke="#EEF1F6" strokeWidth="13" strokeLinecap="round" />
          {share > 0 ? <path d={ARC} fill="none" stroke={phase.color} strokeWidth="13" strokeLinecap="round" strokeDasharray={`${share * HALF} ${HALF}`} /> : null}
        </svg>
        <p className="absolute inset-x-0 bottom-[4px] text-center text-[clamp(16px,1.45vw,26px)] font-bold leading-none text-[#101828]">
          {has ? formatNumber(reading.value, decimals) : <span className="font-normal text-[#9AA1AB]">{live ? NO_READING : NOT_MAPPED}</span>}
          {has ? <span className="ml-[4px] text-[14px] font-medium text-[#667085]">{unit}</span> : null}
        </p>
      </div>
      <div className="mt-[6px] flex w-full max-w-[230px] items-center justify-between px-[6px] text-[12px] text-[#98A2B3]">
        <span>0</span>
        <span className="flex items-center gap-[6px] text-[14px] font-semibold text-[#344054]">
          <span className="block h-[9px] w-[9px] rounded-full" style={{ background: phase.color }} />
          {phase.name} Phase
        </span>
        <span>{max}</span>
      </div>
    </div>
  );
}

/** A section of three gauges: one quantity, phases R, Y and B, with their average and spread under them. */
function GaugeCard({ row, section, stage, live, id }: { row: UpsPhaseRow; section: (typeof UPS_PAGE.gauges)[number]; stage: Stage; live: boolean; id?: string }) {
  const values = live ? known(row.values) : [];
  const mean = meanOf(values);
  const unit = row.unit ? ` ${row.unit}` : "";
  return (
    <section id={id} data-testid={`ups-gauges-${section.key}`} className={`flex min-w-0 scroll-mt-[12px] flex-col ${CARD}`}>
      <Eyebrow stage={stage} />
      <h2 className={`mt-[2px] ${CARD_TITLE}`}>{section.title}</h2>
      <div className="mt-[12px] flex flex-1 items-center gap-[8px]">
        {row.values.map((reading, i) => (
          <Gauge key={reading.sensor} reading={reading} phase={PHASES[i]} unit={row.unit} decimals={row.decimals} max={section.max} live={live} />
        ))}
      </div>
      <div className="mt-[14px] grid grid-cols-3 gap-[8px] border-t border-[#F0F2F5] pt-[10px] text-[11px] text-[#667085]">
        {[
          { name: "Average", value: mean },
          { name: "Highest", value: values.length ? Math.max(...values) : null },
          { name: "Lowest", value: values.length ? Math.min(...values) : null },
        ].map((fact) => (
          <p key={fact.name}>
            {fact.name}
            <span className="block text-[13px] font-semibold text-[#1F2933]">{fact.value === null ? (live ? NO_READING : NOT_MAPPED) : `${formatNumber(fact.value, row.decimals)}${unit}`}</span>
          </p>
        ))}
      </div>
    </section>
  );
}

interface ChartSpec {
  metric: string;
  stage: Stage;
  title: string;
  axis: string;
  lines: { key: string; label: string; unit: string; color: string }[];
}
const phaseLines = (name: string, unit: string) => PHASES.map((p) => ({ key: p.key, label: `${name} Phase ${p.name}`, unit, color: p.color }));
const CHARTS: Record<"power" | "current" | "battery", ChartSpec> = {
  power: { metric: "power", stage: "output", title: "Output Power", axis: "Output Power (kW)", lines: phaseLines("Output Power", "kW") },
  current: { metric: "outputCurrent", stage: "output", title: "Output Current", axis: "Output Current (A)", lines: phaseLines("Output Current", "A") },
  battery: {
    metric: "battery",
    stage: "battery",
    title: "Battery Voltage",
    axis: "Battery Voltage (V)",
    lines: [
      { key: "positive", label: "Battery Voltage (+)", unit: "V", color: "#7A5AF8" },
      { key: "negative", label: "Battery Voltage (-)", unit: "V", color: "#EAAA08" },
    ],
  },
};

const two = (n: number) => String(n).padStart(2, "0");

/** A chart's points as a table: the time each point stands for, then one column per line. */
function trendTable(data: AhuTrend, sheetName: string, series: ChartSeries[]): ExportTable {
  const timeText = (time: number) => {
    const { year, month, day, hour } = siteParts(time);
    if (data.periodicity === "month") return `${monthName(month)} ${year}`;
    const date = `${two(day)} ${monthName(month)} ${year}`;
    return data.periodicity === "hour" ? `${date} ${two(hour)}:00` : date;
  };
  return {
    sheetName,
    headers: ["Time", ...series.map((s) => `${s.label} (${s.unit})`)],
    rows: data.points.map((p) => [timeText(p.time), ...series.map((s) => (typeof p.values[s.key] === "number" ? Math.round(p.values[s.key]! * 100) / 100 : null))]),
  };
}

/** How a chart is drawn until its settings change it: the look the page has always had. */
const CHART_DEFAULTS: ChartOptions = { linked: false, points: true, labels: false, legends: true, gradient: true };

/** A line chart of the page: its own lines over its own period (its own time picker), with the latest readings over it. */
function ChartCard({ unit, name, spec, live, now, id }: { id?: string; unit: string; /** The UPS's name, for the downloaded file. */ name: string; spec: ChartSpec; live: boolean; now: { label: string; reading: UpsReading | { value: number | null }; unit: string; color?: string }[] }) {
  // The chart's own period, apart from the other charts'.
  const [selection, setSelection] = useState<TimeSelection>(() => ({ preset: "today", period: presetPeriod("today", Date.now()) }));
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
    // Also when the page's refresh button is pressed.
    const off = onRefresh(load);
    return () => {
      controller.abort();
      clearInterval(timer);
      off();
    };
  }, [live, unit, spec.metric, preset, startTime, endTime, key]);
  // Data read for another period is not shown under this one's name.
  const trend = loaded?.key === key ? loaded.data : null;
  const failed = error?.key === key ? error.message : "";
  const loading = live && !trend && !failed;
  // Lines hidden from the legend. Kept only while the page is open: a refresh shows every line again.
  const [hiddenKeys, setHiddenKeys] = useState<string[]>([]);
  const shownKeys = spec.lines.map((line) => line.key).filter((k) => !hiddenKeys.includes(k));
  // A press on a name hides its line, another press shows it again; the last visible line stays.
  const toggleLine = (k: string) =>
    setHiddenKeys((now) => (now.includes(k) ? now.filter((x) => x !== k) : now.length >= spec.lines.length - 1 ? now : [...now, k]));
  // The axis fits the visible lines.
  const ticks = trend ? sharedTicks(trend.points, shownKeys) : undefined;
  const allSeries: ChartSeries[] = spec.lines.map((line) => ({ ...line, marker: "circle", ticks }));
  const series = allSeries.filter((line) => shownKeys.includes(line.key));

  // The gear: what is drawn on this chart. The three lines: full screen and downloads.
  const [options, setOptions] = useState<ChartOptions>(CHART_DEFAULTS);
  const card = useRef<HTMLElement>(null);
  const [fullScreen, setFullScreen] = useState(false);
  const [menuError, setMenuError] = useState("");
  useEffect(() => {
    const onChange = () => setFullScreen(!!card.current && document.fullscreenElement === card.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFullScreen = () => {
    const request = document.fullscreenElement ? document.exitFullscreen() : card.current?.requestFullscreen();
    request?.catch(() => setMenuError("Full screen is not available in this browser window"));
  };
  const download = (format: ExportFormat) => {
    if (!trend) return;
    setMenuError("");
    const day = (time: number) => dateField(time).replace(/\//g, "-");
    exportChart(format, {
      fileName: `${unit}-${spec.metric}-${day(trend.period.startTime)}_${day(trend.period.endTime)}`,
      title: `${name}: ${spec.title}, ${describePeriod(trend.period)} (${PERIODICITY_LABEL[trend.periodicity]})`,
      legend: series.map((s) => ({ label: `${s.label} (${s.unit})`, color: s.color })),
      chart: card.current?.querySelector<SVGSVGElement>('[data-testid="zone-chart"] svg[role="img"]') ?? null,
      table: trendTable(trend, `${spec.title}`.replace(/[\\/?*[\]:]/g, " "), series),
    }).catch((e) => setMenuError((e as Error)?.message || "The download could not be made"));
  };
  return (
    <section
      ref={card}
      id={id}
      data-testid={`ups-chart-${spec.metric}`}
      data-loading={loading}
      data-points={trend ? trend.points.length : ""}
      data-period={trend ? `${trend.period.startTime}/${trend.period.endTime}` : ""}
      data-periodicity={trend ? trend.periodicity : ""}
      data-sensors={trend ? spec.lines.map((line) => `${trend.devID}/${trend.sensors[line.key]}`).join(",") : ""}
      data-full-screen={fullScreen}
      data-hidden={hiddenKeys.join(",")}
      className={`min-w-0 scroll-mt-[12px] ${fullScreen ? "overflow-auto" : ""} ${CARD}`}
    >
      <div className="mb-[6px] flex flex-wrap items-end justify-between gap-x-[20px] gap-y-[8px]">
        <div>
          <Eyebrow stage={spec.stage} />
          <h2 className={`mt-[2px] ${CARD_TITLE}`}>{spec.title}</h2>
        </div>
        <div className="flex flex-wrap gap-x-[18px] gap-y-[4px]">
          {now.map((item) => (
            <p key={item.label} className="text-[11px] text-[#667085]">
              <span className="flex items-center gap-[5px]">
                {item.color ? <span className="block h-[7px] w-[7px] rounded-full" style={{ background: item.color }} /> : null}
                {item.label}
              </span>
              <span className="block text-[17px] font-bold leading-tight text-[#101828]">
                {live && usable(item.reading.value) ? (
                  <>
                    {formatNumber(item.reading.value, 1)}
                    <span className="ml-[3px] text-[11px] font-medium text-[#667085]">{item.unit}</span>
                  </>
                ) : (
                  <span className="font-normal text-[#9AA1AB]">{live ? NO_READING : NOT_MAPPED}</span>
                )}
              </span>
            </p>
          ))}
        </div>
      </div>
      <div className="mb-[8px] flex items-center justify-between gap-[8px]">
        <TimePicker selection={selection} loading={loading} onChange={setSelection} idPrefix={`ups-time-${spec.metric}`} panel="centered" />
        <div className="flex shrink-0 items-center">
          <ChartSettings idPrefix={`ups-${spec.metric}`} options={options} onChange={setOptions} timeControls={false} />
          <ChartMenu idPrefix={`ups-${spec.metric}`} fullScreen={fullScreen} onFullScreen={toggleFullScreen} onDownload={download} canDownload={!loading && !!trend && trend.points.length > 0} />
        </div>
      </div>
      {menuError ? (
        <p role="status" data-testid={`ups-${spec.metric}-menu-error`} className="mb-2 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">{menuError}</p>
      ) : null}
      {failed ? (
        <p role="status" className="mb-2 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">{failed}</p>
      ) : null}
      <TrendChart
        points={trend ? trend.points : []}
        series={series}
        periodicity={trend ? trend.periodicity : periodicityFor(selection.period)}
        loading={loading}
        showPoints={options.points}
        showLabels={options.labels}
        showLegend={options.legends}
        gradient={options.gradient}
        sharedAxis={spec.axis}
        legendSeries={allSeries}
        onLegendToggle={toggleLine}
      />
    </section>
  );
}

/** The side rail: one mark per stage, in the order power flows; a press moves the page to that stage. */
function Rail({ alarmsActive }: { alarmsActive: number }) {
  return (
    <nav aria-label="Sections" data-testid="ups-rail" className="sticky top-[12px] hidden w-[64px] shrink-0 flex-col items-center gap-[6px] self-start rounded-[14px] bg-white py-[12px] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_4px_16px_rgba(16,24,40,0.05)] lg:flex">
      {(Object.keys(STAGES) as Stage[]).map((stage, i) => (
        <a
          key={stage}
          href={`#ups-${stage}`}
          title={STAGES[stage].name}
          className="flex w-[52px] flex-col items-center gap-[3px] rounded-[10px] py-[7px] text-[10px] font-semibold text-[#475467] outline-none hover:bg-[#F3F5F9] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
        >
          <span className="relative flex h-[28px] w-[28px] items-center justify-center rounded-[9px] text-[12px] font-bold" style={{ background: STAGES[stage].tint, color: STAGES[stage].color }}>
            {stage === "alarms" ? "!" : i + 1}
            {stage === "alarms" && alarmsActive ? <span className="absolute -right-[3px] -top-[3px] block h-[9px] w-[9px] rounded-full bg-[#F04438] ring-2 ring-white" /> : null}
          </span>
          {STAGES[stage].name}
        </a>
      ))}
    </nav>
  );
}

/**
 * The page of a UPS (/ups/<id>), as a card dashboard:
 * key numbers, then Input, Output, Bypass and Battery in the order power
 * flows, with the Alarm Status list beside them. Gauges and alarms show the
 * latest readings; each line chart has its own time picker. Read only.
 */
export function UpsMonitoring({ initialData, live, top }: { initialData: UpsDetail; live: boolean; /** Drawn over the page's heading: the tabs of the tab page. */ top?: ReactNode }) {
  const { data, failed } = useUpsDetail(initialData, live);
  const row = (key: string) => data.phases.find((r) => r.key === key);
  const gauge = (key: string, stage: Stage, id?: string) => {
    const section = UPS_PAGE.gauges.find((g) => g.key === key);
    const phases = row(key);
    return section && phases ? <GaugeCard id={id} row={phases} section={section} stage={stage} live={live} /> : null;
  };
  const phaseNow = (key: string) => (row(key)?.values ?? []).map((reading, i) => ({ label: `Phase ${PHASES[i].name}`, reading, unit: row(key)!.unit, color: PHASES[i].color }));
  const { alarms } = data;
  const active = live ? alarms.filter((a) => alarmState(a.value) === "alarm").length : 0;
  const unknown = live ? alarms.filter((a) => alarmState(a.value) === "unknown").length : 0;
  const perPhase = (key: string, decimals = 1) => (row(key)?.values ?? []).map((r, i) => `${PHASES[i].name} ${usable(r.value) ? formatNumber(r.value, decimals) : NO_READING}`).join(" · ");
  const inputVolts = meanOf(known(row("inputVoltage")?.values ?? []));
  const outputVolts = meanOf(known(row("outputVoltage")?.values ?? []));
  return (
    <main
      data-testid="ups-page"
      data-layout="monitoring"
      data-unit={data.id}
      data-device={data.devID}
      data-live={live}
      data-status={data.status ?? "unavailable"}
      data-generated-at={data.generatedAt}
      className="flex min-h-dvh flex-col gap-[14px] bg-[#F3F5F9] p-[12px] text-[#2B2B2B]"
    >
      {top}
      <UpsHeader data={data} live={live} />

      {failed ? (
        <p role="status" data-testid="ups-error" className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">{failed}</p>
      ) : null}

      <div className="flex items-start gap-[14px]">
        <Rail alarmsActive={active} />

        <div className="flex min-w-0 flex-1 flex-col gap-[14px]">
          <div className="grid grid-cols-2 gap-[14px] lg:grid-cols-5">
            <Kpi stage="output" name="Output Load" testId="ups-kpi-load" value={data.loadPercent} unit="%" share={data.loadPercent === null ? null : data.loadPercent / 100} note={perPhase("outputLoad", 0)} live={live} />
            <Kpi stage="output" name="Output Power" testId="ups-kpi-power" value={data.outputKw} unit="kW" note={perPhase("outputPower")} live={live} />
            <Kpi stage="input" name="Input Voltage" testId="ups-kpi-input" value={inputVolts} unit="V" note="Average of the three phases" live={live} />
            <Kpi stage="output" name="Output Voltage" testId="ups-kpi-output" value={outputVolts} unit="V" note="Average of the three phases" live={live} />
            <Kpi stage="battery" name="Battery Voltage" testId="ups-kpi-battery" value={data.battery.positive.value} unit="V" note={`Negative side ${usable(data.battery.negative.value) ? `${formatNumber(data.battery.negative.value, 1)} V` : NO_READING}`} live={live} />
          </div>

          <div className="grid grid-cols-1 gap-[14px] xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_340px]">
            {gauge("inputVoltage", "input", "ups-input")}
            {gauge("inputCurrent", "input")}

            <section id="ups-alarms" data-testid="ups-alarms" data-active={active} className={`flex min-w-0 scroll-mt-[12px] flex-col xl:row-span-3 ${CARD}`}>
              <div className="flex items-start justify-between gap-[10px]">
                <div>
                  <Eyebrow stage="alarms" />
                  <h2 className={`mt-[2px] ${CARD_TITLE}`}>Alarm Status</h2>
                </div>
                {live ? (
                  <span data-testid="ups-alarms-summary" className={`rounded-[6px] px-[9px] py-[4px] text-[11px] font-bold ${active ? "bg-[#FEE4E2] text-[#B42318]" : unknown === alarms.length ? "bg-[#EEF0F3] text-[#475467]" : "bg-[#E7F6EC] text-[#067647]"}`}>
                    {/* With no alarm reading at all, the page does not claim that nothing is wrong. */}
                    {active ? `${active} ACTIVE` : unknown === alarms.length ? "NO ALARM DATA" : "NO ACTIVE ALARM"}
                  </span>
                ) : null}
              </div>
              {live ? (
                <p className="mt-[6px] text-[12px] text-[#667085]">
                  {alarms.length - active - unknown} normal · {active} in alarm · {unknown} unknown
                </p>
              ) : null}
              <div className="mt-[10px] flex flex-1 flex-col justify-between gap-[2px]">
                {alarms.map((alarm) => (
                  <Alarm key={alarm.key} alarm={alarm} live={live} />
                ))}
              </div>
            </section>

            {gauge("outputVoltage", "output", "ups-output")}
            {gauge("outputLoad", "output")}
            <div className="xl:col-span-2">{gauge("bypassVoltage", "bypass", "ups-bypass")}</div>
          </div>

          <div className="grid grid-cols-1 gap-[14px] xl:grid-cols-2">
            <ChartCard unit={data.id} name={data.label} spec={CHARTS.power} live={live} now={[{ label: "Total now", reading: { value: data.outputKw }, unit: "kW" }, ...phaseNow("outputPower")]} />
            <ChartCard unit={data.id} name={data.label} spec={CHARTS.current} live={live} now={phaseNow("outputCurrent")} />
          </div>

          <ChartCard
            id="ups-battery"
            unit={data.id}
            name={data.label}
            spec={CHARTS.battery}
            live={live}
            now={[
              { label: "Positive now", reading: data.battery.positive, unit: "V", color: "#7A5AF8" },
              { label: "Negative now", reading: data.battery.negative, unit: "V", color: "#EAAA08" },
            ]}
          />
        </div>
      </div>
    </main>
  );
}
