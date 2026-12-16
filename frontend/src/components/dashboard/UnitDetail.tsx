"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { VrvUnit } from "@/services/dashboard/types";
import { faultStatus, powerStatus, unitSlug, type FaultStatus, type PowerStatus } from "@/services/dashboard/vrv";
import { AutomationWidget } from "./AutomationWidget";

interface Badge {
  label: string;
  image: string;
  width: number;
  height: number;
}

/** The shared on/off images. The ON one is made to match the supplied OFF one. */
const POWER_BADGE: Record<Exclude<PowerStatus, "unknown">, Badge> = {
  on: { label: "ON", image: "/dashboard/unit-on.svg", width: 27, height: 16 },
  off: { label: "OFF", image: "/dashboard/unit-off.svg", width: 32, height: 16 },
};
/** The shared Normal and Malfunction images, as supplied. */
const FAULT_BADGE: Record<Exclude<FaultStatus, "unknown">, Badge> = {
  normal: { label: "Normal", image: "/dashboard/unit-normal.svg", width: 71, height: 16 },
  malfunction: { label: "Malfunction", image: "/dashboard/unit-malfunction.svg", width: 71, height: 16 },
};
/** The supplied badges are 16 px high; the pop-up shows them larger, in proportion. */
const BADGE_SCALE = 1.5;

function StatusBadge({ testId, status, badge }: { testId: string; status: string | null; badge: Badge | null }) {
  // Signed out: nothing has been read, so nothing is claimed.
  if (status === null) return <span data-testid={testId} data-status="" />;
  return (
    <span data-testid={testId} data-status={status} className="flex shrink-0 items-center">
      {badge ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small local SVG, as supplied
        <img src={badge.image} alt={badge.label} width={badge.width * BADGE_SCALE} height={badge.height * BADGE_SCALE} />
      ) : (
        <span className="rounded bg-[#F3F4F5] px-2 py-1 text-[14px] font-semibold leading-none text-[#646465]">Unknown</span>
      )}
    </span>
  );
}

function Card({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <div
      data-testid={testId}
      className="flex h-[58px] min-w-0 flex-1 basis-[200px] items-center justify-between gap-3 rounded-md border border-[#E0E0E0] bg-white px-4"
    >
      <span className="truncate text-[16px] text-[#646465]">{title}</span>
      {children}
    </div>
  );
}

/**
 * Pop-up of one VRV indoor unit: on/off at the top, its room temperature and
 * its Normal / Malfunction state, and a demonstration Automation widget. The
 * readings are the dashboard's own latest values, so they follow its refresh.
 */
export function UnitDetail({
  unit,
  live,
  onClose,
  setPoint,
  readOnly = false,
}: {
  unit: VrvUnit;
  live: boolean;
  onClose: () => void;
  /** The unit's set point as edited on the page's VRV card (on screen only); the Automation widget shows it. */
  setPoint?: number;
  /** The person may only look: the Automation widget has no switch. */
  readOnly?: boolean;
}) {
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Keyboard focus moves into the pop-up once, when it opens.
  useEffect(() => dialog.current?.focus(), []);

  const power = live ? powerStatus(unit.power) : null;
  const fault = live ? faultStatus(unit.errorCode, unit.faultRule) : null;
  const temperature = unit.roomTemperature;

  return (
    <div
      data-testid="unit-overlay"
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
        aria-label={unit.title}
        tabIndex={-1}
        data-testid="unit-dialog"
        data-unit={unitSlug(unit.label)}
        data-device={unit.devID}
        className="flex max-h-full w-full max-w-[760px] flex-col overflow-y-auto rounded-lg bg-white p-5 text-[#2B2B2B] shadow-[0_12px_40px_rgba(0,0,0,0.3)] outline-none"
      >
        <div className="mb-4 flex shrink-0 items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <h2 data-testid="unit-title" className="truncate text-[18px] font-semibold leading-none">{unit.title}</h2>
            <StatusBadge testId="unit-power" status={power} badge={power && power !== "unknown" ? POWER_BADGE[power] : null} />
          </div>
          <button
            type="button"
            aria-label="Close"
            data-testid="unit-close"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[#2B2B2B] outline-none hover:bg-[#F3F4F6] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true">
              <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className={`flex shrink-0 flex-wrap gap-3${unit.automation ? " mb-4" : ""}`}>
          <Card title={unit.temperatureLabel} testId="unit-temperature">
            <span data-value={temperature ?? ""} className="shrink-0 text-[18px] font-semibold text-[#2B2B2B]">
              {temperature === null ? "" : `${temperature.toFixed(2)} °C`}
            </span>
          </Card>
          <Card title="Status" testId="unit-fault-card">
            <StatusBadge testId="unit-fault" status={fault} badge={fault && fault !== "unknown" ? FAULT_BADGE[fault] : null} />
          </Card>
        </div>

        {unit.automation ? <AutomationWidget setPoint={setPoint} readOnly={readOnly} /> : null}
      </div>
    </div>
  );
}
