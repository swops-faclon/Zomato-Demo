import type { CSSProperties, ReactNode } from "react";
import { CSU_MODE_TEXT, type CsuReading } from "@/services/dashboard/csu";
import type { RunStatusItem } from "@/services/dashboard/types";
import { NO_READING, StateBadge, usable } from "./AhuParts";
import { At, Tile, UnitHeader } from "./AhuUnitView";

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
const PART = { meter: 250, unit: 660 };

/** The chilled water line through the BTU meter and the CSU. While the CSU runs, its fan turns and the flow arrows move. */
function FlowPicture({ running }: { running: boolean }) {
  return (
    <svg viewBox="0 0 1000 170" role="img" aria-label={running ? "CSU, running" : "CSU, stopped"} data-testid="csu-diagram" data-running={running} className="block h-auto w-full">
      {/* The line */}
      <rect x="0" y="68" width="1000" height="34" fill="#A3BCD8" />
      {/* BTU meter */}
      <rect x={PART.meter - 46} y="40" width="92" height="90" rx="8" fill="#D5E0EE" />
      <circle cx={PART.meter} cy="85" r="30" fill="#FFFFFF" stroke="#6B7F9C" strokeWidth="3" />
      <path d={`M${PART.meter} 85l14-16`} stroke="#3B4658" strokeWidth="3" strokeLinecap="round" />
      <circle cx={PART.meter} cy="85" r="4" fill="#3B4658" />
      {/* The CSU */}
      <rect x={PART.unit - 170} y="10" width="340" height="150" fill="#EAF3FE" />
      <rect x={PART.unit - 170} y="10" width="5" height="150" fill="#D5E0EE" />
      <rect x={PART.unit + 165} y="10" width="5" height="150" fill="#D5E0EE" />
      <rect x={PART.unit - 130} y="14" width="40" height="142" fill="#D5E0EE" />
      <path d={`M${PART.unit - 110} 22c12 7-10 12 0 19s-10 12 0 19-10 12 0 19-10 12 0 19-10 12 0 19-10 12 0 19`} fill="none" stroke="#4F9BF5" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx={PART.unit + 40} cy="85" r="68" fill="#C6D5EA" />
      <circle cx={PART.unit + 40} cy="85" r="55" fill="#3B4658" />
      <g className={running ? "ahu-fan-run" : undefined} style={{ transformOrigin: `${PART.unit + 40}px 85px` }}>
        {[0, 40, 80, 120, 160, 200, 240, 280, 320].map((a) => (
          <path key={a} transform={`rotate(${a} ${PART.unit + 40} 85)`} d={`M${PART.unit + 40} 85c7-14 7-30-2-46-11 2-19 9-22 19 5 12 13 21 24 27z`} fill="#8FA4C4" />
        ))}
      </g>
      <circle cx={PART.unit + 40} cy="85" r="18" fill="#C6D5EA" />
      {running ? (
        <g data-testid="csu-flow-arrows" fill="none" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ "--ahu-air-from": "20px", "--ahu-air-to": "975px" } as CSSProperties}>
          {[0, 1, 2].map((n) => (
            <path key={n} d="M-14 85h18m-7-6 7 6-7 6" className="ahu-air" style={{ animationDelay: `${n * 0.8}s` }} />
          ))}
        </g>
      ) : null}
    </svg>
  );
}

/**
 * The body of the CSU's pop-up, in the layout of the AHUs: four key numbers
 * from the BTU meter (flow rate, the two temperatures, their difference), then
 * the unit's picture with the read-only ON / OFF switch and the trip
 * indication. Every value is a live reading of its own sensor; one that is
 * missing or not valid shows "Unknown" or "--". The card only reads: it has
 * no control that starts, stops or writes anything.
 */
export function CsuUnitView({ run, live, status }: { run: CsuRun; live: boolean; status: "on" | "off" | null }) {
  const { csu } = run;
  const { btu } = csu;
  const running = status === "on";
  const trip = live ? csu.trip.state : null;
  const big = "block text-[28px] font-bold leading-tight";
  const end = "flex w-[150px] shrink-0 flex-col justify-center";
  const text = (reading: CsuReading, digits: (value: number) => string) =>
    live && usable(reading.value) ? `${digits(reading.value)}${reading.unit ? ` ${reading.unit}` : ""}` : NO_READING;
  const delta = live && usable(btu.deltaT) ? `${two(btu.deltaT)}${btu.temp1.unit ? ` ${btu.temp1.unit}` : ""}` : NO_READING;

  /** A key number: a measured value with the unit configured for its sensor. */
  const tile = (testId: string, name: ReactNode, reading: CsuReading, digits: (value: number) => string) => (
    <Tile name={name}>
      <p data-testid={testId}>
        <span data-value={reading.value ?? ""} data-unit={reading.unit} title={from(btu.devID, reading.sensor)} className={big}>{text(reading, digits)}</span>
      </p>
    </Tile>
  );

  return (
    <>
      <div data-testid="csu-btu" data-device={btu.devID} className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
        {tile("csu-flow", "Flow Rate", btu.flow, upToTwo)}
        {tile("csu-temp1", "BTU Temperature 1", btu.temp1, two)}
        {tile("csu-temp2", "BTU Temperature 2", btu.temp2, two)}
        <Tile name="ΔT (Temperature 2 − Temperature 1)">
          <p data-testid="csu-delta">
            <span data-value={btu.deltaT ?? ""} title={`${from(btu.devID, btu.temp2.sensor)} minus ${from(btu.devID, btu.temp1.sensor)}`} className={big}>{delta}</span>
          </p>
        </Tile>
      </div>

      <section data-testid="csu-unit" className="shrink-0 overflow-x-auto rounded bg-white px-4 py-3">
        <h3 className="mb-1 text-[16px] font-semibold">Unit</h3>
        <div className="flex min-w-[860px] items-stretch gap-3">
          <div className={end}>
            <span className="text-[12px] uppercase tracking-[0.04em] text-[#5B6370]">BTU Temperature 1</span>
            <span className="text-[20px] font-bold">{text(btu.temp1, two)}</span>
          </div>
          <div className="relative min-w-0 flex-1 pb-[62px] pt-[26px] text-[13px]">
            <At x={PART.meter} className="top-0 text-[#5B6370]">BTU Meter</At>
            <At x={PART.unit} className="top-0 text-[#5B6370]">CSU</At>
            <FlowPicture running={running} />
            <At x={PART.meter} className="bottom-0 h-[54px]">
              <span className="text-[#5B6370]">
                Flow <span className="font-semibold text-[#2B2B2B]">{text(btu.flow, upToTwo)}</span>
              </span>
            </At>
            <At x={PART.unit} className="bottom-0 h-[54px]">
              <span className="flex items-center gap-[20px]">
                <FeedbackSwitch status={status} title={`${from(run.devID, run.sensor)}: ${run.value}`} />
                <span data-testid="csu-trip" className="flex items-center gap-[8px] text-[#5B6370]">
                  Trip Indication
                  <span data-value={csu.trip.value ?? ""} data-state={trip ?? ""} title={from(csu.devID, csu.trip.sensor)} className="font-semibold text-[#2B2B2B]">
                    {trip === "TRIP" ? <StateBadge text="TRIP" color="#D92D20" /> : trip === "NORMAL" ? <StateBadge text="No Trip" color="#0A8A26" /> : UNKNOWN}
                  </span>
                </span>
              </span>
            </At>
          </div>
          <div className={end}>
            <span className="text-[12px] uppercase tracking-[0.04em] text-[#5B6370]">BTU Temperature 2</span>
            <span className="text-[20px] font-bold">{text(btu.temp2, two)}</span>
          </div>
        </div>
      </section>
    </>
  );
}
