import { RunStatusBadge } from "@/components/dashboard/AhuCsuCard";
import { formatNumber, formatWithUnit } from "@/components/dashboard/format";
import { Panel } from "@/components/dashboard/Panel";
import { pressable } from "@/components/dashboard/pressable";
import { vrvWidget, yogaWidget, type Floor4Layout, type Floor4Values } from "@/services/dashboard/floor4";

/**
 * AHU / CSU Status of the 4th floor: each unit of the layout. A mapped unit shows the ON or OFF
 * image of its sensor's latest reading (1 ON, 0 OFF, anything else N/A); an unmapped one, its name only.
 */
export function Floor4AhuCard({ layout, values, onOpen }: { layout: Floor4Layout; values: Floor4Values; /** A press on a unit opens its trend pop-up. */ onOpen: (id: string) => void }) {
  return (
    <Panel title="AHU / CSU Status" testId="f4-ahu-card" className="lg:flex-[144]">
      <div className={layout.ahuCsu.length > 4 ? "grid min-h-0 flex-1 grid-cols-2 gap-3 lg:grid-cols-4" : "flex min-h-0 flex-1 flex-wrap items-stretch gap-3 lg:flex-nowrap"}>
        {layout.ahuCsu.map((unit) => {
          const reading = values[unit.id];
          return (
            <div key={unit.id} data-testid={`f4-${unit.id}`} data-value={reading?.value ?? ""} {...pressable(() => onOpen(unit.id), `${unit.label}: view trend`)} className="flex min-h-[2.1875rem] min-w-0 flex-1 items-center justify-center gap-2 rounded bg-[#F3F4F5] px-2 py-1 text-[14px] leading-tight max-lg:basis-[calc(50%-0.375rem)]">
              {reading ? <RunStatusBadge status={reading.value === 1 ? "on" : reading.value === 0 ? "off" : null} /> : null}
              <span className="truncate text-[#646465]">{unit.label}</span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

/** VRV System Status of the 4th floor: each unit's name with its room temperature and its error reading. */
export function Floor4VrvCard({ layout, values, onOpen }: { layout: Floor4Layout; values: Floor4Values; /** A press on a unit opens its trend pop-up. */ onOpen: (id: string) => void }) {
  return (
    <Panel title="VRV System Status" testId="f4-vrv-card" className="lg:flex-[434]">
      <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-2 gap-3">
        {layout.vrv.map((unit) => {
          const temperature = values[vrvWidget(unit.id, "temperature")];
          const error = values[vrvWidget(unit.id, "error")];
          return (
            <div key={unit.id} data-testid={`f4-${unit.id}`} {...pressable(() => onOpen(unit.id), `${unit.label}: view trend`)} className="flex min-h-[4.25rem] min-w-0 flex-col rounded bg-[#F3F4F5] p-2">
              <div className="flex flex-1 items-center justify-between gap-1 px-0.5 text-[14px] leading-none">
                <span className="truncate text-[#646465]" title={unit.label}>{unit.label}</span>
                <span className="shrink-0 font-semibold text-[#2B2B2B]">{temperature ? formatWithUnit(temperature.value, temperature.unit || "°C") : ""}</span>
              </div>
              <div className="flex flex-1 items-center justify-between gap-2 rounded bg-white px-2 text-[14px] leading-none">
                <span className="text-[#646465]">Error</span>
                <span className="shrink-0 font-semibold text-[#2B2B2B]">{error ? formatNumber(error.value, 0) : ""}</span>
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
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
                  <span className="font-semibold text-[#2B2B2B]">{total ? formatNumber(total.value, 0) : ""}</span>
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
