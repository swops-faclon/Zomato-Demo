"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ComparisonCard } from "@/components/dashboard/ConsumptionCard";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { EnergyCard } from "@/components/dashboard/EnergyCard";
import { FloorPlan } from "@/components/dashboard/FloorPlan";
import { HvacCard } from "@/components/dashboard/HvacCard";
import { TimePicker } from "@/components/dashboard/TimePicker";
import { useFloorSelection } from "@/components/dashboard/useFloorSelection";
import { FLOOR4_LAYOUT, FLOOR4_NOTE, floor4Data, type Floor4Mapping, type Floor4Values } from "@/services/dashboard/floor4";
import { DEFAULT_PRESET, presetPeriod } from "@/services/dashboard/period";
import type { DashboardData } from "@/services/dashboard/types";
import { Floor4AhuCard, Floor4VrvCard, Floor4YogaCard } from "./Floor4Cards";
import { Floor4Edit } from "./Floor4Edit";
import { FLOOR4_PLAN } from "./plan";

const REFRESH_MS = 60_000;

async function fetchValues(period: { startTime: number; endTime: number }, signal: AbortSignal): Promise<Floor4Values> {
  const res = await fetch(`/api/floor4/values?${new URLSearchParams({ start: String(period.startTime), end: String(period.endTime) })}`, { cache: "no-store", signal });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "Could not read the 4th floor's values");
  return json.data as Floor4Values;
}

/**
 * The 4th-floor page of the main dashboard, drawn from FLOOR4_LAYOUT. An element that is mapped
 * (EDIT) shows the live value of its device and sensor, or of its cluster; one that is not stays
 * empty. With nothing mapped the page asks IOsense for nothing.
 */
export function Floor4Dashboard({ base, live, initialMapping, initialValues }: { base: DashboardData; live: boolean; initialMapping: Floor4Mapping; initialValues: Floor4Values }) {
  // The 4th floor's own range: apart from every other floor's page.
  const [selection, setSelection] = useFloorSelection(4, { preset: DEFAULT_PRESET, period: base.period });
  const [mapping, setMapping] = useState(initialMapping);
  const [values, setValues] = useState(initialValues);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const mapped = Object.keys(mapping).length;
  // The range the values on screen were read for; a change of range, or of the mapping, reads at once.
  const shown = useRef<{ startTime: number; endTime: number; mapping: Floor4Mapping }>({ ...base.period, mapping: initialMapping });
  const { preset } = selection;
  const { startTime, endTime } = selection.period;

  useEffect(() => {
    if (!live || !mapped) return;
    const controller = new AbortController();
    const load = async () => {
      const period = preset === "custom" ? { startTime, endTime } : presetPeriod(preset, Date.now());
      try {
        const next = await fetchValues(period, controller.signal);
        shown.current = { startTime, endTime, mapping };
        setValues(next);
        setError("");
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error)?.message || "Refresh failed");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    if (shown.current.startTime !== startTime || shown.current.endTime !== endTime || shown.current.mapping !== mapping) {
      setLoading(true);
      void load();
    }
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [live, mapped, mapping, preset, startTime, endTime]);

  const onSaved = useCallback((next: Floor4Mapping) => {
    setMapping(next);
    // Values of elements that are no longer mapped go at once.
    setValues((old) => Object.fromEntries(Object.entries(old).filter(([id]) => next[id])));
    setEditing(false);
  }, []);

  // Only elements that are mapped now have a value on the page.
  const data = useMemo(() => floor4Data(base, Object.fromEntries(Object.entries(values).filter(([id]) => mapping[id]))), [base, values, mapping]);
  const comparison = data.comparison;

  return (
    <div data-testid="dashboard-floor4" data-floor="4" data-live={live} data-mapped={mapped > 0} data-mapped-count={mapped} data-loading={loading} data-preset={selection.preset} data-period={`${selection.period.startTime}/${selection.period.endTime}`} className="flex min-h-dvh flex-col gap-3 lg:h-dvh lg:overflow-hidden">
      <DashboardHeader
        floor={4}
        actions={
          <button type="button" data-testid="f4-edit" aria-haspopup="dialog" onClick={() => setEditing(true)} className="shrink-0 cursor-pointer rounded border border-[#CFD3D8] bg-white px-3 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">
            EDIT
          </button>
        }
      >
        <TimePicker selection={selection} loading={loading} onChange={setSelection} />
        {mapped ? null : (
          <p role="status" data-testid="floor4-note" className="min-w-0 truncate rounded border border-[#F2D58A] bg-[#FFF8E1] px-3 py-1.5 text-[13px] text-[#7A5600]">
            {FLOOR4_NOTE}
          </p>
        )}
      </DashboardHeader>
      {error ? (
        <p role="status" data-testid="f4-refresh-error" className="shrink-0 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[14px] text-red-700">
          Live refresh failed: {error}. Showing the last values received.
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col gap-3 lg:grid lg:grid-cols-[1247fr_521fr]">
        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-3 lg:h-[9.375rem]">
            {FLOOR4_LAYOUT.kpis.map((kpi) => (
              <ComparisonCard
                key={kpi.id}
                testId={kpi.id}
                name={kpi.id}
                title={kpi.title}
                unit={values[kpi.id]?.unit || kpi.unit}
                current={mapping[kpi.id] ? (values[kpi.id]?.value ?? null) : null}
                previous={null}
                previousLabel={comparison.previousLabel}
                previousPeriod={comparison.previousPeriod}
                period={selection.period}
                state={!mapping[kpi.id] ? "signedOut" : loading || !(kpi.id in values) ? "loading" : "ready"}
                icon={kpi.icon}
                iconColor={kpi.iconColor}
                glow={kpi.glow}
                hidePrevious
              />
            ))}
          </div>
          <FloorPlan callouts={data.callouts} plan={FLOOR4_PLAN} />
        </div>
        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          <EnergyCard energy={data.energy} />
          <HvacCard hvac={data.hvac} />
          <Floor4AhuCard values={values} />
          <Floor4VrvCard values={values} />
          <Floor4YogaCard values={values} />
        </div>
      </div>
      {editing ? <Floor4Edit mapping={mapping} onSaved={onSaved} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}
