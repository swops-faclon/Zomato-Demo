import type { DashboardData } from "@/services/dashboard/types";
import { formatWithUnit } from "./format";
import { Panel } from "./Panel";

/** Cooling energy from the floor's BTU meters today (00:00 to now), apart from the time picker. */
export function HvacCard({ hvac }: { hvac: DashboardData["hvac"] }) {
  return (
    <Panel title="Total HVAC Consumption" testId="hvac-card" className="lg:flex-[192]">
      <div className="mb-3 flex min-h-[2.25rem] flex-1 items-center justify-center gap-2 rounded border border-[#E5E5E5] px-2">
        <span className="text-[14px] text-[#646465]">Total</span>
        <span className="text-[14px] font-semibold text-[#2B2B2B]">
          {formatWithUnit(hvac.totalKwh, "kWh")}
        </span>
      </div>
      <div className="grid min-h-[3rem] flex-1 grid-cols-3 gap-3">
        {hvac.meters.map((meter) => (
          <div key={meter.label} data-testid={`hvac-${meter.label.toLowerCase().replace(/\s+/g, "-")}`} className="flex min-w-0 flex-col justify-center gap-1.5 rounded bg-[#F3F4F5] px-2">
            <span className="truncate text-[14px] leading-none text-[#646465]">{meter.label}</span>
            <span className="truncate text-[14px] font-semibold leading-none text-[#2B2B2B]">
              {formatWithUnit(meter.value, meter.unit)}
            </span>
          </div>
        ))}
      </div>
    </Panel>
  );
}
