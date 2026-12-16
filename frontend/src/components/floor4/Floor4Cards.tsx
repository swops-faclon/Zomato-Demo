import { RunStatusBadge } from "@/components/dashboard/AhuCsuCard";
import { ElementPicture } from "@/components/dashboard/ElementPicture";
import { formatNumber } from "@/components/dashboard/format";
import { Panel } from "@/components/dashboard/Panel";
import { pressable } from "@/components/dashboard/pressable";
import { StatusSummary, tileTone } from "@/components/dashboard/StatusSummary";
import { VrvCard } from "@/components/dashboard/VrvCard";
import { yogaWidget, type Floor4Layout, type Floor4Values } from "@/services/dashboard/floor4";
import { runState } from "@/services/dashboard/runStatus";
import type { VrvUnit } from "@/services/dashboard/types";

/**
 * AHU / CSU Status of the 4th floor: each unit of the layout. A mapped unit shows the ON or OFF
 * image of its sensor's latest reading (1 ON, 0 OFF, anything else N/A); an unmapped one, its name only.
 * As on the 5th floor, a unit that is OFF is lit amber and the header counts the mapped units that are ON.
 */
export function Floor4AhuCard({ layout, values, live, onOpen }: { layout: Floor4Layout; values: Floor4Values; /** Signed in and reading: the count and the OFF colour are shown. */ live: boolean; /** A press on a unit opens its trend pop-up. */ onOpen: (id: string) => void }) {
  // Only the units mapped to a run status are counted; one not mapped has no state to count.
  // (An image has no state either.)
  const mapped = (id: string) => (values[id]?.image === undefined ? values[id] : undefined);
  const states = layout.ahuCsu.flatMap((unit) => {
    const reading = mapped(unit.id);
    return reading ? [runState(reading.value)] : [];
  });
  return (
    <Panel title="AHU / CSU Status" testId="f4-ahu-card" className="lg:flex-[144]" aside={live ? <StatusSummary testId="f4-ahu-summary" states={states} /> : undefined}>
      <div className={layout.ahuCsu.length > 4 ? "grid min-h-0 flex-1 grid-cols-2 gap-3 lg:grid-cols-4" : "flex min-h-0 flex-1 flex-wrap items-stretch gap-3 lg:flex-nowrap"}>
        {layout.ahuCsu.map((unit) => {
          const reading = mapped(unit.id);
          const status = reading ? runState(reading.value) : null;
          return (
            <div key={unit.id} data-testid={`f4-${unit.id}`} data-value={reading?.value ?? ""} data-status={reading ? (status ?? "unavailable") : ""} {...pressable(() => onOpen(unit.id), `${unit.label}: view trend`)} className={`flex min-h-[2.1875rem] min-w-0 flex-1 items-center justify-center gap-2 rounded px-2 py-1 text-[14px] leading-tight max-lg:basis-[calc(50%-0.375rem)] ${tileTone(status, live)}`}>
              <ElementPicture image={values[unit.id]?.image} label={unit.label} className="h-[1.5rem] max-w-[50%]">{reading ? <RunStatusBadge status={status} /> : null}</ElementPicture>
              <span className="truncate text-[#646465]">{unit.label}</span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

/**
 * VRV System Status of the 4th floor: the 5th floor's own card (room temperature, the set point that is edited
 * on screen, and the pop-up of each unit), with the units of this floor's layout.
 */
export function Floor4VrvCard({
  layout,
  units,
  onOpen,
  setPoints,
  onSetPoint,
  readOnly = false,
}: {
  layout: Floor4Layout;
  /** The units in the 5th floor's shape, in the layout's order. */
  units: VrvUnit[];
  onOpen: (id: string) => void;
  /** The set points edited on screen, by the tile's test id, kept by the page for the unit's pop-up. */
  setPoints: Record<string, number>;
  onSetPoint: (key: string, value: number) => void;
  /** The person may not edit this floor: the set points are shown only. */
  readOnly?: boolean;
}) {
  return (
    <VrvCard
      units={units}
      testId="f4-vrv-card"
      className="lg:flex-[434]"
      tileTestId={(index) => `f4-${layout.vrv[index]?.id ?? index}`}
      setPoints={setPoints}
      onSetPoint={onSetPoint}
      readOnly={readOnly}
      onUnitClick={(_, index) => {
        const unit = layout.vrv[index];
        if (unit) onOpen(unit.id);
      }}
    />
  );
}

/** YOGA (Air Purifier) Devices of the 4th floor: the locations of the layout, each with its Total. */
export function Floor4YogaCard({ layout, values, onOpen }: { layout: Floor4Layout; values: Floor4Values; /** A press on a unit opens its trend pop-up. */ onOpen: (id: string) => void }) {
  return (
    <Panel title="YOGA (Air Purifier) Devices" testId="f4-yoga-card" className="lg:flex-[248]">
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
        {layout.yoga.map((location) => {
          const total = values[yogaWidget(location.id)];
          return (
            <div key={location.id} data-testid={`f4-${location.id}`} {...pressable(() => onOpen(location.id), `${location.label}: view trend`)} className="flex min-h-0 min-w-0 flex-col">
              <p className="mb-2 shrink-0 text-[12px] leading-none text-[#2B2B2B]">{location.label}</p>
              <div className="flex min-h-[4.5rem] flex-1 flex-col overflow-hidden rounded border border-[#E5E5E5] text-[12px] text-[#646465]">
                <div className="flex flex-1 items-center justify-between gap-2 border-b border-[#E5E5E5] px-2">
                  <span>Total</span>
                  <ElementPicture image={total?.image} label={location.label} className="h-[1.1rem] max-w-[70%]"><span className="font-semibold text-[#2B2B2B]">{total ? formatNumber(total.value, 0) : ""}</span></ElementPicture>
                </div>
                <div className="flex-1 border-b border-[#E5E5E5]" />
                <div className="flex-1" />
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
