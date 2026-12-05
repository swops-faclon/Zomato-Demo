"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { hasLoaderLeft, subscribeLoaderLeft } from "@/components/loading/ready";

/** The animation plays for this long, then fades for FADE_MS: under 3 seconds in all. */
export const OVERVIEW_MS = 2500;
const FADE_MS = 400;

const CYAN = "#22D3EE";
const BLUE = "#60A5FA";
const GREEN = "#34D399";
const AMBER = "#FBBF24";
const LINE = "#4C76AD";

/** A ventilation fan that keeps turning. */
function Fan({ cx, cy, r, color = CYAN }: { cx: number; cy: number; r: number; color?: string }) {
  return (
    <g transform={`translate(${cx} ${cy})`}>
      <circle r={r} fill="#081528" stroke={color} strokeWidth="1.5" />
      <g className="bmso-spin" fill={color}>
        {[0, 90, 180, 270].map((a) => (
          <path key={a} transform={`rotate(${a})`} d={`M0 0C${r * 0.45}-${r * 0.25} ${r * 0.5}-${r * 0.75} 0-${r * 0.82}-${r * 0.3}-${r * 0.5}-${r * 0.2}-${r * 0.2} 0 0z`} />
        ))}
      </g>
      <circle r={r * 0.14} fill="#081528" stroke={color} strokeWidth="1" />
    </g>
  );
}

/** A pipe, duct or cable with dots moving along it. */
function Flow({ d, color, width = 4, pipe = 9, delay }: { d: string; color: string; width?: number; pipe?: number; delay?: string }) {
  return (
    <g>
      <path d={d} fill="none" stroke="#0C1D36" strokeWidth={pipe} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke="#2B4466" strokeWidth={pipe} strokeLinecap="round" strokeLinejoin="round" opacity="0.55" />
      <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" className="bmso-flow" style={{ animationDelay: delay }} />
    </g>
  );
}

/** A glowing sensor point with its signal ring. */
function Sensor({ cx, cy, color = CYAN, delay = 0 }: { cx: number; cy: number; color?: string; delay?: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r="9" fill="none" stroke={color} strokeWidth="1.5" className="bms-ping" style={{ animationDelay: `${delay}s` }} />
      <circle cx={cx} cy={cy} r="4" fill={color} filter="url(#bmso-glow)" />
    </g>
  );
}

/** A casing drawn with a top and a side face, so it reads as a solid box. */
function Box({ x, y, w, h, depth = 12 }: { x: number; y: number; w: number; h: number; depth?: number }) {
  return (
    <g>
      <path d={`M${x} ${y}l${depth}-${depth * 0.6}h${w}l-${depth} ${depth * 0.6}z`} fill="#2A4C7A" />
      <path d={`M${x + w} ${y}l${depth}-${depth * 0.6}v${h}l-${depth} ${depth * 0.6}z`} fill="#0A1930" />
      <rect x={x} y={y} width={w} height={h} rx="2" fill="url(#bmso-case)" stroke={LINE} strokeWidth="1.5" />
    </g>
  );
}

const FLOORS = [0, 1, 2, 3, 4, 5, 6, 7];

/** The whole scene: a building, the systems that serve it, and the control hub that watches them. */
function Scene() {
  return (
    <svg viewBox="0 0 900 540" aria-hidden="true" className="h-auto max-h-full w-full max-w-[1100px]">
      <defs>
        <linearGradient id="bmso-case" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1C3558" />
          <stop offset="1" stopColor="#0F2140" />
        </linearGradient>
        <linearGradient id="bmso-front" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1A3357" />
          <stop offset="1" stopColor="#0E1F3B" />
        </linearGradient>
        <linearGradient id="bmso-side" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0C1B33" />
          <stop offset="1" stopColor="#071224" />
        </linearGradient>
        <radialGradient id="bmso-floor" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#1C4A7A" stopOpacity="0.55" />
          <stop offset="1" stopColor="#1C4A7A" stopOpacity="0" />
        </radialGradient>
        <filter id="bmso-glow" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="2.5" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Ground */}
      <ellipse cx="450" cy="424" rx="400" ry="46" fill="url(#bmso-floor)" />
      <path d="M60 420h780" stroke="#2B4466" strokeWidth="1.5" />

      {/* ---- 0–1 s: the building, its floors lighting up ---- */}
      <g className="bmso-s0">
        <path d="M540 130l60-30v290l-60 30z" fill="url(#bmso-side)" stroke={LINE} strokeWidth="1.5" />
        <path d="M360 130l60-30h180l-60 30z" fill="#254570" stroke={LINE} strokeWidth="1.5" />
        <rect x="360" y="130" width="180" height="290" fill="url(#bmso-front)" stroke={LINE} strokeWidth="1.5" />
        {FLOORS.map((floor) => {
          const y = 386 - floor * 35;
          return (
            <g key={floor} className="bmso-floor" style={{ animationDelay: `${0.1 + floor * 0.1}s` }}>
              {[0, 1, 2, 3].map((col) => (
                <rect key={col} x={374 + col * 41} y={y} width="30" height="20" rx="2" />
              ))}
              <path d={`M548 ${y - 4}l44-22v18l-44 22z`} />
            </g>
          );
        })}
        {FLOORS.slice(1).map((floor) => (
          <path key={floor} d={`M360 ${416 - floor * 35}h180l60-30`} fill="none" stroke="#2B4466" strokeWidth="1" />
        ))}
        <rect x="434" y="396" width="32" height="24" rx="2" fill="#081528" stroke={LINE} strokeWidth="1.5" />
        {/* Roof: ventilation */}
        <Box x={392} y={98} w={44} h={22} depth={8} />
        <Box x={462} y={98} w={44} h={22} depth={8} />
        <Fan cx={414} cy={109} r={8} />
        <Fan cx={484} cy={109} r={8} />
        <g fill="none" stroke="#7DD3FC" strokeWidth="1.5" strokeLinecap="round" className="bmso-rise">
          <path d="M408 88c-3-5 3-7 0-12M420 88c-3-5 3-7 0-12M478 88c-3-5 3-7 0-12M490 88c-3-5 3-7 0-12" />
        </g>
        {/* Network between the floors */}
        <path d="M350 400V150" fill="none" stroke={GREEN} strokeWidth="2" strokeLinecap="round" className="bmso-flow" />
        <Sensor cx={350} cy={150} color={GREEN} />
        <Sensor cx={350} cy={275} color={GREEN} delay={0.3} />
        <Sensor cx={350} cy={400} color={GREEN} delay={0.6} />
      </g>

      {/* ---- 1–2 s: the systems at work ---- */}
      <g className="bmso-s1">
        {/* Air handling: a unit with a fan, and a duct into the building */}
        <Flow d="M232 335H360" color="#7DD3FC" pipe={16} />
        <Box x={110} y={300} w={122} h={72} />
        <g stroke={LINE} strokeWidth="1.2">
          <path d="M126 308v56M131 308v56M136 308v56" />
          <path d="M152 310c7 8-7 14 0 22s-7 14 0 22" fill="none" stroke="#7DD3FC" />
          <path d="M162 310c7 8-7 14 0 22s-7 14 0 22" fill="none" stroke="#7DD3FC" />
        </g>
        <Fan cx={200} cy={336} r={20} />

        {/* Cooling: a unit with two fans on top and a chilled loop to the building */}
        <Flow d="M212 205H300V240H360" color={BLUE} />
        <Box x={110} y={176} w={102} h={58} />
        <Fan cx={140} cy={190} r={11} color={BLUE} />
        <Fan cx={182} cy={190} r={11} color={BLUE} />
        <g stroke={BLUE} strokeWidth="1.5" strokeLinecap="round" className="bms-blink">
          <path d="M161 208v20M152 213l18 10M170 213l-18 10" />
        </g>

        {/* Electrical: a switchboard and a feeder with energy moving along it */}
        <Flow d="M690 345H600" color={AMBER} pipe={7} width={3.5} />
        <Box x={690} y={300} w={86} h={84} />
        <path d="M736 316l-14 26h12l-5 22 17-30h-12z" fill={AMBER} filter="url(#bmso-glow)" className="bms-blink" />
        <g fill={GREEN}>
          <circle cx="702" cy="312" r="2.5" className="bms-blink" />
          <circle cx="702" cy="322" r="2.5" className="bms-blink" style={{ animationDelay: "0.3s" }} />
        </g>

        {/* Water: a tank, a pump and the pipe run */}
        <Flow d="M700 214H650V262H600" color={CYAN} />
        <path d="M712 150h56a6 6 0 0 1 6 6v64a6 6 0 0 1-6 6h-56a6 6 0 0 1-6-6v-64a6 6 0 0 1 6-6z" fill="url(#bmso-case)" stroke={LINE} strokeWidth="1.5" />
        <ellipse cx="740" cy="150" rx="34" ry="7" fill="#2A4C7A" stroke={LINE} strokeWidth="1.5" />
        <rect x="712" y="184" width="56" height="38" rx="3" fill={CYAN} opacity="0.28" className="bmso-level" />
        <path d="M712 186q7-5 14 0t14 0 14 0 14 0" fill="none" stroke={CYAN} strokeWidth="1.5" className="bmso-wave" />
        <Fan cx={676} cy={214} r={11} color={CYAN} />

        {/* Temperature and humidity monitoring, as signs only */}
        <g transform="translate(626 150)">
          <rect x="-4" y="-22" width="8" height="30" rx="4" fill="#081528" stroke="#F87171" strokeWidth="1.5" />
          <rect x="-1.5" y="-12" width="3" height="20" rx="1.5" fill="#F87171" className="bmso-mercury" />
          <circle cy="12" r="7" fill="#F87171" filter="url(#bmso-glow)" />
        </g>
        <g transform="translate(300 150)" className="bmso-drop">
          <path d="M0-16C8-4 11 2 11 7a11 11 0 0 1-22 0c0-5 3-11 11-23z" fill="#0B2A4A" stroke="#7DD3FC" strokeWidth="1.5" />
          <path d="M-5 8a6 6 0 0 0 5 5" fill="none" stroke="#7DD3FC" strokeWidth="1.5" strokeLinecap="round" />
        </g>
        <Sensor cx={572} cy={170} color="#F87171" delay={0.2} />
        <Sensor cx={572} cy={300} delay={0.5} />
        <Sensor cx={300} cy={205} color={BLUE} delay={0.1} />
        <Sensor cx={300} cy={335} color="#7DD3FC" delay={0.4} />
      </g>

      {/* ---- 2–3 s: everything reports to one control hub ---- */}
      <g className="bmso-s2">
        <g fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M171 384V486H392" stroke="#7DD3FC" className="bmso-data" />
          <path d="M96 205H76V500H392" stroke={BLUE} className="bmso-data" />
          <path d="M733 396V486H508" stroke={AMBER} className="bmso-data" />
          <path d="M786 190H824V500H508" stroke={CYAN} className="bmso-data" />
          <path d="M450 420V446" stroke={GREEN} className="bmso-data" />
        </g>
        <circle cx="450" cy="484" r="52" fill="none" stroke={CYAN} strokeWidth="1.2" className="bmso-ring" />
        <circle cx="450" cy="484" r="52" fill="none" stroke={CYAN} strokeWidth="1.2" className="bmso-ring" style={{ animationDelay: "0.35s" }} />
        <rect x="392" y="448" width="116" height="68" rx="6" fill="#0B1A30" stroke={CYAN} strokeWidth="1.8" filter="url(#bmso-glow)" />
        <rect x="392" y="448" width="116" height="68" rx="6" fill="#0B1A30" stroke={CYAN} strokeWidth="1.8" />
        <path d="M402 496l14-10 12 6 14-18 12 10 14-14 12 8 10-6" fill="none" stroke={GREEN} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="bmso-trace" />
        <g fill={CYAN}>
          {[0, 1, 2, 3, 4].map((i) => (
            <rect key={i} x={404 + i * 9} y="458" width="5" height="12" rx="1" className="bmso-bar" style={{ animationDelay: `${i * 0.12}s` }} />
          ))}
        </g>
        <g>
          {[GREEN, GREEN, AMBER, GREEN].map((color, i) => (
            <circle key={i} cx={466 + i * 11} cy="464" r="3" fill={color} className="bms-blink" style={{ animationDelay: `${i * 0.2}s` }} />
          ))}
        </g>
        <path d="M436 516h28l4 8h-36z" fill="#254570" />
      </g>
    </svg>
  );
}

/**
 * A short, general picture of a building management system, played once after
 * the loading screen: a building, its ventilation, cooling, power and water,
 * its sensors, and the control hub they report to. It carries no names, no
 * readings and no data of the dashboard, and asks the server for nothing. It
 * is on screen for under 3 seconds and never returns.
 */
export function BmsOverview() {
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

  return (
    <div
      data-bms-loader=""
      data-testid="bms-overview"
      data-state={phase}
      role="img"
      aria-label="Building management system animation"
      className={`bmso fixed inset-0 z-[90] flex items-center justify-center overflow-hidden p-4 ${phase === "leaving" ? "bmso-leaving" : ""}`}
      style={{ transitionDuration: `${FADE_MS}ms` }}
    >
      <div className="bms-grid absolute inset-0" aria-hidden="true" />
      <div className="relative flex h-full w-full items-center justify-center">
        <Scene />
      </div>
    </div>
  );
}
