import type { VrvUnit } from "@/services/dashboard/types";
import { formatWithUnit } from "./format";
import { unitSlug } from "@/services/dashboard/vrv";
import { ElementPicture } from "./ElementPicture";
import { Panel } from "./Panel";
import { SET_POINT_DEFAULT, SetPointEditor } from "./SetPointEditor";

/**
 * Room temperature of every VRV indoor unit, with a set point temperature
 * that can be edited on screen (demonstration, mapped to no device). Pressing a
 * unit opens its pop-up.
 */
export function VrvCard({
  units,
  onUnitClick,
  testId = "vrv-card",
  className = "lg:flex-[494]",
  tileTestId,
  setPoints,
  onSetPoint,
  readOnly = false,
}: {
  units: VrvUnit[];
  onUnitClick?: (label: string, index: number) => void;
  /** Another floor's card gives its own test id, share of the column and tile test ids; the 5th floor leaves them out. */
  testId?: string;
  className?: string;
  tileTestId?: (index: number) => string;
  /**
   * The set points edited on this screen, kept by the page so that a unit's pop-up shows the same value. The key
   * is the tile's test id when one is given, or else the unit's label.
   */
  setPoints?: Record<string, number>;
  onSetPoint?: (key: string, value: number) => void;
  /** The person may not edit this floor: the set points are shown without their edit button. */
  readOnly?: boolean;
}) {
  return (
    <Panel title="VRV System Status" testId={testId} className={className}>
      <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-2 gap-3">
        {units.map((unit, index) => {
          const open = onUnitClick ? () => onUnitClick(unit.label, index) : undefined;
          const key = tileTestId ? tileTestId(index) : unit.label;
          return (
            <div
              key={tileTestId ? tileTestId(index) : unit.label}
              data-testid={tileTestId ? tileTestId(index) : `vrv-unit-${unitSlug(unit.label)}`}
              {...(open
                ? {
                    role: "button",
                    tabIndex: 0,
                    "aria-haspopup": "dialog" as const,
                    onClick: open,
                    onKeyDown: (e: React.KeyboardEvent) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        open();
                      }
                    },
                  }
                : {})}
              className={`flex min-h-[4.25rem] min-w-0 flex-col rounded bg-[#F3F4F5] p-2${open ? " cursor-pointer outline-none hover:bg-[#ECEEF0] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40" : ""}`}
            >
              <div className="flex flex-1 items-center justify-between gap-1 px-0.5 text-[14px] leading-none">
                <span className="flex min-w-0 items-center gap-1 text-[#646465]">
                  <span className="truncate" title={unit.label}>{unit.label}</span>
                  {/* Tells the reader the tile can be pressed for the unit's details. */}
                  {open ? (
                    <svg
                      viewBox="0 0 16 16"
                      data-testid={`vrv-info-${unitSlug(unit.label)}`}
                      role="img"
                      aria-label="Click to view details"
                      className="h-[0.9em] w-[0.9em] shrink-0 text-[#2E3B4B]"
                      fill="none"
                    >
                      <title>Click to view details</title>
                      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.3" />
                      <circle cx="8" cy="5" r="0.95" fill="currentColor" />
                      <path d="M8 7.4v4.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  ) : null}
                </span>
                <span className="shrink-0 font-semibold text-[#2B2B2B]">
                  <ElementPicture image={unit.image} label={unit.label} className="h-[1.25rem] max-w-[6rem]">{formatWithUnit(unit.roomTemperature, "°C")}</ElementPicture>
                </span>
              </div>
              <div className="flex flex-1 items-center justify-between gap-2 rounded bg-white px-2 text-[14px] leading-none">
                <span className="min-w-0 truncate text-[#646465]" title="Set Point Temperature">Set Point Temperature</span>
                <SetPointEditor
                  testId={`vrv-setpoint-${unitSlug(unit.label)}`}
                  label={unit.label}
                  value={setPoints ? (setPoints[key] ?? SET_POINT_DEFAULT) : undefined}
                  onChange={onSetPoint ? (value) => onSetPoint(key, value) : undefined}
                  readOnly={readOnly}
                />
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
