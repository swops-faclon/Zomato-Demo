import type { ReactNode } from "react";
import type { StatusItem } from "@/services/dashboard/types";
import { Panel, Pill } from "./Panel";

/** A titled row of status pills (AHU / CSU status, UPS status). */
export function StatusCard({ title, items, testId, aside }: { title: string; items: StatusItem[]; testId: string; aside?: ReactNode }) {
  return (
    <Panel title={title} testId={testId} aside={aside} className="lg:flex-1">
      <div className="flex min-h-0 flex-1 flex-wrap items-stretch gap-3 lg:flex-nowrap">
        {items.map((item) => (
          <Pill key={item.label} label={item.label} value={item.state} tone={item.tone} />
        ))}
      </div>
    </Panel>
  );
}
