import type { CSSProperties, ReactNode } from "react";
import { CSU_MODE_TEXT, type CsuReading } from "@/services/dashboard/csu";
import type { RunStatusItem } from "@/services/dashboard/types";
import { Fact, NO_READING, Panel, PartName, RunBadge, StateBadge, ValueTag, usable } from "./AhuParts";
import { UnitHeader } from "./AhuUnitView";

type CsuRun = RunStatusItem & { csu: NonNullable<RunStatusItem["csu"]> };

/** True for the CSU: the unit that carries trip, mode, flow and BTU readings. */
export const isCsu = (run: RunStatusItem | undefined): run is CsuRun => !!run?.csu;

const UNKNOWN = <span className="font-normal text-[#9AA1AB]">Unknown</span>;
const two = (value: number) => value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const upToTwo = (value: number) => value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const from = (devID: string, sensor: string) => `${devID} / ${sensor}`;

/**
 * The CSU's ON / OFF switch. It is a picture of the run-status feedback and
 * nothing else: it has no handler, takes no focus and no pointer, and sends
 * nothing anywhere. Green and right for ON, grey and left for OFF, as the
 * ON / OFF marks of the AHUs; dashed with no knob when there is no valid reading.
 */
function FeedbackSwitch({ status, title }: { status: "on" | "off" | null; title: string }) {
  const track = status === "on" ? "bg-[#0A8A26]" : status === "off" ? "bg-[#4B4B4B]" : "border border-dashed border-[#9AA1AB] bg-[#F3F4F6]";
  return (
    <span
      role="switch"
      aria-checked={status === "on"}
      aria-readonly="true"
      aria-disabled="true"
      aria-label={`CSU ${status ? status.toUpperCase() : "status not known"}, shown from feedback, cannot be changed here`}
      data-testid="csu-toggle"
      data-state={status ?? "unknown"}
      title={title}
      className="pointer-events-none flex shrink-0 select-none items-center gap-[8px]"
    >
      <span className={`relative block h-[24px] w-[44px] shrink-0 rounded-full transition-colors ${track}`}>
        {status ? <span className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white transition-[left] ${status === "on" ? "left-[23px]" : "left-[3px]"}`} /> : null}
      </span>
      <span className="w-[30px] text-[13px] font-bold">{status ? status.toUpperCase() : NO_READING}</span>
    </span>
  );
}

/** The heading of the CSU's pop-up: as an AHU's, with the mode read from the CSU's two mode sensors. */
export function CsuUnitHeader({ title, place, run, live, status, controls }: { title: string; place: string; run: CsuRun; live: boolean; status: "on" | "off" | null; controls: ReactNode }) {
  const { csu } = run;
  const mode = live ? csu.mode : null;
  return (
    <UnitHeader
      title={title}
      place={place}
      live={live}
      status={status}
      statusTitle={`${from(run.devID, run.sensor)}: ${run.value}`}
      unknown="Unknown"
      mode={
        <span data-state={mode ?? ""} data-auto={csu.auto.value ?? ""} data-manual={csu.manual.value ?? ""} title={`${from(csu.devID, csu.auto.sensor)} auto, ${from(csu.devID, csu.manual.sensor)} manual`} className={mode === "INVALID" ? "text-[#B42318]" : undefined}>
          {mode ? CSU_MODE_TEXT[mode] : UNKNOWN}
        </span>
      }
      time={csu.btu.time ?? run.time}
      controls={controls}
    />
  );
}

/** The parts of the picture, by their place across it (0 to 1000). */
const PART = { inlet: 55, meter: 250, coil: 560, fan: 720, outlet: 945 };

/** The chilled water line through the BTU meter and the CSU. While the CSU runs, its fan turns and the flow arrows move. */
function FlowPicture({ running }: { running: boolean }) {
  return (
    <svg viewBox="0 0 1000 150" role="img" aria-label={running ? "CSU, running" : "CSU, stopped"} data-testid="csu-diagram" data-running={running} className="block h-auto w-full">
      {/* The line */}
      <rect x="0" y="60" width="1000" height="30" fill="#CBD5E1" />
      {/* BTU meter */}
      <rect x={PART.meter - 44} y="32" width="88" height="86" rx="8" fill="#E2E8F0" />
      <circle cx={PART.meter} cy="75" r="29" fill="#FFFFFF" stroke="#64748B" strokeWidth="3" />
      <path d={`M${PART.meter} 75l13-15`} stroke="#334155" strokeWidth="3" strokeLinecap="round" />
      <circle cx={PART.meter} cy="75" r="4" fill="#334155" />
      {/* The CSU */}
      <rect x="480" y="5" width="360" height="140" rx="4" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="2" />
      <rect x={PART.coil - 18} y="12" width="36" height="126" fill="#E2E8F0" />
      <path d={`M${PART.coil} 20c11 6-9 11 0 17s-9 11 0 17-9 11 0 17-9 11 0 17-9 11 0 17-9 11 0 17`} fill="none" stroke="#2E90FA" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx={PART.fan} cy="75" r="60" fill="#CBD5E1" />
      <circle cx={PART.fan} cy="75" r="48" fill="#334155" />
      <g className={running ? "ahu-fan-run" : undefined} style={{ transformOrigin: `${PART.fan}px 75px` }}>
        {[0, 40, 80, 120, 160, 200, 240, 280, 320].map((a) => (
          <path key={a} transform={`rotate(${a} ${PART.fan} 75)`} d={`M${PART.fan} 75c6-12 6-26-2-40-9 2-16 8-19 16 4 11 11 19 21 24z`} fill="#94A3B8" />
        ))}
      </g>
      <circle cx={PART.fan} cy="75" r="15" fill="#CBD5E1" />
      {running ? (
        <g data-testid="csu-flow-arrows" fill="none" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ "--ahu-air-from": "20px", "--ahu-air-to": "975px" } as CSSProperties}>
          {[0, 1, 2].map((n) => (
            <path key={n} d="M-14 75h18m-7-6 7 6-7 6" className="ahu-air" style={{ animationDelay: `${n * 0.8}s` }} />
          ))}
        </g>
      ) : null}
    </svg>
  );
}

const text = (live: boolean, reading: CsuReading, digits: (value: number) => string) =>
  live && usable(reading.value) ? `${digits(reading.value)}${reading.unit ? ` ${reading.unit}` : ""}` : NO_READING;

function TripMark({ trip }: { trip: "TRIP" | "NORMAL" | null }) {
  return trip === "TRIP" ? <StateBadge text="TRIP" color="#D92D20" /> : trip === "NORMAL" ? <StateBadge text="No Trip" color="#0A8A26" /> : UNKNOWN;
}

/**
 * The side column of the CSU's pop-up, in the layout of the AHUs: the BTU
 * meter's numbers (flow rate, the two temperatures, their difference) and the
 * equipment status (the read-only ON / OFF switch, trip indication, control
 * mode). Every value is a live reading of its own sensor; one that is missing
 * or not valid shows "Unknown" or "--". The card only reads: it has no
 * control that starts, stops or writes anything.
 */
export function CsuSidePanel({ run, live, status }: { run: CsuRun; live: boolean; status: "on" | "off" | null }) {
  const { csu } = run;
  const { btu } = csu;
  const trip = live ? csu.trip.state : null;
  const mode = live ? csu.mode : null;
  const measured = (testId: string, name: ReactNode, reading: CsuReading, digits: (value: number) => string) => (
    <Fact name={name} testId={testId}>
      <span data-value={reading.value ?? ""} data-unit={reading.unit} title={from(btu.devID, reading.sensor)}>{text(live, reading, digits)}</span>
    </Fact>
  );
  return (
    <>
      <Panel title="BTU meter" testId="csu-btu" device={btu.devID}>
        {measured("csu-flow", "Flow Rate", btu.flow, upToTwo)}
        {measured("csu-temp1", "BTU Temperature 1", btu.temp1, two)}
        {measured("csu-temp2", "BTU Temperature 2", btu.temp2, two)}
        <Fact name="ΔT (Temp 2 − Temp 1)" testId="csu-delta">
          <span data-value={btu.deltaT ?? ""} title={`${from(btu.devID, btu.temp2.sensor)} minus ${from(btu.devID, btu.temp1.sensor)}`}>
            {live && usable(btu.deltaT) ? `${two(btu.deltaT)}${btu.temp1.unit ? ` ${btu.temp1.unit}` : ""}` : NO_READING}
          </span>
        </Fact>
      </Panel>

      <Panel title="Equipment status" testId="csu-unit">
        <Fact name="Run Status">
          <FeedbackSwitch status={status} title={`${from(run.devID, run.sensor)}: ${run.value}`} />
        </Fact>
        <Fact name="Trip Indication" testId="csu-trip">
          <span data-value={csu.trip.value ?? ""} data-state={trip ?? ""} title={from(csu.devID, csu.trip.sensor)}>
            <TripMark trip={trip} />
          </span>
        </Fact>
        <Fact name="Control Mode">
          <span className={mode === "INVALID" ? "text-[#B42318]" : undefined}>{mode ? CSU_MODE_TEXT[mode] : UNKNOWN}</span>
        </Fact>
      </Panel>
    </>
  );
}

/**
 * The process view of the CSU: the chilled water line through the BTU meter
 * and the unit, with a value tag joined to each part.
 */
export function CsuProcessView({ run, live, status }: { run: CsuRun; live: boolean; status: "on" | "off" | null }) {
  const { btu } = run.csu;
  const trip = live ? run.csu.trip.state : null;
  return (
    <Panel title="Process view" testId="csu-process" className="overflow-x-auto" device={btu.devID}>
      <div className="min-w-[760px] px-[70px] pb-[14px]">
        <div className="relative pb-[20px] pt-[76px]">
          <ValueTag x={PART.inlet} label="BTU temp 1">{text(live, btu.temp1, two)}</ValueTag>
          <ValueTag x={PART.meter} label="Flow rate">{text(live, btu.flow, upToTwo)}</ValueTag>
          <ValueTag x={PART.coil} label="Trip">
            <TripMark trip={trip} />
          </ValueTag>
          <ValueTag x={PART.fan} label="CSU">
            <RunBadge status={status} live={live} unknown="Unknown" />
          </ValueTag>
          <ValueTag x={PART.outlet} label="BTU temp 2">{text(live, btu.temp2, two)}</ValueTag>
          <FlowPicture running={status === "on"} />
          <PartName x={PART.meter}>BTU Meter</PartName>
          <PartName x={(PART.coil + PART.fan) / 2}>CSU</PartName>
        </div>
      </div>
    </Panel>
  );
}
