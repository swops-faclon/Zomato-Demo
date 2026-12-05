import type { CSSProperties, ReactNode } from "react";
import { damperState, filterState, type AhuParameter } from "@/services/dashboard/ahu";
import { SITE_TIMEZONE } from "@/services/dashboard/config";
import type { RunStatusItem } from "@/services/dashboard/types";
import { formatNumber } from "./format";
import { FanMark, NO_READING, RunBadge, STATE_COLOR, StateBadge, temperature, titleCase, upToOne, usable } from "./AhuParts";

type MappedRun = RunStatusItem & { card: NonNullable<RunStatusItem["card"]>; parameters: NonNullable<RunStatusItem["parameters"]> };

/** True for a unit whose card and parameter sensors are mapped (AHU 1, AHU 2). */
export const isMapped = (run: RunStatusItem | undefined): run is MappedRun => !!run?.card && !!run.parameters;

/** "14:21" at the site, from the ISO time of a reading. */
export function clock(time: string | null): string | null {
  const at = time ? new Date(time) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  return at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: SITE_TIMEZONE });
}

interface HeaderProps {
  title: string;
  place: string;
  live: boolean;
  status: "on" | "off" | null;
  /** Where the run status comes from, for the tooltip. */
  statusTitle: string;
  /** The control mode, already worded. */
  mode: ReactNode;
  /** ISO time of the readings; null when there is none. */
  time: string | null;
  /** The pop-up's time picker, logo and close button. */
  controls: ReactNode;
  /** The words for a run status that is not known; default "Unavailable". */
  unknown?: string;
}

/**
 * The heading of a unit's pop-up (AHU 1, AHU 2, CSU): its name and place, run
 * status and control mode on one line. While the unit runs, the name and its
 * status are framed in red on a pale red ground, with a red turning fan; the
 * rest of the line stays as it is.
 */
export function UnitHeader({ title, place, live, status, statusTitle, mode, time, controls, unknown }: HeaderProps) {
  const running = status === "on";
  const updated = live ? clock(time) : null;
  return (
    <section className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded bg-white px-4 py-2">
      <div
        data-testid="ahu-unit-card"
        data-running={running}
        className={`flex min-w-0 items-center gap-3 rounded border-2 px-[10px] py-[4px] ${running ? "border-[#FF8080] bg-[#FFF1F1]" : "border-transparent"}`}
      >
        <FanMark running={running} hub={running ? "#FFF1F1" : "#FFFFFF"} />
        <h2 data-testid="ahu-title" className="truncate text-[22px] font-semibold leading-tight">{title}</h2>
        <p data-testid="ahu-place" className="truncate text-[15px] text-[#5B6370]">{place}</p>
        <span data-testid="ahu-status" className="flex items-center text-[14px]">
          <RunBadge status={status} live={live} title={statusTitle} unknown={unknown} />
        </span>
      </div>
      <span data-testid="ahu-mode" className="rounded border border-[#D5DBE3] bg-[#EEF2F7] px-2 py-[3px] text-[12px] font-bold leading-none">{mode}</span>
      <span className="flex-1" />
      {updated ? <span data-testid="ahu-updated" className="text-[12px] text-[#7A828E]" title={time ?? undefined}>Updated {updated}</span> : null}
      {controls}
    </section>
  );
}

/** The heading of a mapped AHU. */
export function AhuUnitHeader({ title, place, run, live, status, controls }: { title: string; place: string; run: MappedRun; live: boolean; status: "on" | "off" | null; controls: ReactNode }) {
  return (
    <UnitHeader
      title={title}
      place={place}
      live={live}
      status={status}
      statusTitle={`${run.devID} / ${run.sensor}: ${run.value}`}
      mode={<span data-value={run.card.mode ?? ""} title={`${run.devID} / ${run.card.sensors.mode}`}>{live && run.card.mode ? run.card.mode : NO_READING}</span>}
      time={run.time}
      controls={controls}
    />
  );
}

/** One large number with its name; below it, an optional line about its set point. */
export function Tile({ name, children, below }: { name: ReactNode; children: ReactNode; below?: ReactNode }) {
  return (
    <div className="rounded bg-white px-4 py-3">
      <p className="text-[12px] uppercase tracking-[0.04em] text-[#5B6370]">{name}</p>
      {children}
      <div className="mt-1 min-h-[18px] text-[13px] text-[#5B6370]">{below}</div>
    </div>
  );
}

/** The parts of the unit, by their place across the picture (0 to 1000). */
const PART = { damper: 170, filters: 342, coil: 520, fan: 740 };

/** The unit seen from the side. While it runs, the fan turns and air moves through it from left to right. */
function FlowPicture({ running }: { running: boolean }) {
  return (
    <svg viewBox="0 0 1000 170" role="img" aria-label={running ? "Air handling unit, running" : "Air handling unit, stopped"} data-testid="ahu-diagram" data-running={running} className="block h-auto w-full">
      <defs>
        <pattern id="ahu-mesh" width="7" height="7" patternUnits="userSpaceOnUse">
          <rect width="7" height="7" fill="#8FA3BD" />
          <path d="M0 0l7 7M7 0L0 7" stroke="#DCE6F2" strokeWidth="1.4" />
        </pattern>
      </defs>
      {/* Inlet, casing, outlet */}
      <rect x="0" y="20" width="90" height="130" fill="#A3BCD8" />
      <rect x="910" y="20" width="90" height="130" fill="#A3BCD8" />
      <rect x="90" y="10" width="820" height="150" fill="#EAF3FE" />
      <rect x="90" y="10" width="5" height="150" fill="#D5E0EE" />
      <rect x="905" y="10" width="5" height="150" fill="#D5E0EE" />
      {/* Fresh air damper */}
      <rect x={PART.damper - 20} y="14" width="40" height="142" fill="#D5E0EE" />
      <path d={[32, 58, 84, 110, 136].map((y) => `M${PART.damper - 12} ${y}h24`).join("")} stroke="#6B7F9C" strokeWidth="4" strokeLinecap="round" />
      {/* Two filters */}
      {[PART.filters - 25, PART.filters + 25].map((x) => (
        <g key={x}>
          <rect x={x - 17} y="14" width="34" height="142" fill="#D5E0EE" />
          <rect x={x - 14} y="17" width="28" height="136" fill="url(#ahu-mesh)" />
        </g>
      ))}
      {/* Chilled water coil */}
      <rect x={PART.coil - 20} y="14" width="40" height="142" fill="#D5E0EE" />
      <path d={`M${PART.coil} 22c12 7-10 12 0 19s-10 12 0 19-10 12 0 19-10 12 0 19-10 12 0 19-10 12 0 19`} fill="none" stroke="#4F9BF5" strokeWidth="2.6" strokeLinecap="round" />
      {/* Fan */}
      <circle cx={PART.fan} cy="85" r="68" fill="#C6D5EA" />
      <circle cx={PART.fan} cy="85" r="55" fill="#3B4658" />
      <g className={running ? "ahu-fan-run" : undefined} style={{ transformOrigin: `${PART.fan}px 85px` }}>
        {[0, 40, 80, 120, 160, 200, 240, 280, 320].map((a) => (
          <path key={a} transform={`rotate(${a} ${PART.fan} 85)`} d={`M${PART.fan} 85c7-14 7-30-2-46-11 2-19 9-22 19 5 12 13 21 24 27z`} fill="#8FA4C4" />
        ))}
      </g>
      <circle cx={PART.fan} cy="85" r="18" fill="#C6D5EA" />
      {/* Air moving through the unit, only while it runs */}
      {running ? (
        <g data-testid="ahu-airflow" fill="none" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ "--ahu-air-from": "20px", "--ahu-air-to": "975px" } as CSSProperties}>
          {[42, 85, 128].map((y, row) =>
            [0, 1, 2].map((n) => (
              <path key={`${y}-${n}`} d={`M-14 ${y}h18m-7-6 7 6-7 6`} className="ahu-air" style={{ animationDelay: `${n * 0.8 + row * 0.27}s` }} />
            )),
          )}
        </g>
      ) : null}
    </svg>
  );
}

/** Text placed over or under a part of the picture, centred on it. */
export function At({ x, children, className = "" }: { x: number; children: ReactNode; className?: string }) {
  return (
    <div className={`absolute flex -translate-x-1/2 flex-col items-center gap-1.5 whitespace-nowrap ${className}`} style={{ left: `${x / 10}%` }}>
      {children}
    </div>
  );
}

/**
 * The body of a mapped unit's pop-up: four key numbers, each measured value
 * with its set point, then the unit's picture with every reading on the part
 * it belongs to. Every value is the unit's own live reading; one that is
 * missing or not valid shows "--", never a made-up value.
 */
export function AhuUnitView({ run, live, status }: { run: MappedRun; live: boolean; status: "on" | "off" | null }) {
  const { card, parameters, devID } = run;
  const running = status === "on";
  const read = (key: AhuParameter) => (live && usable(parameters[key].value) ? parameters[key].value : null);

  /** A reading that is a number with a unit. */
  const number = (key: AhuParameter, text: (value: number) => string, className = "") => {
    const value = read(key);
    return (
      <span data-value={parameters[key].value ?? ""} title={`${devID} / ${parameters[key].sensor}`} className={className}>
        {value === null ? NO_READING : text(value)}
      </span>
    );
  };
  /** A reading that is one of two states, with its number in the pair. */
  const state = (key: AhuParameter, n: number, rule: (value: number | null) => string | null) => {
    const meaning = live ? rule(parameters[key].value) : null;
    return (
      <span data-testid={`ahu-${key}`} className="flex items-center gap-1 text-[12px] text-[#5B6370]">
        {n}
        <span data-value={parameters[key].value ?? ""} data-state={meaning ?? ""} title={`${devID} / ${parameters[key].sensor}`} className="font-semibold text-[#2B2B2B]">
          {meaning ? <StateBadge text={titleCase(meaning)} color={STATE_COLOR[titleCase(meaning)]} /> : NO_READING}
        </span>
      </span>
    );
  };

  const returnAir = live && usable(card.returnAirC) ? card.returnAirC : null;
  const returnSet = read("returnSetpoint");
  const co2 = read("co2");
  const co2Set = read("co2Setpoint");
  const signed = (n: number, digits: number) => `${n > 0 ? "+" : ""}${n.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
  const big = "block text-[28px] font-bold leading-tight";
  const end = "flex w-[120px] shrink-0 flex-col justify-center";

  return (
    <>
      <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          name="Return Air Temp"
          below={
            <span data-testid="ahu-returnSetpoint">
              Setpoint {number("returnSetpoint", (v) => `${upToOne(v)} °C`)}
              {returnAir !== null && returnSet !== null ? <> · {signed(returnAir - returnSet, 1)} °C</> : null}
            </span>
          }
        >
          <p data-testid="ahu-return">
            <span data-value={card.returnAirC ?? ""} title={`${devID} / ${card.sensors.returnAir}`} className={big}>{live ? temperature(card.returnAirC) : NO_READING}</span>
          </p>
        </Tile>
        <Tile name="Supply Air Temp">
          <p data-testid="ahu-supply">
            <span data-value={card.supplyAirC ?? ""} title={`${devID} / ${card.sensors.supplyAir}`} className={big}>{live ? temperature(card.supplyAirC) : NO_READING}</span>
          </p>
        </Tile>
        <Tile name="ΔT (Return − Supply)">
          <p data-testid="ahu-delta">
            <span data-value={card.deltaT ?? ""} title="Return air minus supply air" className={big}>{live ? temperature(card.deltaT) : NO_READING}</span>
          </p>
        </Tile>
        <Tile
          name={<>Indoor CO<sub>2</sub></>}
          below={
            <span data-testid="ahu-co2Setpoint">
              Setpoint {number("co2Setpoint", (v) => `${formatNumber(v, 0)} ppm`)}
              {co2 !== null && co2Set !== null ? <> · {signed(co2 - co2Set, 0)} ppm</> : null}
            </span>
          }
        >
          <p data-testid="ahu-co2">{number("co2", (v) => `${formatNumber(v, 0)} ppm`, big)}</p>
        </Tile>
      </div>

      <section data-testid="ahu-parameters" data-mapped="true" className="shrink-0 overflow-x-auto rounded bg-white px-4 py-3">
        <h3 className="mb-1 text-[16px] font-semibold">Unit</h3>
        <div className="flex min-w-[860px] items-stretch gap-3">
          <div className={end}>
            <span className="text-[12px] uppercase tracking-[0.04em] text-[#5B6370]">Return Air</span>
            <span className="text-[20px] font-bold">{live ? temperature(card.returnAirC) : NO_READING}</span>
          </div>
          <div className="relative min-w-0 flex-1 pb-[62px] pt-[26px] text-[13px]">
            <At x={PART.damper} className="top-0 text-[#5B6370]">Fresh Air Damper</At>
            <At x={PART.filters} className="top-0 text-[#5B6370]">Filters</At>
            <At x={PART.coil} className="top-0 text-[#5B6370]">Chilled Water Coil</At>
            <At x={PART.fan} className="top-0 text-[#5B6370]">Fan</At>
            <FlowPicture running={running} />
            <At x={PART.damper} className="bottom-0 h-[54px]">
              <span className="flex gap-2">
                {state("damper1", 1, damperState)}
                {state("damper2", 2, damperState)}
              </span>
              <span data-testid="ahu-freshAirDamper" className="text-[#5B6370]">
                Feedback {number("freshAirDamper", (v) => `${upToOne(v)} %`, "font-semibold text-[#2B2B2B]")}
              </span>
            </At>
            <At x={PART.filters} className="bottom-0 h-[54px]">
              <span className="flex gap-2">
                {state("filter1", 1, filterState)}
                {state("filter2", 2, filterState)}
              </span>
            </At>
            <At x={PART.coil} className="bottom-0 h-[54px]">
              <span data-testid="ahu-chilledWater" className="text-[#5B6370]">
                Valve {number("chilledWater", (v) => `${upToOne(v)} %`, "font-semibold text-[#2B2B2B]")}
              </span>
            </At>
            <At x={PART.fan} className="bottom-0 h-[54px]">
              <RunBadge status={status} live={live} />
            </At>
          </div>
          <div className={end}>
            <span className="text-[12px] uppercase tracking-[0.04em] text-[#5B6370]">Supply Air</span>
            <span className="text-[20px] font-bold">{live ? temperature(card.supplyAirC) : NO_READING}</span>
          </div>
        </div>
      </section>
    </>
  );
}
