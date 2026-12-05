"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { hasLoaderLeft, subscribeLoaderLeft } from "@/components/loading/ready";
import type { StatusItem, YogaLocation } from "@/services/dashboard/types";

/** The overview plays for this long, then fades for FADE_MS: under 3 seconds in all. */
export const OVERVIEW_MS = 2500;
const FADE_MS = 400;

const GREEN = "#34D399";
const RED = "#F87171";
const GREY = "#7C8AA0";

type Tone = "on" | "alert" | "off";
const COLOR: Record<Tone, string> = { on: GREEN, alert: RED, off: GREY };

/** How a state the dashboard already shows is drawn: running, tripped, or off / unknown. */
function toneOf(state: string | null): Tone {
  if (state === "Trip") return "alert";
  return state === "Auto" || state === "Manual" || state === "On" ? "on" : "off";
}

/** A rotating fan; it turns only while the equipment is reported as running. */
function Fan({ cx, cy, r, tone }: { cx: number; cy: number; r: number; tone: Tone }) {
  return (
    <g transform={`translate(${cx} ${cy})`}>
      <circle r={r} fill="#0B1A30" stroke={COLOR[tone]} strokeWidth="1.5" />
      <g className={tone === "on" ? "bmso-spin" : undefined} fill={COLOR[tone]}>
        {[0, 90, 180, 270].map((a) => (
          <path key={a} transform={`rotate(${a})`} d={`M0 0C${r * 0.45}-${r * 0.25} ${r * 0.5}-${r * 0.75} 0-${r * 0.82}-${r * 0.3}-${r * 0.5}-${r * 0.2}-${r * 0.2} 0 0z`} />
        ))}
      </g>
      <circle r={r * 0.14} fill="#0B1A30" stroke={COLOR[tone]} strokeWidth="1" />
    </g>
  );
}

/** Dots moving along a duct, in the direction of the air; still when the equipment is not running. */
function Airflow({ y, from, to, tone, color }: { y: number; from: number; to: number; tone: Tone; color: string }) {
  if (tone !== "on") return <line x1={from} x2={to} y1={y} y2={y} stroke={GREY} strokeWidth="1.5" strokeDasharray="2 6" opacity="0.5" />;
  return (
    <g>
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cy={y} r="2.2" fill={color} className="bmso-particle" style={{ ["--from" as string]: `${from}px`, ["--to" as string]: `${to}px`, animationDelay: `${i * 0.22}s` }} />
      ))}
    </g>
  );
}

/** An air handling unit seen from the side: casing, filter, coil, fan, supply and return ducts. */
function AhuArt({ tone }: { tone: Tone }) {
  return (
    <svg viewBox="0 0 220 84" aria-hidden="true" className="h-auto w-full">
      <defs>
        <linearGradient id="bmso-case" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1C3558" />
          <stop offset="1" stopColor="#0F2140" />
        </linearGradient>
      </defs>
      <path d="M38 22l8-8h132l-8 8z" fill="#254570" />
      <path d="M170 22l8-8v48l-8 8z" fill="#0B1A30" />
      <rect x="38" y="22" width="132" height="48" rx="2" fill="url(#bmso-case)" stroke="#4C76AD" strokeWidth="1.5" />
      <g stroke="#4C76AD" strokeWidth="1">
        <path d="M62 26v40M66 26v40M70 26v40" />
        <path d="M90 28c6 6-6 10 0 16s-6 10 0 16" fill="none" stroke="#7DD3FC" />
        <path d="M98 28c6 6-6 10 0 16s-6 10 0 16" fill="none" stroke="#7DD3FC" />
      </g>
      <Fan cx={138} cy={46} r={16} tone={tone} />
      <rect x="170" y="30" width="46" height="12" fill="#10233F" stroke="#3B5B85" />
      <rect x="4" y="50" width="34" height="12" fill="#10233F" stroke="#3B5B85" />
      <Airflow y={36} from={172} to={214} tone={tone} color="#7DD3FC" />
      <Airflow y={56} from={6} to={36} tone={tone} color="#FBBF24" />
      <text x="193" y="26" textAnchor="middle" fontSize="7" fill="#9FB6D3">SUPPLY</text>
      <text x="21" y="46" textAnchor="middle" fontSize="7" fill="#9FB6D3">RETURN</text>
    </svg>
  );
}

/** A conditioning unit: cabinet with louvres, a fan, inlet and outlet pipes. */
function CsuArt({ tone }: { tone: Tone }) {
  return (
    <svg viewBox="0 0 220 84" aria-hidden="true" className="h-auto w-full">
      <path d="M70 18l8-8h80l-8 8z" fill="#254570" />
      <path d="M150 18l8-8v56l-8 8z" fill="#0B1A30" />
      <rect x="70" y="18" width="80" height="56" rx="2" fill="url(#bmso-case)" stroke="#4C76AD" strokeWidth="1.5" />
      <g stroke="#3B5B85" strokeWidth="1.5" strokeLinecap="round">
        <path d="M78 58h64M78 63h64M78 68h64" />
      </g>
      <Fan cx={110} cy={38} r={15} tone={tone} />
      <rect x="20" y="32" width="50" height="10" fill="#10233F" stroke="#3B5B85" />
      <rect x="150" y="46" width="50" height="10" fill="#10233F" stroke="#3B5B85" />
      <Airflow y={37} from={22} to={68} tone={tone} color="#FBBF24" />
      <Airflow y={51} from={152} to={198} tone={tone} color="#7DD3FC" />
      <text x="45" y="28" textAnchor="middle" fontSize="7" fill="#9FB6D3">INLET</text>
      <text x="175" y="42" textAnchor="middle" fontSize="7" fill="#9FB6D3">OUTLET</text>
    </svg>
  );
}

/** A small tower air purifier with its air rising while it is on. */
function PurifierArt({ tone }: { tone: Tone }) {
  return (
    <svg viewBox="0 0 30 40" aria-hidden="true" className="h-9 w-auto shrink-0">
      {tone === "on" ? (
        <g fill="none" stroke={GREEN} strokeWidth="1.2" strokeLinecap="round" className="bmso-rise">
          <path d="M10 9c-2-3 2-4 0-7M15 9c-2-3 2-4 0-7M20 9c-2-3 2-4 0-7" />
        </g>
      ) : null}
      <rect x="7" y="11" width="16" height="27" rx="4" fill="#10233F" stroke={COLOR[tone]} strokeWidth="1.3" />
      <g stroke={COLOR[tone]} strokeWidth="1" strokeLinecap="round" opacity="0.8">
        <path d="M11 26h8M11 29h8M11 32h8" />
      </g>
      <circle cx="15" cy="18" r="3" fill={COLOR[tone]} className={tone === "on" ? "bmso-pulse" : undefined} />
    </svg>
  );
}

/** One line of a card: a parameter and its value; with no reading it says so, in grey. */
function Row({ label, value, tone, testId }: { label: string; value: string | null; tone?: Tone; testId?: string }) {
  const color = value === null ? GREY : tone ? COLOR[tone] : "#E6EEF8";
  return (
    <div data-testid={testId} data-value={value ?? ""} className="bmso-value flex items-center justify-between gap-3 border-t border-[#1E3557] py-[5px] text-[12.5px]">
      <span className="text-[#9FB6D3]">{label}</span>
      <span className="flex items-center gap-1.5 font-semibold" style={{ color }}>
        {tone && value !== null ? <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: color }} /> : null}
        {value ?? "Unavailable"}
      </span>
    </div>
  );
}

function Card({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <section className="bmso-card flex min-w-0 flex-col rounded-lg border border-[#24426B] bg-[#0D1E38]/90 p-3 text-left shadow-[0_10px_30px_rgba(0,0,0,0.35)]">
      <h2 className="text-[14px] font-semibold leading-tight text-white">{title}</h2>
      <p className="mb-1 text-[11px] uppercase tracking-[0.12em] text-[#6F8AAE]">{sub}</p>
      {children}
    </section>
  );
}

interface BmsOverviewProps {
  /** The AHU / CSU states and the yoga purifiers, exactly as the dashboard cards show them. */
  ahuCsu: StatusItem[];
  yoga: YogaLocation[];
}

/**
 * A short equipment overview, played once after the loading screen: the AHUs,
 * the CSU and the yoga air purifiers with the readings the dashboard has for
 * them. It draws only what is mapped: a parameter without a mapped sensor
 * reads "Unavailable". It is on screen for under 3 seconds and never returns.
 */
export function BmsOverview({ ahuCsu, yoga }: BmsOverviewProps) {
  const started = useSyncExternalStore(subscribeLoaderLeft, hasLoaderLeft, () => false);
  const [phase, setPhase] = useState<"playing" | "leaving" | "gone">("playing");

  useEffect(() => {
    if (!started) return;
    const leave = setTimeout(() => setPhase("leaving"), OVERVIEW_MS);
    const remove = setTimeout(() => setPhase("gone"), OVERVIEW_MS + FADE_MS);
    return () => {
      clearTimeout(leave);
      clearTimeout(remove);
    };
  }, [started]);

  if (!started || phase === "gone") return null;

  const ahus = ahuCsu.filter((item) => item.label.startsWith("AHU"));
  const csus = ahuCsu.filter((item) => !item.label.startsWith("AHU"));
  const purifiers = yoga.flatMap((location) => location.purifiers);
  const on = purifiers.filter((p) => p.status === "on").length;
  const off = purifiers.filter((p) => p.status === "off").length;

  return (
    <div
      data-bms-loader=""
      data-testid="bms-overview"
      data-state={phase}
      role="status"
      aria-label="Equipment overview"
      className={`bmso fixed inset-0 z-[90] flex flex-col items-center overflow-y-auto px-4 py-5 text-white lg:justify-center ${phase === "leaving" ? "bmso-leaving" : ""}`}
      style={{ transitionDuration: `${FADE_MS}ms` }}
    >
      <div className="w-full max-w-[1180px]">
        <h1 className="mb-3 text-center text-[clamp(16px,2.2vw,22px)] font-semibold tracking-wide">
          BMS Equipment Overview
          <span className="ml-2 align-middle text-[11px] font-normal uppercase tracking-[0.14em] text-[#6F8AAE]">AHU · CSU · Yoga Air Purifiers</span>
        </h1>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1.5fr]">
          {ahus.map((ahu) => {
            const tone = toneOf(ahu.state);
            const slug = ahu.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "");
            return (
              <Card key={ahu.label} title={ahu.label} sub="Air Handling Unit">
                <AhuArt tone={tone} />
                <Row label="Operating Mode" value={ahu.state} tone={tone} testId={`bms-overview-${slug}-mode`} />
                <Row label="Supply Air Temp" value={null} />
                <Row label="Return Air Temp" value={null} />
                <Row label="Delta T" value={null} />
              </Card>
            );
          })}
          {csus.map((csu) => {
            const tone = toneOf(csu.state);
            return (
              <Card key={csu.label} title={csu.label} sub="Conditioning System Unit">
                <CsuArt tone={tone} />
                <Row label="Equipment Status" value={csu.state} tone={tone} testId="bms-overview-csu-status" />
                <Row label="Inlet Temp" value={null} />
                <Row label="Outlet Temp" value={null} />
                <Row label="Delta T" value={null} />
              </Card>
            );
          })}
          <Card title="Yoga Air Purifiers" sub="ST1 and ST3 locations">
            {yoga.map((location) => (
              <div key={location.label} className="bmso-value mb-1.5">
                <p className="mb-1 text-[11.5px] text-[#9FB6D3]">
                  {location.label} <span className="text-[#6F8AAE]">({location.devID})</span>
                </p>
                <div className="grid grid-cols-6 gap-1">
                  {location.purifiers.map((p, i) => {
                    const tone: Tone = p.status === "on" ? "on" : "off";
                    return (
                      <div
                        key={p.sensor}
                        title={p.name}
                        data-testid={`bms-overview-${location.devID}-${p.sensor}`}
                        data-status={p.status ?? "unavailable"}
                        className="flex flex-col items-center rounded border border-[#1E3557] bg-[#0B1A30] px-0.5 py-1"
                      >
                        <PurifierArt tone={tone} />
                        <span className="text-[10px] text-[#9FB6D3]">AP-{i + 1}</span>
                        <span className="text-[10.5px] font-semibold leading-tight" style={{ color: p.status ? COLOR[tone] : GREY }}>
                          {p.status ? p.status.toUpperCase() : "N/A"}
                        </span>
                        <span className="text-[9.5px] leading-tight text-[#6F8AAE]">{p.value === null ? "" : `${Math.round(p.value)} ${p.unit}`}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            <Row label="Temperature" value={null} />
          </Card>
        </div>
        <p data-testid="bms-overview-summary" className="bmso-summary mt-3 text-center text-[12.5px] text-[#9FB6D3]">
          {ahus.map((a) => `${a.label}: ${a.state ?? "Unavailable"}`).join("  ·  ")}
          {csus.map((c) => `  ·  ${c.label}: ${c.state ?? "Unavailable"}`).join("")}
          {`  ·  Air purifiers ON ${on}, OFF ${off}, no reading ${purifiers.length - on - off}`}
        </p>
      </div>
    </div>
  );
}
