import type { ReactNode } from "react";
import { SITE_TIMEZONE } from "@/services/dashboard/config";
import { CSU_MODE_TEXT, type CsuReading } from "@/services/dashboard/csu";
import type { RunStatusItem } from "@/services/dashboard/types";
import { FanMark, NO_READING, Row, RunBadge, StateBadge, usable } from "./AhuParts";

type CsuRun = RunStatusItem & { csu: NonNullable<RunStatusItem["csu"]> };

/** True for the CSU: the unit that carries trip, mode, flow and BTU readings. */
export const isCsu = (run: RunStatusItem | undefined): run is CsuRun => !!run?.csu;

const UNKNOWN = <span className="font-normal text-[#9AA1AB]">Unknown</span>;
const two = (value: number) => value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const upToTwo = (value: number) => value.toLocaleString("en-IN", { maximumFractionDigits: 2 });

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

/** "14:21" at the site, from the ISO time of a reading. */
function clock(time: string | null): string | null {
  const at = time ? new Date(time) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  return at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: SITE_TIMEZONE });
}

/**
 * The CSU's pop-up: its status (read-only ON / OFF switch, trip, run status,
 * equipment feedback, control mode) and its BTU meter (flow rate, the two
 * temperatures and their difference). Every value is a live reading of its own
 * sensor; one that is missing or not valid shows "Unknown" or "--". The card
 * only reads: it has no control that starts, stops or writes anything.
 */
export function CsuUnitView({ title, place, run, live, status }: { title: string; place: string; run: CsuRun; live: boolean; status: "on" | "off" | null }) {
  const { csu } = run;
  const { btu } = csu;
  const running = status === "on";
  const from = (devID: string, sensor: string) => `${devID} / ${sensor}`;
  const feedback = `${from(run.devID, run.sensor)}: ${run.value}`;
  const trip = live ? csu.trip.state : null;
  const mode = live ? csu.mode : null;

  /** A measured value with the unit configured for its sensor. */
  const measured = (testId: string, name: ReactNode, reading: CsuReading, text: (value: number) => string) => (
    <Row name={name} testId={testId}>
      <span data-value={reading.value ?? ""} data-unit={reading.unit} title={from(btu.devID, reading.sensor)}>
        {live && usable(reading.value) ? `${text(reading.value)}${reading.unit ? ` ${reading.unit}` : ""}` : NO_READING}
      </span>
    </Row>
  );
  const updated = live ? clock(btu.time) : null;

  return (
    <div className="grid shrink-0 grid-cols-1 gap-3 lg:grid-cols-2">
      {/* Section A: equipment status. A running unit gets the red frame and pale red heading of the AHUs. */}
      <section data-testid="ahu-unit-card" data-running={running} className={`overflow-hidden rounded border-2 bg-white ${running ? "border-[#FF8080]" : "border-[#8C8C8C]"}`}>
        <div className={`flex items-center justify-between gap-3 px-3.5 py-4 ${running ? "bg-[#FFF1F1]" : "bg-[#F0F0F0]"}`}>
          <div className="min-w-0">
            <h2 data-testid="ahu-title" className="truncate text-[22px] leading-tight">{title}</h2>
            <p data-testid="ahu-place" className="mt-1.5 truncate text-[15px]">{place}</p>
          </div>
          <div className="flex items-center gap-[16px]">
            <FeedbackSwitch status={status} title={feedback} />
            <FanMark running={running} hub={running ? "#FFF1F1" : "#F0F0F0"} />
          </div>
        </div>
        <Row name="Trip Indication" testId="csu-trip">
          <span data-value={csu.trip.value ?? ""} data-state={trip ?? ""} title={from(csu.devID, csu.trip.sensor)}>
            {trip === "TRIP" ? <StateBadge text="TRIP" color="#D92D20" /> : trip === "NORMAL" ? <StateBadge text="No Trip" color="#0A8A26" /> : UNKNOWN}
          </span>
        </Row>
        <Row name="Run Status" testId="ahu-status">
          <RunBadge status={status} live={live} title={feedback} unknown="Unknown" />
        </Row>
        <Row name="Equipment Feedback" testId="csu-feedback">
          <RunBadge status={status} live={live} title={feedback} unknown="Unknown" />
        </Row>
        <Row name="Control Mode" testId="ahu-mode">
          <span data-state={mode ?? ""} data-auto={csu.auto.value ?? ""} data-manual={csu.manual.value ?? ""} title={`${from(csu.devID, csu.auto.sensor)} auto, ${from(csu.devID, csu.manual.sensor)} manual`} className={mode === "INVALID" ? "text-[#B42318]" : undefined}>
            {mode ? CSU_MODE_TEXT[mode] : UNKNOWN}
          </span>
        </Row>
      </section>

      {/* Section B: the BTU meter. */}
      <section data-testid="csu-btu" data-device={btu.devID} className="overflow-hidden rounded border-2 border-transparent bg-white">
        <div className="flex items-center justify-between gap-3 bg-[#F0F0F0] px-3.5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-[22px] leading-tight">BTU and Flow Monitoring</h2>
            <p className="mt-1.5 truncate text-[15px]">CSU BTU Meter</p>
          </div>
          {updated ? <span data-testid="csu-updated" className="shrink-0 text-[12px] text-[#7A828E]" title={btu.time ?? undefined}>Updated {updated}</span> : null}
        </div>
        {measured("csu-flow", "Flow Rate", btu.flow, upToTwo)}
        {measured("csu-temp1", "BTU Temperature 1", btu.temp1, two)}
        {measured("csu-temp2", "BTU Temperature 2", btu.temp2, two)}
        <Row name={<>ΔT <span className="text-[13px] text-[#5B6370]">(Temperature 2 − Temperature 1)</span></>} testId="csu-delta">
          <span data-value={btu.deltaT ?? ""} title={`${from(btu.devID, btu.temp2.sensor)} minus ${from(btu.devID, btu.temp1.sensor)}`}>
            {live && usable(btu.deltaT) ? `${two(btu.deltaT)}${btu.temp1.unit ? ` ${btu.temp1.unit}` : ""}` : NO_READING}
          </span>
        </Row>
      </section>
    </div>
  );
}
