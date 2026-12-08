import { Panel } from "@/components/dashboard/Panel";
import { FLOOR4 } from "@/services/dashboard/floor4";

/** AHU / CSU Status of the 4th floor: the names only, until their run-status sensors are mapped. */
export function Floor4AhuCard() {
  return (
    <Panel title="AHU / CSU Status" testId="f4-ahu-card" className="lg:flex-[144]">
      <div className="flex min-h-0 flex-1 flex-wrap items-stretch gap-3 lg:flex-nowrap">
        {FLOOR4.ahuCsu.map((label) => (
          <div key={label} className="flex min-h-[2.1875rem] min-w-0 flex-1 items-center justify-center rounded bg-[#F3F4F5] px-2 py-1 text-[14px] leading-tight max-lg:basis-[calc(50%-0.375rem)]">
            <span className="truncate text-[#646465]">{label}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

/** VRV System Status of the 4th floor: each unit's name with its empty room temperature and error boxes. */
export function Floor4VrvCard() {
  return (
    <Panel title="VRV System Status" testId="f4-vrv-card" className="lg:flex-[434]">
      <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-2 gap-3">
        {FLOOR4.vrv.map((label) => (
          <div key={label} className="flex min-h-[4.25rem] min-w-0 flex-col rounded bg-[#F3F4F5] p-2">
            <div className="flex flex-1 items-center px-0.5 text-[14px] leading-none text-[#646465]">
              <span className="truncate" title={label}>{label}</span>
            </div>
            <div className="flex flex-1 items-center rounded bg-white px-2 text-[14px] leading-none text-[#646465]">Error</div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

/** YOGA (Air Purifier) Devices of the 4th floor: the two locations with empty rows. */
export function Floor4YogaCard() {
  return (
    <Panel title="YOGA (Air Purifier) Devices" testId="f4-yoga-card" className="lg:flex-[248]">
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
        {FLOOR4.yoga.map((label) => (
          <div key={label} className="flex min-h-0 min-w-0 flex-col">
            <p className="mb-2 shrink-0 text-[12px] leading-none text-[#2B2B2B]">{label}</p>
            <div className="flex min-h-[4.5rem] flex-1 flex-col overflow-hidden rounded border border-[#E5E5E5] text-[12px] text-[#646465]">
              <div className="flex flex-1 items-center border-b border-[#E5E5E5] px-2">Total</div>
              <div className="flex-1 border-b border-[#E5E5E5]" />
              <div className="flex-1" />
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}
