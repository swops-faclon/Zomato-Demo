import { runSlug } from "@/services/dashboard/runStatus";
import type { RunStatusItem } from "@/services/dashboard/types";
import { RunStatusBadge } from "./AhuCsuCard";
import { Panel } from "./Panel";

/**
 * The UPS Status card: each UPS with the ON or OFF image of its own Network
 * Strength reading in front of its name. Read only.
 */
export function UpsCard({ units, live }: { units: RunStatusItem[]; live: boolean }) {
  return (
    <Panel title="UPS Status" testId="ups-card" className="lg:flex-1">
      <div className="flex min-h-0 flex-1 flex-wrap items-stretch gap-3 lg:flex-nowrap">
        {units.map((unit) => (
          <div
            key={unit.label}
            data-testid={`ups-status-${runSlug(unit.label)}`}
            data-device={unit.devID}
            data-sensor={unit.sensor}
            data-value={unit.value ?? ""}
            data-status={unit.status ?? "unavailable"}
            className="flex min-h-[2.1875rem] min-w-0 flex-1 items-center gap-2 rounded bg-[#F3F4F5] px-2 py-1 text-[14px] leading-tight max-lg:basis-[calc(50%-0.375rem)]"
          >
            {live && unit.status ? <RunStatusBadge status={unit.status} /> : null}
            <span className="truncate text-[#646465]">{unit.label}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}
