"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { damperState, filterState, type AhuParameter } from "@/services/dashboard/ahu";
import { presetPeriod } from "@/services/dashboard/period";
import { periodicityFor } from "@/services/dashboard/zone";
import type { RunStatusItem, StatusItem } from "@/services/dashboard/types";
import { formatNumber } from "./format";
import { TimePicker, type TimeSelection } from "./TimePicker";
import { TrendChart, type ChartSeries } from "./TrendChart";

/** Shown for a parameter that has no device or sensor mapped to it yet. */
const NOT_MAPPED = "—";

/** Shown for a mapped parameter whose reading is missing or not valid. */
const NO_READING = "--";
/** "22.90 °C", or "--" without a reading. */
const temperature = (value: number | null): string => (value === null || !Number.isFinite(value) ? NO_READING : `${formatNumber(value, 2)} °C`);

/** A whole number or one decimal, as the reading needs: "20", "2.1". */
const upToOne = (value: number) => value.toLocaleString("en-IN", { maximumFractionDigits: 1 });
/** A state shown as a small coloured label, as in the reference picture. */
function StateBadge({ text, color }: { text: string; color: string }) {
  return (
    <span className="rounded-[3px] px-1.5 py-[3px] text-[12px] font-semibold leading-none text-white" style={{ background: color }}>
      {text}
    </span>
  );
}
const STATE_COLOR: Record<string, string> = { Clean: "#3BA7D9", Dirty: "#C2410C", Close: "#B42318", Open: "#0A8A26" };
const titleCase = (text: string) => text[0] + text.slice(1).toLowerCase();

/** One row of a list: a parameter and, at the right, its value. */
function Row({ name, children, testId }: { name: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} className="flex min-h-[48px] items-center justify-between gap-4 border-t border-[#EFEFEF] px-3.5 text-[15px] first:border-t-0">
      <span className="text-[#2B2B2B]">{name}</span>
      <span className="flex shrink-0 items-center font-semibold text-[#2B2B2B]">{children}</span>
    </div>
  );
}

/** A parameter of the reference layout that is not mapped: its row, with no value and no badge. */
function Unmapped({ name }: { name: ReactNode }) {
  return (
    <Row name={name}>
      <span className="font-normal text-[#9AA1AB]" title="No device or sensor is mapped to this parameter yet">{NOT_MAPPED}</span>
    </Row>
  );
}

/** The fan mark beside the title. */
function FanMark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className="h-10 w-10 shrink-0 text-[#9AA1AB]" fill="currentColor">
      {[0, 90, 180, 270].map((a) => (
        <path key={a} transform={`rotate(${a} 16 16)`} d="M16 15c-1-4 0-8 3-11 4-1 7 2 7 5-1 4-5 6-10 6z" />
      ))}
      <circle cx="16" cy="16" r="3" fill="#F0F0F0" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

/** The unit seen from the side: dampers at both ends, a filter, the cooling and heating coils, the fan. */
function UnitDiagram() {
  return (
    <svg viewBox="0 0 660 130" role="img" aria-label="Air handling unit" className="h-auto w-full max-w-[660px]">
      <rect x="120" y="5" width="372" height="120" fill="#E4EEF9" />
      <rect x="126" y="12" width="40" height="106" fill="#9DB7D5" />
      <rect x="446" y="12" width="40" height="106" fill="#9DB7D5" />
      <defs>
        <pattern id="ahu-mesh" width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 0l6 6M6 0L0 6" stroke="#8FA3BD" strokeWidth="1" />
        </pattern>
      </defs>
      <rect x="186" y="8" width="26" height="114" fill="#C9D6E6" />
      <rect x="186" y="8" width="26" height="114" fill="url(#ahu-mesh)" />
      <rect x="230" y="8" width="26" height="114" fill="#D3E3F5" />
      <path d="M240 16c10 6-8 10 0 16s-8 10 0 16-8 10 0 16-8 10 0 16-8 10 0 16" fill="none" stroke="#3B82F6" strokeWidth="2" strokeLinecap="round" />
      <rect x="270" y="8" width="26" height="114" fill="#D3E3F5" />
      <path d="M280 16c10 6-8 10 0 16s-8 10 0 16-8 10 0 16-8 10 0 16-8 10 0 16" fill="none" stroke="#EF6A6A" strokeWidth="2" strokeLinecap="round" />
      <circle cx="390" cy="65" r="56" fill="#C6D5EA" />
      <circle cx="390" cy="65" r="44" fill="#3B4658" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <path key={a} transform={`rotate(${a} 390 65)`} d="M390 65c8-10 9-24 2-38-10 2-16 8-18 16 4 10 9 17 16 22z" fill="#8FA9CB" />
      ))}
      <circle cx="390" cy="65" r="13" fill="#C6D5EA" />
    </svg>
  );
}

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
 * The layout follows the owner's reference picture. Status and Control Mode
 * show what the dashboard already reads. A unit with card sensors (AHU 1)
 * also shows its control mode, return and supply air temperature and ΔT from
 * them. No device or sensor is mapped to the other parameters yet, so they
 * are drawn without a value and the chart is empty.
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
  const card = run?.card;
  const parameters = run?.parameters;
  /** A row whose reading is a number with a unit. */
  const number = (key: AhuParameter, name: ReactNode, text: (value: number) => string) => {
    const reading = parameters![key];
    const usable = live && reading.value !== null && Number.isFinite(reading.value);
    return (
      <Row name={name} testId={`ahu-${key}`}>
        <span data-value={reading.value ?? ""} title={`${run?.devID} / ${reading.sensor}`}>{usable ? text(reading.value!) : NO_READING}</span>
      </Row>
    );
  };
  /** A row whose reading is one of two states. */
  const state = (key: AhuParameter, name: ReactNode, rule: (value: number | null) => string | null) => {
    const reading = parameters![key];
    const meaning = live ? rule(reading.value) : null;
    return (
      <Row name={name} testId={`ahu-${key}`}>
        <span data-value={reading.value ?? ""} data-state={meaning ?? ""} title={`${run?.devID} / ${reading.sensor}`}>
          {meaning ? <StateBadge text={titleCase(meaning)} color={STATE_COLOR[titleCase(meaning)]} /> : NO_READING}
        </span>
      </Row>
    );
  };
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
        <div className="flex shrink-0 items-center justify-between gap-4 rounded bg-white px-4 py-2">
          <TimePicker selection={selection} loading={false} onChange={setSelection} idPrefix="ahu-time" panel="centered" />
          <div className="flex shrink-0 items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- small static logo */}
            <img src="/dashboard/eternal-logo.png" alt="eternal" width={2678} height={880} className="h-[40px] w-auto" />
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
        </div>

        <div className="grid shrink-0 grid-cols-1 gap-3 lg:grid-cols-[24fr_24fr_49fr]">
          <section className="overflow-hidden rounded border-2 border-[#8C8C8C] bg-white">
            <div className="flex items-center justify-between gap-3 bg-[#F0F0F0] px-3.5 py-4">
              <div className="min-w-0">
                <h2 data-testid="ahu-title" className="truncate text-[22px] leading-tight">{title}</h2>
                <p data-testid="ahu-place" className="mt-1.5 truncate text-[15px]">{place}</p>
              </div>
              <FanMark />
            </div>
            <Row name="Status" testId="ahu-status">
              {status ? (
                // eslint-disable-next-line @next/next/no-img-element -- a small local SVG, as supplied
                <img
                  src={`/dashboard/unit-${status}.svg`}
                  alt={status.toUpperCase()}
                  title={run ? `${run.devID} / ${run.sensor}: ${run.value}` : undefined}
                  width={status === "on" ? 27 : 32}
                  height={16}
                  className="h-[18px] w-auto"
                />
              ) : (
                <span className="font-normal text-[#9AA1AB]">{live ? "Unavailable" : NOT_MAPPED}</span>
              )}
            </Row>
            {card ? (
              <>
                {/* The unit's own card sensors: a reading that is missing or not valid shows "--", never a made-up value. */}
                <Row name="Control Mode" testId="ahu-mode">
                  <span data-value={card.mode ?? ""} title={`${run?.devID} / ${card.sensors.mode}`}>{live && card.mode ? card.mode : NO_READING}</span>
                </Row>
                <Row name="Return Air Temp" testId="ahu-return">
                  <span data-value={card.returnAirC ?? ""} title={`${run?.devID} / ${card.sensors.returnAir}`}>{live ? temperature(card.returnAirC) : NO_READING}</span>
                </Row>
                <Row name="Supply Air Temp" testId="ahu-supply">
                  <span data-value={card.supplyAirC ?? ""} title={`${run?.devID} / ${card.sensors.supplyAir}`}>{live ? temperature(card.supplyAirC) : NO_READING}</span>
                </Row>
                <Row name="ΔT" testId="ahu-delta">
                  <span data-value={card.deltaT ?? ""} title="Return air minus supply air">{live ? temperature(card.deltaT) : NO_READING}</span>
                </Row>
              </>
            ) : (
              <>
                <Row name="Control Mode" testId="ahu-mode">
                  {live && item.state ? item.state : <span className="font-normal text-[#9AA1AB]">{live ? "Unavailable" : NOT_MAPPED}</span>}
                </Row>
                <Unmapped name="Return Air Temp" />
                <Unmapped name="Supply Air Temp" />
                <Unmapped name="ΔT" />
              </>
            )}
          </section>

          <section data-testid="ahu-parameters" data-mapped={parameters ? "true" : "false"} className="rounded bg-white">
            {parameters ? (
              <>
                {/* Each row reads its own sensor; a reading that is missing or not valid shows "--". */}
                <div className="grid grid-cols-2">
                  {state("filter1", "Filter Status-1", filterState)}
                  {state("filter2", "Filter Status-2", filterState)}
                </div>
                <div className="grid grid-cols-2 border-t border-[#EFEFEF]">
                  {state("damper1", <>Fresh Air Damper<br />Status-1</>, damperState)}
                  {state("damper2", <>Fresh Air Damper<br />Status-2</>, damperState)}
                </div>
                <div className="border-t border-[#EFEFEF]">
                  {number("co2", <>Indoor CO<sub>2</sub> Level</>, (v) => `${formatNumber(v, 0)} ppm`)}
                  {number("chilledWater", "Chilled Water Valve Feedback", (v) => `${upToOne(v)} %`)}
                  {number("freshAirDamper", "Fresh Air Damper Feedback", (v) => `${upToOne(v)} %`)}
                  {number("returnSetpoint", "Return Air Temp Setpoint", (v) => `${upToOne(v)} °C`)}
                  {number("co2Setpoint", <>CO<sub>2</sub> Setpoint</>, (v) => `${formatNumber(v, 0)} ppm`)}
                </div>
              </>
            ) : (
              <>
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
              </>
            )}
          </section>

          <section className="flex min-h-[200px] items-center justify-center rounded bg-white p-6">
            <UnitDiagram />
          </section>
        </div>

        <section data-testid="ahu-trend" className="shrink-0 rounded bg-white p-3">
          <h3 className="mb-2 text-[16px] font-semibold">Supply And Return Air Temperature</h3>
          {/* No sensor is mapped to the two lines yet, so the chart has no points and says so. */}
          <TrendChart points={[]} series={SERIES} periodicity={periodicityFor(selection.period)} loading={false} showPoints showLabels={false} showLegend gradient={false} />
        </section>
      </div>
    </div>
  );
}
