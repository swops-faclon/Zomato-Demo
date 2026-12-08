"use client";

import { TimePicker } from "@/components/dashboard/TimePicker";
import { useFloorSelection } from "@/components/dashboard/useFloorSelection";
import { DEFAULT_PRESET } from "@/services/dashboard/period";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { EnergyCard } from "@/components/dashboard/EnergyCard";
import { FloorPlan } from "@/components/dashboard/FloorPlan";
import { HvacCard } from "@/components/dashboard/HvacCard";
import { KpiCards } from "@/components/dashboard/KpiCards";
import { FLOOR4_NOTE } from "@/services/dashboard/floor4";
import type { DashboardData } from "@/services/dashboard/types";
import { Floor4AhuCard, Floor4VrvCard, Floor4YogaCard } from "./Floor4Cards";
import { FLOOR4_PLAN } from "./plan";

/**
 * The 4th-floor page of the main dashboard: the layout of its drawing, with no values.
 * Nothing on it is mapped to IOsense yet, so it reads nothing and opens no pop-up.
 */
export function Floor4Dashboard({ data }: { data: DashboardData }) {
  // The 4th floor's own range: apart from every other floor's page. Nothing is read for it yet.
  const [selection, setSelection] = useFloorSelection(4, { preset: DEFAULT_PRESET, period: data.period });
  return (
    <div data-testid="dashboard-floor4" data-floor="4" data-mapped="false" data-preset={selection.preset} data-period={`${selection.period.startTime}/${selection.period.endTime}`} className="flex min-h-dvh flex-col gap-3 lg:h-dvh lg:overflow-hidden">
      <DashboardHeader floor={4}>
        <TimePicker selection={selection} loading={false} onChange={setSelection} />
        <p role="status" data-testid="floor4-note" className="min-w-0 truncate rounded border border-[#F2D58A] bg-[#FFF8E1] px-3 py-1.5 text-[13px] text-[#7A5600]">
          {FLOOR4_NOTE}
        </p>
      </DashboardHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-3 lg:grid lg:grid-cols-[1247fr_521fr]">
        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          <KpiCards comparison={data.comparison} period={selection.period} state="signedOut" />
          <FloorPlan callouts={data.callouts} plan={FLOOR4_PLAN} />
        </div>
        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          <EnergyCard energy={data.energy} />
          <HvacCard hvac={data.hvac} />
          <Floor4AhuCard />
          <Floor4VrvCard />
          <Floor4YogaCard />
        </div>
      </div>
    </div>
  );
}
