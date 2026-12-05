"use client";

import { useEffect } from "react";
import { UpsMonitoring } from "@/components/ups/UpsMonitoring";
import { UPS_UNITS } from "@/services/dashboard/config";
import type { UpsDetail } from "@/services/dashboard/ups";

/**
 * The UPS dashboards inside the 3D page, in its colours: the same component as the UPS pages
 * (gauges, alarms, line charts with their own time pickers), one tab for each UPS.
 */
export function UpsOverlay({ open, details, live, onOpen, onClose }: { open: string; details: Record<string, UpsDetail>; live: boolean; onOpen: (id: string) => void; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const detail = details[open];
  const tabs = (
    <div className="t3-ups-tabs" role="tablist" aria-label="UPS dashboards" data-testid="t3-ups-tabs">
      {UPS_UNITS.map((u) => (
        <button key={u.id} type="button" role="tab" aria-selected={u.id === open} data-testid={`t3-ups-tab-${u.id}`} className="t3-ups-tab" onClick={() => onOpen(u.id)}>
          {u.label}
        </button>
      ))}
      <button type="button" className="t3-btn" style={{ marginLeft: "auto" }} onClick={onClose} data-testid="t3-ups-close">
        ✕ Close
      </button>
    </div>
  );
  return (
    <div className="t3-ups t3-dark" role="dialog" aria-modal="true" aria-label="UPS dashboard" data-testid="t3-ups">
      {detail ? (
        <UpsMonitoring key={open} initialData={detail} live={live} top={tabs} />
      ) : (
        <div style={{ padding: 12 }}>
          {tabs}
          <p style={{ padding: 24, color: "#9dbbc0" }}>Reading the UPS…</p>
        </div>
      )}
    </div>
  );
}
