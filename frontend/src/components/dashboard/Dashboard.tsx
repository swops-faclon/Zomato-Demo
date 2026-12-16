"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { presetPeriod, type Period } from "@/services/dashboard/period";
import type { CalloutId, DashboardData } from "@/services/dashboard/types";
import { AhuCsuCard } from "./AhuCsuCard";
import { DashboardHeader } from "./DashboardHeader";
import { EnergyCard } from "./EnergyCard";
import { defaultEnergyPrefs, EnergyDetail, type EnergyPrefs } from "./EnergyDetail";
import { FloorPlan } from "./FloorPlan";
import { HvacCard } from "./HvacCard";
import { KpiCards } from "./KpiCards";
import { UpsCard } from "./UpsCard";
import { TimePicker } from "./TimePicker";
import { useFloorSelection } from "./useFloorSelection";
import { SET_POINT_DEFAULT } from "./SetPointEditor";
import { UnitDetail } from "./UnitDetail";
import { VrvCard } from "./VrvCard";
import { YogaCard } from "./YogaCard";
import { ZoneDetail } from "./ZoneDetail";
import { Floor5Edit } from "@/components/floor5/Floor5Edit";
import { DeleteDashboard, TimePickerEdit, type ToolFloor } from "@/components/floors/FloorTools";
import { useMay } from "@/components/locations/LocationContext";
import { DEFAULT_TIME_PICKER, type TimePickerSettings } from "@/services/dashboard/floorSettings";
import { Floor5LayoutEdit } from "@/components/floor5/Floor5LayoutEdit";
import { floor5Drawing, FLOOR5_PLAN_IMAGE } from "@/components/floor5/plan";
import { Floor4PlanEdit, type PlanEditFloor } from "@/components/floor4/Floor4PlanEdit";
import { BUILT_IN_ZONES, FLOOR5_ZONE_MAX } from "@/services/dashboard/floor5Plan";
import { announceFloorChange, onFloorChange } from "@/components/floorSync";

const REFRESH_MS = 60_000;

/** What the floor-plan window (the same one as the 4th floor's) needs to know of the 5th floor. */
const PLAN_EDIT: PlanEditFloor = { key: "5", name: "5th Floor", planApi: "/api/floor5/plan", imageApi: "/api/floor5/image", firstImage: FLOOR5_PLAN_IMAGE, firstZones: BUILT_IN_ZONES, maxZones: FLOOR5_ZONE_MAX };

/** Reads fresh values from the server; an expired session goes back to sign-in. */
export async function fetchDashboard(period: Period, signal: AbortSignal): Promise<DashboardData> {
  const res = await fetch(`/api/dashboard?${new URLSearchParams({ start: String(period.startTime), end: String(period.endTime) })}`, {
    cache: "no-store",
    signal,
  });
  if (res.status === 401) {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a route handler that clears the cookie, not a page
    window.location.assign("/api/auth/logout?reason=expired");
    throw new Error("Session expired");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "Could not refresh the dashboard");
  return json.data as DashboardData;
}

/**
 * The whole dashboard screen. On a desktop it fills the window exactly: the
 * columns and rows share the available width and height, and the base font
 * size follows the window (see globals.css), so it adapts to any display
 * without stretching. On small screens the cards stack and the page scrolls.
 */
/** The 5th floor, for the tools every floor has (time picker settings, Delete Dashboard). */
const TOOL_FLOOR: ToolFloor = { key: "5", level: 5, name: "5th Floor" };

export function Dashboard({ initialData, live, timeSettings = DEFAULT_TIME_PICKER }: { initialData: DashboardData; live: boolean; /** How this floor's time picker opens (its saved settings). */ timeSettings?: TimePickerSettings }) {
  const [picker, setPicker] = useState(timeSettings);
  const [data, setData] = useState(initialData);
  const [error, setError] = useState("");
  // The 5th floor's own range: apart from every other floor's page.
  const [selection, setSelection, resetSelection] = useFloorSelection(5, { preset: timeSettings.defaultPreset, period: initialData.period }, picker);
  const [loading, setLoading] = useState(false);
  // The zone pop-up that is open; each keeps its own period, apart from the picker above.
  const [openZone, setOpenZone] = useState<CalloutId | null>(null);
  const closeZone = useCallback(() => setOpenZone(null), []);
  // A zone that was added in EDIT FLOOR LAYOUT and has no device mapped yet has nothing to open.
  const pressZone = useCallback((id: CalloutId) => setOpenZone(data.plan?.zones?.some((z) => z.id === id && !z.mapped) ? null : id), [data.plan]);
  // The zone's pop-up as the saved changes make it (its name, device and sensors); with nothing saved, the built-in one.
  const zoneConfig = openZone ? data.zoneDetails?.[openZone] : undefined;
  // The incomer whose EB / DG pop-up is open, by its meter; every incomer's chart settings are
  // remembered apart (per feed), so changing one never changes another.
  const [openSource, setOpenSource] = useState<string | null>(null);
  const [energyPrefs, setEnergyPrefs] = useState<Record<string, EnergyPrefs>>({});
  const openEnergy = useCallback((devID: string) => {
    // A row that was added in EDIT LAYOUT and has no meter mapped yet has nothing to open.
    if (!devID) return;
    setEnergyPrefs((all) => (all[devID] ? all : { ...all, [devID]: defaultEnergyPrefs(Date.now()) }));
    setOpenSource(devID);
  }, []);
  const closeSource = useCallback(() => setOpenSource(null), []);
  const sourceRow = openSource ? data.energy.rows.find((r) => r.devID === openSource) : undefined;
  // The VRV unit whose pop-up is open, by its label; it shows the dashboard's own latest readings.
  const [openUnit, setOpenUnit] = useState<string | null>(null);
  const closeUnit = useCallback(() => setOpenUnit(null), []);
  // The set points edited on the VRV card. They live on this screen only (nothing is sent); the page keeps them so
  // that a unit's pop-up shows the same value as its tile.
  const [setPoints, setSetPoints] = useState<Record<string, number>>({});
  const keepSetPoint = useCallback((key: string, value: number) => setSetPoints((all) => ({ ...all, [key]: value })), []);
  const unit = openUnit ? data.vrv.find((u) => u.label === openUnit) : undefined;
  // The range the values on screen were read for; a change of range reloads at once.
  const shown = useRef(initialData.period);
  // The EDIT table of the floor's data mapping. A saved change (here or in another tab) is counted, and the values are read again at once.
  const [editing, setEditing] = useState(false);
  // A sub-user without Edit on this floor gets no editing button (the server refuses the change in any case).
  const mayEdit = useMay(TOOL_FLOOR.key).edit;
  const closeEdit = useCallback(() => setEditing(false), []);
  const [arranging, setArranging] = useState(false);
  const closeArrange = useCallback(() => setArranging(false), []);
  const saved = useCallback(() => announceFloorChange(5), []);
  // EDIT FLOOR LAYOUT: the picture and the zones of the plan. A picture saved in the window is shown at once, until the next read brings it.
  const [planning, setPlanning] = useState(false);
  const [picture, setPicture] = useState<{ image: string | null; at: string } | null>(null);
  const planImage = picture && picture.at === data.generatedAt ? picture.image : (data.plan?.image ?? null);
  const plan = useMemo(() => floor5Drawing(data.plan || planImage ? { zones: data.plan?.zones ?? null, image: planImage } : undefined), [data.plan, planImage]);
  const [mappingVersion, setMappingVersion] = useState(0);
  const readVersion = useRef(0);
  useEffect(() => onFloorChange(5, () => setMappingVersion((n) => n + 1)), []);
  const { preset } = selection;
  const { startTime, endTime } = selection.period;

  useEffect(() => {
    // Signed out: the layout only, nothing to read.
    if (!live) return;
    const controller = new AbortController();
    const load = async () => {
      // A ready-made range follows the clock ("Current Month" ends now, not when it was picked).
      const period = preset === "custom" ? { startTime, endTime } : presetPeriod(preset, Date.now());
      try {
        const next = await fetchDashboard(period, controller.signal);
        shown.current = next.period;
        setData(next);
        setError("");
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error)?.message || "Refresh failed");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    if (shown.current.startTime !== startTime || shown.current.endTime !== endTime || readVersion.current !== mappingVersion) {
      readVersion.current = mappingVersion;
      setLoading(true);
      void load();
    }
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [live, preset, startTime, endTime, mappingVersion]);


  // While a newly picked range is being read, the figures of the old range are
  // not shown under the new range's name: every consumption value is emptied.
  const visible: DashboardData = loading
    ? {
        ...data,
        kpis: { ...data.kpis, totalConsumptionKwh: null },
        comparison: {
          ...data.comparison,
          currentKwh: null,
          previousKwh: null,
          peakKw: { current: null, previous: null },
          temperatureC: { current: null, previous: null },
        },
      }
    : data;

  return (
    <div
      data-testid="dashboard"
      data-loading={loading}
      data-generated-at={data.generatedAt}
      data-live={live}
      data-period={`${data.period.startTime}/${data.period.endTime}`}
      data-preset={preset}
      data-total-kwh={visible.kpis.totalConsumptionKwh ?? ""}
      className="flex min-h-dvh flex-col gap-3 lg:h-dvh lg:overflow-hidden"
    >
      <DashboardHeader
        live={live}
        actions={
          live && mayEdit ? (
            <>
              <button type="button" data-testid="f5-layout" aria-haspopup="dialog" onClick={() => setArranging(true)} className="shrink-0 cursor-pointer rounded border border-[#CFD3D8] bg-white px-3 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">
                EDIT LAYOUT
              </button>
              <button type="button" data-testid="f5-edit" aria-haspopup="dialog" onClick={() => setEditing(true)} className="shrink-0 cursor-pointer rounded border border-[#CFD3D8] bg-white px-3 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">
                EDIT
              </button>
              <DeleteDashboard floor={TOOL_FLOOR} />
            </>
          ) : live ? (
            <DeleteDashboard floor={TOOL_FLOOR} />
          ) : null
        }
      >
        <TimePicker selection={selection} loading={loading} onChange={setSelection} enabled={picker.enabled} />
        {live ? <TimePickerEdit floor={TOOL_FLOOR} settings={picker} onSaved={(next) => { setPicker(next); resetSelection(next); }} /> : null}
        {live ? null : (
          <p
            role="status"
            data-testid="signed-out-note"
            className="min-w-0 truncate rounded border border-[#F2D58A] bg-[#FFF8E1] px-3 py-1.5 text-[13px] text-[#7A5600]"
          >
            Not signed in to IOsense, so no values are shown. Open this dashboard with your SSO token to see live data.
          </p>
        )}
      </DashboardHeader>
      {error ? (
        <p role="status" data-testid="refresh-error" className="shrink-0 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[14px] text-red-700">
          Live refresh failed: {error}. Showing the last values received.
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col gap-3 lg:grid lg:grid-cols-[1247fr_521fr]">
        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          <KpiCards comparison={visible.comparison} period={data.period} state={!live ? "signedOut" : loading ? "loading" : "ready"} />
          <FloorPlan
            callouts={data.callouts}
            onZoneClick={pressZone}
            plan={plan}
            action={
              live && mayEdit ? (
                <button type="button" data-testid="f5-plan-edit" aria-haspopup="dialog" title="Change the picture and the zones of the floor plan" onClick={() => setPlanning(true)} className="shrink-0 cursor-pointer rounded border border-[#CFD3D8] bg-white px-3 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">
                  EDIT FLOOR LAYOUT
                </button>
              ) : undefined
            }
          />
          <div className="flex shrink-0 flex-col gap-3 lg:h-[12.375rem] lg:flex-row">
            <YogaCard locations={data.yoga} live={live} />
            <div className="flex min-h-0 min-w-0 flex-col gap-3 lg:flex-[742]">
              <AhuCsuCard items={data.ahuCsu} runStatus={data.runStatus} live={live} />
              <UpsCard units={data.ups} live={live} />
            </div>
          </div>
        </div>
        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          <EnergyCard energy={visible.energy} onSourceClick={openEnergy} />
          <HvacCard hvac={visible.hvac} />
          <VrvCard units={data.vrv} onUnitClick={setOpenUnit} setPoints={setPoints} onSetPoint={keepSetPoint} readOnly={!mayEdit} />
        </div>
      </div>
      {/* An editing window closes too when Edit is taken back while it is open. */}
      {editing && mayEdit ? <Floor5Edit onSaved={saved} onClose={closeEdit} /> : null}
      {arranging && mayEdit ? <Floor5LayoutEdit onSaved={() => { saved(); closeArrange(); }} onClose={closeArrange} /> : null}
      {planning && mayEdit ? (
        <Floor4PlanEdit
          floor={PLAN_EDIT}
          layout={{ zones: data.plan?.zones ?? BUILT_IN_ZONES }}
          image={planImage}
          onImage={(image) => { setPicture({ image, at: data.generatedAt }); saved(); }}
          onSaved={() => { saved(); setPlanning(false); }}
          onClose={() => setPlanning(false)}
        />
      ) : null}
      {openZone ? <ZoneDetail key={openZone} zone={openZone} config={zoneConfig} live={live && (!zoneConfig || zoneConfig.sensors.every((s) => s.devID && s.sensor))} onClose={closeZone} /> : null}
      {unit ? <UnitDetail unit={unit} live={live} onClose={closeUnit} setPoint={setPoints[unit.label] ?? SET_POINT_DEFAULT} readOnly={!mayEdit} /> : null}
      {sourceRow && openSource && energyPrefs[openSource] ? (
        <EnergyDetail
          key={openSource}
          label={sourceRow.label}
          devID={openSource}
          live={live}
          prefs={energyPrefs[openSource]}
          onPrefs={(next) => setEnergyPrefs((all) => ({ ...all, [openSource]: next }))}
          global={selection}
          onClose={closeSource}
        />
      ) : null}
    </div>
  );
}
