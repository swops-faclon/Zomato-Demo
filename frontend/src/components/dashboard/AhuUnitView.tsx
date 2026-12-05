import type { CSSProperties, ReactNode } from "react";
import { damperState, filterState, type AhuParameter } from "@/services/dashboard/ahu";
import { AHU_LIMITS, SITE_TIMEZONE } from "@/services/dashboard/config";
import type { RunStatusItem } from "@/services/dashboard/types";
import { formatNumber } from "./format";
import { Chip, Dot, Fact, FanMark, NO_READING, Panel, PartName, RunBadge, TONE_FILL, TONE_TEXT, ValueTag, temperature, upToOne, usable, type Tone } from "./AhuParts";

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
    <section className="flex shrink-0 flex-wrap items-center gap-x-[14px] gap-y-[8px] rounded-[8px] border border-[#E3E7EC] bg-white px-[16px] py-[8px]">
      <div
        data-testid="ahu-unit-card"
        data-running={running}
        className={`flex min-w-0 items-center gap-[10px] rounded-[6px] border-2 px-[10px] py-[4px] ${running ? "border-[#FF8080] bg-[#FFF1F1]" : "border-transparent"}`}
      >
        <FanMark running={running} hub={running ? "#FFF1F1" : "#FFFFFF"} />
        <h2 data-testid="ahu-title" className="truncate text-[20px] font-bold leading-tight text-[#1F2933]">{title}</h2>
        <p data-testid="ahu-place" className="truncate text-[13px] text-[#667085]">{place}</p>
        <span data-testid="ahu-status" className="flex items-center text-[14px]">
          <RunBadge status={status} live={live} title={statusTitle} unknown={unknown} />
        </span>
      </div>
      <span data-testid="ahu-mode" className="rounded-full bg-[#EAF2FF] px-[12px] py-[5px] text-[12px] font-bold leading-none text-[#1D4ED8]">{mode}</span>
      <span className="flex-1" />
      {updated ? <span data-testid="ahu-updated" className="text-[12px] text-[#667085]" title={time ?? undefined}>Updated {updated}</span> : null}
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

const signed = (n: number, digits: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

/**
 * A measured value against its set point: the value, the set point, how far
 * apart they are, and a bar with a mark at the set point (the middle of the
 * bar). The colour says whether the difference is good or a warning.
 */
function Tracked({ name, value, setpoint, difference, tone, share }: { name: ReactNode; value: ReactNode; setpoint: ReactNode; difference: ReactNode; tone: Tone | null; share: number | null }) {
  return (
    <div className="border-t border-[#F0F2F5] px-[16px] py-[10px]">
      <div className="flex items-center justify-between text-[13px] text-[#475467]">
        <span>{name}</span>
        <span data-tone={tone ?? ""} className={`text-[12px] font-bold ${tone ? TONE_TEXT[tone] : "text-[#667085]"}`}>{difference}</span>
      </div>
      <div className="mt-[2px] flex flex-wrap items-baseline gap-x-[8px]">
        {value}
        <span className="text-[12px] text-[#667085]">{setpoint}</span>
      </div>
      <div className="relative mt-[8px] h-[6px] rounded-full bg-[#EEF0F3]" aria-hidden="true">
        {share !== null && tone ? <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.round(share * 100)}%`, background: TONE_FILL[tone] }} /> : null}
        <span className="absolute left-1/2 top-[-4px] h-[14px] w-[2px] bg-[#1F2933]" />
      </div>
    </div>
  );
}

/** Where a value sits on a bar that runs from (set point − span) to (set point + span): 0 to 1, the set point in the middle. */
const shareOf = (value: number, setpoint: number, span: number) => Math.min(1, Math.max(0.02, 0.5 + (value - setpoint) / (2 * span)));

/**
 * The side column of a mapped AHU's pop-up: set point tracking (return air
 * and indoor CO2 against their set points), the air temperatures, and the
 * state of the filters and dampers. Every value is the unit's own live
 * reading; one that is missing or not valid shows "--", never a made-up value.
 */
export function AhuSidePanel({ run, live }: { run: MappedRun; live: boolean }) {
  const { card, parameters, devID } = run;
  const read = (key: AhuParameter) => (live && usable(parameters[key].value) ? parameters[key].value : null);
  const cell = (key: AhuParameter, text: (value: number) => string, className = "") => {
    const value = read(key);
    return (
      <span data-value={parameters[key].value ?? ""} title={`${devID} / ${parameters[key].sensor}`} className={className}>
        {value === null ? NO_READING : text(value)}
      </span>
    );
  };
  /** Filter: clean is good, dirty is a warning. Damper: open or closed, neither is a fault. */
  const state = (key: AhuParameter, name: string, rule: (value: number | null) => string | null, words: Record<string, [string, Tone]>) => {
    const meaning = live ? rule(parameters[key].value) : null;
    return (
      <Fact name={name} testId={`ahu-${key}`}>
        <span data-value={parameters[key].value ?? ""} data-state={meaning ?? ""} title={`${devID} / ${parameters[key].sensor}`}>
          {meaning ? <Chip text={words[meaning][0]} tone={words[meaning][1]} /> : NO_READING}
        </span>
      </Fact>
    );
  };
  const FILTER: Record<string, [string, Tone]> = { CLEAN: ["Clean", "good"], DIRTY: ["Dirty", "warn"] };
  const DAMPER: Record<string, [string, Tone]> = { CLOSE: ["Closed", "neutral"], OPEN: ["Open", "neutral"] };

  const returnAir = live && usable(card.returnAirC) ? card.returnAirC : null;
  const returnSet = read("returnSetpoint");
  const returnGap = returnAir !== null && returnSet !== null ? returnAir - returnSet : null;
  const returnTone: Tone | null = returnGap === null ? null : Math.abs(returnGap) <= AHU_LIMITS.returnBandC ? "good" : "warn";
  const co2 = read("co2");
  const co2Set = read("co2Setpoint");
  const co2Gap = co2 !== null && co2Set !== null ? co2 - co2Set : null;
  const co2Tone: Tone | null = co2Gap === null ? null : co2Gap <= 0 ? "good" : "warn";
  const big = "text-[22px] font-bold leading-tight text-[#1F2933]";

  return (
    <>
      <Panel title="Setpoint tracking" testId="ahu-tracking">
        <Tracked
          name="Return Air Temp"
          value={
            <span data-testid="ahu-return">
              <span data-value={card.returnAirC ?? ""} title={`${devID} / ${card.sensors.returnAir}`} className={big}>{live ? temperature(card.returnAirC) : NO_READING}</span>
            </span>
          }
          setpoint={<span data-testid="ahu-returnSetpoint">Setpoint {cell("returnSetpoint", (v) => `${upToOne(v)} °C`)}</span>}
          difference={returnGap === null ? NO_READING : `${signed(returnGap, 1)} °C`}
          tone={returnTone}
          share={returnGap === null ? null : shareOf(returnAir!, returnSet!, 5)}
        />
        <Tracked
          name={<>Indoor CO<sub>2</sub></>}
          value={<span data-testid="ahu-co2">{cell("co2", (v) => `${formatNumber(v, 0)} ppm`, big)}</span>}
          setpoint={<span data-testid="ahu-co2Setpoint">Setpoint {cell("co2Setpoint", (v) => `${formatNumber(v, 0)} ppm`)}</span>}
          difference={co2Gap === null ? NO_READING : `${signed(co2Gap, 0)} ppm`}
          tone={co2Tone}
          share={co2Gap === null || !co2Set ? null : shareOf(co2!, co2Set, co2Set)}
        />
      </Panel>

      <Panel title="Air temperatures">
        <Fact name="Supply Air" testId="ahu-supply">
          <span data-value={card.supplyAirC ?? ""} title={`${devID} / ${card.sensors.supplyAir}`}>{live ? temperature(card.supplyAirC) : NO_READING}</span>
        </Fact>
        <Fact name="Return Air">{live ? temperature(card.returnAirC) : NO_READING}</Fact>
        <Fact name="ΔT (Return − Supply)" testId="ahu-delta">
          <span data-value={card.deltaT ?? ""} title="Return air minus supply air">{live ? temperature(card.deltaT) : NO_READING}</span>
        </Fact>
      </Panel>

      <Panel title="Component status" testId="ahu-components">
        {state("filter1", "Filter 1", filterState, FILTER)}
        {state("filter2", "Filter 2", filterState, FILTER)}
        {state("damper1", "Fresh Air Damper 1", damperState, DAMPER)}
        {state("damper2", "Fresh Air Damper 2", damperState, DAMPER)}
      </Panel>
    </>
  );
}

/** The parts of the unit, by their place across the picture (0 to 1000). */
const PART = { inlet: 55, damper: 200, filters: 360, coil: 530, fan: 740, outlet: 945 };

/** The unit seen from the side. While it runs, the fan turns and air moves through it from left to right. */
function FlowPicture({ running }: { running: boolean }) {
  return (
    <svg viewBox="0 0 1000 150" role="img" aria-label={running ? "Air handling unit, running" : "Air handling unit, stopped"} data-testid="ahu-diagram" data-running={running} className="block h-auto w-full">
      <defs>
        <pattern id="ahu-mesh" width="7" height="7" patternUnits="userSpaceOnUse">
          <rect width="7" height="7" fill="#98A2B3" />
          <path d="M0 0l7 7M7 0L0 7" stroke="#E4E7EC" strokeWidth="1.4" />
        </pattern>
      </defs>
      {/* Inlet, casing, outlet */}
      <rect x="0" y="20" width="110" height="110" fill="#CBD5E1" />
      <rect x="890" y="20" width="110" height="110" fill="#CBD5E1" />
      <rect x="110" y="5" width="780" height="140" rx="4" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="2" />
      {/* Fresh air damper */}
      <rect x={PART.damper - 17} y="12" width="34" height="126" fill="#E2E8F0" />
      <path d={[30, 53, 76, 99, 122].map((y) => `M${PART.damper - 10} ${y}h20`).join("")} stroke="#64748B" strokeWidth="4" strokeLinecap="round" />
      {/* Two filters */}
      {[PART.filters - 22, PART.filters + 22].map((x) => (
        <rect key={x} x={x - 15} y="12" width="30" height="126" fill="url(#ahu-mesh)" />
      ))}
      {/* Chilled water coil */}
      <rect x={PART.coil - 18} y="12" width="36" height="126" fill="#E2E8F0" />
      <path d={`M${PART.coil} 20c11 6-9 11 0 17s-9 11 0 17-9 11 0 17-9 11 0 17-9 11 0 17-9 11 0 17`} fill="none" stroke="#2E90FA" strokeWidth="2.6" strokeLinecap="round" />
      {/* Fan */}
      <circle cx={PART.fan} cy="75" r="60" fill="#CBD5E1" />
      <circle cx={PART.fan} cy="75" r="48" fill="#334155" />
      <g className={running ? "ahu-fan-run" : undefined} style={{ transformOrigin: `${PART.fan}px 75px` }}>
        {[0, 40, 80, 120, 160, 200, 240, 280, 320].map((a) => (
          <path key={a} transform={`rotate(${a} ${PART.fan} 75)`} d={`M${PART.fan} 75c6-12 6-26-2-40-9 2-16 8-19 16 4 11 11 19 21 24z`} fill="#94A3B8" />
        ))}
      </g>
      <circle cx={PART.fan} cy="75" r="15" fill="#CBD5E1" />
      {/* Air moving through the unit, only while it runs */}
      {running ? (
        <g data-testid="ahu-airflow" fill="none" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ "--ahu-air-from": "20px", "--ahu-air-to": "975px" } as CSSProperties}>
          {[36, 75, 114].map((y, row) =>
            [0, 1, 2].map((n) => (
              <path key={`${y}-${n}`} d={`M-14 ${y}h18m-7-6 7 6-7 6`} className="ahu-air" style={{ animationDelay: `${n * 0.8 + row * 0.27}s` }} />
            )),
          )}
        </g>
      ) : null}
    </svg>
  );
}

/**
 * The process view of a mapped AHU: the unit's picture with a value tag
 * joined to each part: return air, fresh air damper feedback, the filters,
 * the chilled water valve feedback, the fan, supply air.
 */
export function AhuProcessView({ run, live, status }: { run: MappedRun; live: boolean; status: "on" | "off" | null }) {
  const { card, parameters, devID } = run;
  const percent = (key: AhuParameter) => {
    const value = live && usable(parameters[key].value) ? parameters[key].value : null;
    return (
      <span data-testid={`ahu-${key}`}>
        <span data-value={parameters[key].value ?? ""} title={`${devID} / ${parameters[key].sensor}`}>{value === null ? NO_READING : `${upToOne(value)} %`}</span>
      </span>
    );
  };
  const filters = live ? [filterState(parameters.filter1.value), filterState(parameters.filter2.value)] : [null, null];
  const filterTone: Tone | null = filters.includes("DIRTY") ? "warn" : filters.every((f) => f === "CLEAN") ? "good" : null;
  const dampers = live ? [damperState(parameters.damper1.value), damperState(parameters.damper2.value)] : [null, null];
  const damperWord = dampers.includes("OPEN") ? "open" : dampers.every((d) => d === "CLOSE") ? "closed" : null;

  return (
    <Panel title="Process view" testId="ahu-parameters" className="overflow-x-auto" device={devID}>
      <div data-mapped="true" className="min-w-[760px] px-[70px] pb-[14px]">
        <div className="relative pb-[20px] pt-[76px]">
          <ValueTag x={PART.inlet} label="Return air">{live ? temperature(card.returnAirC) : NO_READING}</ValueTag>
          <ValueTag x={PART.damper} label="Fresh air damper">
            {percent("freshAirDamper")}
            {damperWord ? <span className="text-[11px] font-normal text-[#475467]">{damperWord}</span> : null}
          </ValueTag>
          <ValueTag x={PART.filters} label="Filters">
            {filterTone ? (
              <>
                <Dot tone={filterTone} />
                <span className={TONE_TEXT[filterTone]}>{filterTone === "good" ? "Clean" : "Dirty"}</span>
              </>
            ) : (
              NO_READING
            )}
          </ValueTag>
          <ValueTag x={PART.coil} label="CHW valve">{percent("chilledWater")}</ValueTag>
          <ValueTag x={PART.fan} label="Fan">
            <RunBadge status={status} live={live} />
          </ValueTag>
          <ValueTag x={PART.outlet} label="Supply air">{live ? temperature(card.supplyAirC) : NO_READING}</ValueTag>
          <FlowPicture running={status === "on"} />
          <PartName x={PART.damper}>Fresh Air Damper</PartName>
          <PartName x={PART.filters}>Filters</PartName>
          <PartName x={PART.coil}>Chilled Water Coil</PartName>
          <PartName x={PART.fan}>Fan</PartName>
        </div>
      </div>
    </Panel>
  );
}
