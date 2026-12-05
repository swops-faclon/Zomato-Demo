"use client";

import { useEffect, useState } from "react";
import { UPS_UNITS } from "@/services/dashboard/config";
import type { UpsDetail } from "@/services/dashboard/ups";
import { fetchUpsDetail } from "./shared";
import { UpsMonitoring } from "./UpsMonitoring";

/** "UPS-1 (60KVA)" is "UPS 1" on its tab. */
const tabName = (label: string) => label.replace(/\s*\(.*\)$/, "").replace("-", " ");

/**
 * The UPS tab page (/ups): the four UPS dashboards on one page, one tab each.
 * A tab shows the same dashboard as the UPS's own page, read when the tab is
 * first opened. Read only.
 */
export function UpsTabs({ initialData, live }: { initialData: UpsDetail; live: boolean }) {
  const [selected, setSelected] = useState(initialData.id);
  // What each opened tab starts from; the dashboard itself then follows IOsense every minute.
  const [loaded, setLoaded] = useState<Record<string, UpsDetail>>({ [initialData.id]: initialData });
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null);
  const data = loaded[selected];

  useEffect(() => {
    if (!live || loaded[selected]) return;
    const controller = new AbortController();
    fetchUpsDetail(selected, controller.signal)
      .then((next) => setLoaded((now) => ({ ...now, [selected]: next })))
      .catch((e) => {
        if (!controller.signal.aborted) setFailed({ id: selected, message: (e as Error)?.message || "Could not read the UPS" });
      });
    return () => controller.abort();
  }, [live, selected, loaded]);

  const pick = (id: string) => {
    setSelected(id);
    setFailed(null);
    // The address keeps the open tab, so a refresh returns to it.
    window.history.replaceState(null, "", `/ups?unit=${id}`);
  };

  const tabs = (
    <div role="tablist" aria-label="UPS" data-testid="ups-tabs" className="flex gap-[4px] overflow-x-auto rounded-[8px] bg-white px-[12px]">
      {UPS_UNITS.map((unit) => {
        const on = unit.id === selected;
        return (
          <button
            key={unit.id}
            type="button"
            role="tab"
            aria-selected={on}
            title={unit.label}
            data-testid={`ups-tab-${unit.id}`}
            onClick={() => pick(unit.id)}
            className={`-mb-px cursor-pointer whitespace-nowrap border-b-2 px-[18px] py-[14px] text-[15px] outline-none focus-visible:bg-[#F3F4F6] ${on ? "border-[#1F2933] font-semibold text-[#1F2933]" : "border-transparent text-[#98A2B3] hover:text-[#475467]"}`}
          >
            {tabName(unit.label)}
          </button>
        );
      })}
    </div>
  );

  if (data) return <UpsMonitoring key={data.id} initialData={data} live={live} top={tabs} />;
  return (
    <main data-testid="ups-page" data-unit={selected} data-live={live} className="flex min-h-dvh flex-col gap-[14px] bg-[#F3F5F9] p-[12px] text-[#2B2B2B]">
      {tabs}
      {failed?.id === selected ? (
        <p role="status" data-testid="ups-error" className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">{failed.message}</p>
      ) : (
        <p role="status" data-testid="ups-tab-loading" className="rounded-[14px] bg-white p-[24px] text-[14px] text-[#667085]">Loading…</p>
      )}
    </main>
  );
}
