"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatNumber } from "@/components/dashboard/format";
import { AhuDetail } from "@/components/dashboard/AhuDetail";
import { ComparisonCard } from "@/components/dashboard/ConsumptionCard";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { EnergyCard } from "@/components/dashboard/EnergyCard";
import { defaultEnergyPrefs, EnergyDetail, type EnergyPrefs } from "@/components/dashboard/EnergyDetail";
import { FloorPlan, ZoneLegend } from "@/components/dashboard/FloorPlan";
import { Panel } from "@/components/dashboard/Panel";
import { HvacCard } from "@/components/dashboard/HvacCard";
import { ZoneDetail } from "@/components/dashboard/ZoneDetail";
import { TimePicker } from "@/components/dashboard/TimePicker";
import { SET_POINT_DEFAULT } from "@/components/dashboard/SetPointEditor";
import { UnitDetail } from "@/components/dashboard/UnitDetail";
import { announceFloorChange } from "@/components/floorSync";
import { YogaCard } from "@/components/dashboard/YogaCard";
import { defaultYogaOffPrefs, YogaOffHistory, type YogaOffPrefs } from "@/components/dashboard/YogaOffHistory";
import { useFloorSelection } from "@/components/dashboard/useFloorSelection";
import { DeleteDashboard, TimePickerEdit, type ToolFloor } from "@/components/floors/FloorTools";
import { useMay } from "@/components/locations/LocationContext";
import { DEFAULT_TIME_PICKER, type TimePickerSettings } from "@/services/dashboard/floorSettings";
import { FLOOR4_LAYOUT, FLOOR4_NOTE, floor4Data, floor4Widgets, rowWidget, vrvWidget, yogaWidget, zoneWidget, type Floor4Layout, type Floor4Mapping, type Floor4Values } from "@/services/dashboard/floor4";
import { elementTime, popupReady, type ElementSettingsView } from "@/services/dashboard/elementConfig";
import { designVrvUnit, floor4VrvUnits, popupUnits, type Floor4Equipment } from "@/services/dashboard/floor4Equipment";
import { designAreaZoneConfig, floor4ZoneConfig } from "@/services/dashboard/floor4Zone";
import { areaHumidityWidget, areaWidget, itemName, type DesignUnitKind } from "@/services/dashboard/design";
import { yogaSlug } from "@/services/dashboard/yoga";
import { comparisonPeriod, presetPeriod, type Period } from "@/services/dashboard/period";
import type { TimeSelection } from "@/components/dashboard/TimePicker";
import type { CalloutId, DashboardData, RunStatusItem, VrvUnit, YogaLocation } from "@/services/dashboard/types";
import { DesignEdit } from "./DesignEdit";
import { DesignZonesEdit } from "./DesignZonesEdit";
import { zoneAccent } from "@/services/dashboard/zoneColors";
import { DesignedFloor } from "./DesignedFloor";
import { ElementPopupView } from "./ElementPopupView";
import { Floor4AhuCard, Floor4VrvCard, Floor4YogaCard } from "./Floor4Cards";
import { Floor4Edit } from "./Floor4Edit";
import { Floor4LayoutEdit } from "./Floor4LayoutEdit";
import { Floor4PlanEdit } from "./Floor4PlanEdit";
import { Floor4TrendDetail, type TrendLine } from "./Floor4TrendDetail";
import { floorInfo, FloorProvider } from "@/components/floors/FloorContext";
import type { FloorRecord } from "@/services/dashboard/floors";
import { floor4Areas, floor4Boxes, FLOOR4_PLAN } from "./plan";
import { equipKind } from "./planEquipment";
import { floor4EquipmentList } from "@/services/dashboard/floor4";

const REFRESH_MS = 60_000;

async function fetchValues(api: string, period: { startTime: number; endTime: number }, signal: AbortSignal): Promise<Floor4Values> {
  const res = await fetch(`${api}/values?${new URLSearchParams({ start: String(period.startTime), end: String(period.endTime) })}`, { cache: "no-store", signal });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || "Could not read the floor's values");
  return json.data as Floor4Values;
}

/**
 * The 4th-floor page of the main dashboard, drawn from its layout (the organisation's own when
 * EDIT LAYOUT saved one) over the floor-plan picture (the organisation's own when LAYOUT saved one). An element that is mapped
 * (EDIT) shows the live value of its device and sensor, or of its cluster; one that is not stays
 * empty. With nothing mapped the page asks IOsense for nothing.
 */
const KPI_COLUMNS = ["sm:grid-cols-1", "sm:grid-cols-1", "sm:grid-cols-2", "sm:grid-cols-3", "sm:grid-cols-4"];
const button = "shrink-0 cursor-pointer rounded border border-[#CFD3D8] bg-white px-3 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]";

export function Floor4Dashboard({ timeSettings = DEFAULT_TIME_PICKER, base, live, initialLayout, initialImage, initialMapping, initialValues, floor }: { /** A floor added from the main dashboard; left out, the 4th floor. */ floor?: FloorRecord; /** How this floor's time picker opens (its saved settings). */ timeSettings?: TimePickerSettings; base: DashboardData; live: boolean; initialLayout: Floor4Layout; initialImage: string | null; initialMapping: Floor4Mapping; initialValues: Floor4Values }) {
  // The 4th floor's own range: apart from every other floor's page.
  // The floor this page is for: where its data is, its level and its name.
  const info = useMemo(() => floorInfo(floor), [floor]);
  const { api, number: level } = info;
  const [picker, setPicker] = useState(timeSettings);
  const tool = useMemo<ToolFloor>(() => ({ key: floor?.id ?? "4", level, name: info.name }), [floor, level, info.name]);
  const [selection, setSelection, resetSelection] = useFloorSelection(level, { preset: timeSettings.defaultPreset, period: base.period }, picker);
  const [mapping, setMapping] = useState(initialMapping);
  const [readValues, setValues] = useState(initialValues);
  // The elements' own settings (EDIT): Connect to Global Time Picker, Cluster Operator, Image Mapping and Configure Pop-up.
  const [elementView, setElementView] = useState<ElementSettingsView | null>(null);
  // An element that left Image mode has no image any more, before the next reading too.
  const values = useMemo<Floor4Values>(
    () => (elementView ? Object.fromEntries(Object.entries(readValues).filter(([id, v]) => v.image === undefined || elementView.settings[id]?.image)) : readValues),
    [readValues, elementView],
  );
  const pictured = elementView ? Object.values(elementView.settings).some((s) => s.image) : Object.values(readValues).some((v) => v.image !== undefined);
  // The time an element's own period is worked out at: the server's at first, then the browser's, every minute.
  const [now, setNow] = useState(base.period.endTime);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  // A sub-user without Edit on this floor gets no editing button (the server refuses the change in any case).
  const { edit: mayEdit, remove: mayRemove } = useMay(tool.key);
  const [layout, setLayout] = useState(initialLayout);
  const [image, setImage] = useState(initialImage);
  const [arranging, setArranging] = useState(false);
  const [planning, setPlanning] = useState(false);
  // UPLOAD / EDIT DESIGN: an added floor's page drawn from the picture of its dashboard design.
  const [designing, setDesigning] = useState(false);
  const design = layout.design;
  // EDIT FLOOR LAYOUT of a design floor: the zones of its plan and the boxes of their readings.
  const [zoning, setZoning] = useState(false);
  const designPlan = design?.plan ? { ...design, plan: design.plan } : null;
  // The zones of a design floor named above its plan, in their colours, as on the 5th floor.
  // Where the plan of a design floor is across the page: the row of its zones and EDIT FLOOR LAYOUT is over it.
  const [planPlace, setPlanPlace] = useState<{ left: number; width: number } | null>(null);
  const keepPlanPlace = useCallback((next: { left: number; width: number } | null) => setPlanPlace((old) => (old?.left === next?.left && old?.width === next?.width ? old : next)), []);
  // A design that draws its plan in a card with its own legend of the zones has both there: no second row above it.
  const ownLegend = !!design?.planCard && !!design.legend?.zones;
  const designLegend = (ownLegend ? [] : design?.areas ?? []).flatMap((a) => (a.zone ? [{ label: a.name, color: zoneAccent(a.zone.color) }] : []));
  // EDIT FLOOR LAYOUT of a design floor: where the 5th floor has it, at the right of the zones' names.
  const zoneEdit =
    floor && live && mayEdit && designPlan ? (
      <button type="button" data-testid="f4-design-zones" aria-haspopup="dialog" title="Change the picture and the zones of the floor plan" onClick={() => setZoning(true)} className={button}>
        EDIT FLOOR LAYOUT
      </button>
    ) : null;
  // An added floor whose picture was not read yet: EDIT FLOOR LAYOUT opens once with the reading of the picture.
  const [autoRead, setAutoRead] = useState(false);
  const untouched = !!floor && !!image && !design && layout.zones.length === 0 && floor4EquipmentList(layout).length === 0;
  useEffect(() => {
    if (!live || !untouched || !floor || !mayEdit) return;
    const key = `bms-layout-read-${floor.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
    } catch {
      return;
    }
    const controller = new AbortController();
    fetch(`${api}/detect`, { cache: "no-store", signal: controller.signal })
      .then((res) => res.json())
      .then((json) => {
        if (!json?.success || !json.data.configured || json.data.detected) return;
        try {
          sessionStorage.setItem(key, "1");
        } catch {}
        setAutoRead(true);
        setPlanning(true);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [live, untouched, floor, api, mayEdit]);
  // The zone whose pop-up (readings and trend chart) is open; it has its own period, as on the 5th floor.
  const [openZone, setOpenZone] = useState<CalloutId | null>(null);
  const closeZone = useCallback(() => setOpenZone(null), []);
  const zoneShown = openZone ? layout.zones.find((z) => z.id === openZone) : undefined;
  // A design floor's zones are the names on its plan; their pop-up is the same.
  const areaShown = openZone && design ? design.areas.find((a) => a.id === openZone) : undefined;
  const zoneConfig = useMemo(() => (areaShown ? designAreaZoneConfig(areaShown, mapping, values) : zoneShown ? floor4ZoneConfig(zoneShown, mapping, values) : null), [areaShown, zoneShown, mapping, values]);
  const zoneOpenId = areaShown?.id ?? zoneShown?.id;
  // The first-drawn zones keep the first-drawn plan as it is; an organisation's own zones give their own boxes and names.
  const plan = useMemo(() => {
    // An added floor has no first-drawn plan: always its own picture, boxes and names.
    const own = !!floor || (layout.zones !== FLOOR4_LAYOUT.zones && JSON.stringify(layout.zones) !== JSON.stringify(FLOOR4_LAYOUT.zones));
    // The equipment that has a place on the plan (EDIT FLOOR LAYOUT): a marker with its name.
    const markers = floor4EquipmentList(layout).flatMap((e) => {
      const at = layout.places[e.id];
      const kind = equipKind(e.group);
      return at ? [{ id: e.id, label: e.label, short: kind.short, color: kind.color, x: at.x, y: at.y }] : [];
    });
    return { ...FLOOR4_PLAN, name: info.name, title: `Floor Layout · ${info.name}`, markers, image: image ?? (floor ? "" : FLOOR4_PLAN.image), areas: floor4Areas(layout.zones), ...(own ? { boxes: floor4Boxes(layout.zones), legend: layout.zones.map((z) => ({ label: z.title, color: z.color })) } : {}) };
  }, [image, layout, floor, info.name]);
  const mapped = Object.keys(mapping).length;
  // With nothing mapped and no element in Image mode there is nothing to read.
  const reads = mapped > 0 || pictured;
  // The range the values on screen were read for; a change of range, or of the mapping, reads at once.
  const shown = useRef<{ startTime: number; endTime: number; mapping: Floor4Mapping }>({ ...base.period, mapping: initialMapping });
  const { preset } = selection;
  const { startTime, endTime } = selection.period;

  useEffect(() => {
    if (!live || !reads) return;
    const controller = new AbortController();
    const load = async () => {
      const period = preset === "custom" ? { startTime, endTime } : presetPeriod(preset, Date.now());
      try {
        const next = await fetchValues(api, period, controller.signal);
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
  }, [live, reads, mapping, preset, startTime, endTime, api]);

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`${api}/elements`, { cache: "no-store", signal: controller.signal });
        const json = await res.json().catch(() => null);
        if (res.ok && json?.success) setElementView(json.data as ElementSettingsView);
      } catch {
        // Without them every element works as before.
      }
    })();
    return () => controller.abort();
  }, [live, api]);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  const widgets = useMemo(() => floor4Widgets(layout), [layout]);
  // An element connected to the Global Time Picker reads the page's period; one that is not reads its own.
  const ownTime = useCallback(
    (id: string): { global: boolean; selection: TimeSelection } | null => elementTime(widgets, elementView, id, selection, now),
    [elementView, widgets, selection, now],
  );
  // The configured pop-up (Configure Pop-up) of the first of these elements that has one.
  const [popupOpen, setPopupOpen] = useState<string | null>(null);
  const closePopup = useCallback(() => setPopupOpen(null), []);
  const customPopup = (ids: string[]): boolean => {
    const id = ids.find((x) => popupReady(elementView?.settings[x]));
    if (!id) return false;
    setPopupOpen(id);
    return true;
  };
  const popupShown = popupOpen ? elementView?.settings[popupOpen]?.popup : undefined;

  // Every saved change is announced, so the 3D page of this browser reads the floor again at once.
  const onImage = useCallback((next: string | null) => {
    setImage(next);
    announceFloorChange(level);
  }, [level]);
  const onSaved = useCallback((next: Floor4Mapping) => {
    announceFloorChange(level);
    setMapping(next);
    // Values of elements that are no longer mapped go at once.
    setValues((old) => Object.fromEntries(Object.entries(old).filter(([id, v]) => next[id] || v.image !== undefined)));
    setEditing(false);
  }, [level]);

  const onDesignSaved = useCallback((nextLayout: Floor4Layout, nextMapping: Floor4Mapping, nextImage?: string | null) => {
    announceFloorChange(level);
    setLayout(nextLayout);
    setMapping(nextMapping);
    if (nextImage !== undefined) setImage(nextImage);
    setValues((old) => Object.fromEntries(Object.entries(old).filter(([id, v]) => nextMapping[id] || v.image !== undefined)));
  }, [level]);

  const onLayoutSaved = useCallback((nextLayout: Floor4Layout, nextMapping: Floor4Mapping) => {
    announceFloorChange(level);
    setLayout(nextLayout);
    setMapping(nextMapping);
    setValues((old) => Object.fromEntries(Object.entries(old).filter(([id, v]) => nextMapping[id] || v.image !== undefined)));
    setArranging(false);
    setPlanning(false);
    setAutoRead(false);
  }, [level]);

  // With more elements than first drawn, the cards of the right side keep their full height and the side scrolls.
  const grown =
    layout.energy.rows.length > FLOOR4_LAYOUT.energy.rows.length ||
    layout.hvac.meters.length > FLOOR4_LAYOUT.hvac.meters.length ||
    layout.ahuCsu.length > FLOOR4_LAYOUT.ahuCsu.length ||
    layout.vrv.length > FLOOR4_LAYOUT.vrv.length ||
    layout.yoga.length > FLOOR4_LAYOUT.yoga.length;

  // Only elements that are mapped now have a value on the page (or an image).
  const data = useMemo(() => floor4Data(base, Object.fromEntries(Object.entries(values).filter(([id, v]) => mapping[id] || v.image !== undefined)), layout), [base, values, mapping, layout]);
  // The earlier period the cards are compared with: the equivalent of the range picked on this page, as on the 5th floor.
  const earlier = useMemo(() => comparisonPeriod(selection.period), [selection.period]);
  // The period a card's figure is for, and the earlier one it is compared with: its own when it is not connected.
  const cardTime = (id: string): { period: Period; earlier: { label: string; period: Period } } => {
    const own = ownTime(id);
    if (!own || own.global) return { period: selection.period, earlier };
    const { preset, period } = own.selection;
    return { period, earlier: preset === "today" ? { label: "Yesterday", period: presetPeriod("yesterday", now) } : comparisonPeriod(period) };
  };

  // The pop-up of a data card or element: its mapped readings and their trend chart, as the 5th floor's pop-ups.
  // The AHUs' pop-up settings and their latest readings; read again every minute and after the settings are saved.
  const [ahus, setAhus] = useState<{ equipment: Floor4Equipment; runs: Record<string, RunStatusItem>; vrv: Record<string, { power: number | null; devID: string; faultRule: "nonZero" | "zeroOne" }>; yoga: Record<string, YogaLocation> }>({ equipment: {}, runs: {}, vrv: {}, yoga: {} });
  const [openVrvUnit, setOpenVrvUnit] = useState<string | null>(null);
  const closeVrv = useCallback(() => setOpenVrvUnit(null), []);
  // The set points edited on the VRV card, by the tile's test id (f4-<unit id>). They live on this screen only (nothing is sent); the page keeps them so
  // that a unit's pop-up shows the same value as its tile.
  const [setPoints, setSetPoints] = useState<Record<string, number>>({});
  const keepSetPoint = useCallback((key: string, value: number) => setSetPoints((all) => ({ ...all, [key]: value })), []);
  const [ahuRead, setAhuRead] = useState(0);
  const [openAhuUnit, setOpenAhuUnit] = useState<string | null>(null);
  const closeAhu = useCallback(() => setOpenAhuUnit(null), []);
  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const load = () =>
      fetch(`${api}/equipment`, { cache: "no-store", signal: controller.signal })
        .then((res) => res.json())
        .then((json) => { if (json?.success) setAhus(json.data); })
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [live, ahuRead, mapping, api]);
  // An AHU or CSU with pop-up settings: of the AHU / CSU card, or a tile of a design's units card.
  const ahuShown = popupUnits(layout).find((u) => u.id === openAhuUnit && (ahus.equipment[u.id]?.kind === "ahu" || ahus.equipment[u.id]?.kind === "csu"));
  const [openSource, setOpenSource] = useState<string | null>(null);
  const [energyPrefs, setEnergyPrefs] = useState<Record<string, EnergyPrefs>>({});
  const closeSource = useCallback(() => setOpenSource(null), []);
  // A row of the energy table, or a meter of a design's energy card (one feed).
  const designMeter = design?.sections.flatMap((s) => (s.kind === "energy" ? s.items : [])).find((i) => i.id === openSource);
  const sourceRow = (designMeter ? { ...designMeter, label: itemName(designMeter) } : undefined) ?? layout.energy.rows.find((r) => r.id === openSource);
  const [trendOpen, setTrendOpen] = useState<{ title: string; parts: [id: string, label: string, unit: string][] } | null>(null);
  const closeTrend = useCallback(() => setTrendOpen(null), []);
  const trendLines = useMemo<TrendLine[]>(
    () =>
      (trendOpen?.parts ?? [])
        .filter(([id]) => mapping[id])
        .map(([id, label, unit]) => {
          const reading = values[id];
          const shown = reading?.unit || unit;
          return { id, label, unit: shown, now: reading && reading.value !== null ? `${formatNumber(reading.value, 2)}${shown ? ` ${shown}` : ""}` : "" };
        }),
    [trendOpen, mapping, values],
  );
  const { energy, hvac } = layout;
  // An added floor shows its picture as the layout, and a card only for what the floor has: the headline cards
  // when one is mapped, the energy card when it has a row or a mapped figure, the other cards when they have equipment.
  // Every floor is a whole dashboard: the headline cards, the floor plan and the cards of the right side.
  const showKpis = true;
  const showEnergy = true;
  const showSide = true;
  // An added floor that is still empty can start from the standard dashboard layout in one press.
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const startStandard = async () => {
    if (!window.confirm(`Start ${info.name} with the standard dashboard layout?\n\nIt adds the six zones, the cards' lists and the standard plan drawing, which takes the place of the picture you uploaded. No device or sensor is mapped: you map them with EDIT.`)) return;
    setStarting(true);
    setStartError("");
    try {
      const res = await fetch(`${api}/template`, { method: "POST", cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || "The standard layout could not be saved.");
      setImage(json.data.image as string);
      setLayout(json.data.layout as Floor4Layout);
      announceFloorChange(level);
    } catch (e) {
      setStartError((e as Error)?.message || "The standard layout could not be saved.");
    } finally {
      setStarting(false);
    }
  };
  // A floor whose design is its plan alone can be built by hand: the design goes, the picture stays.
  const buildByHand = async () => {
    setStarting(true);
    setStartError("");
    try {
      const res = await fetch(`${api}/design`, { method: "DELETE", cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || "The layout could not be changed.");
      onDesignSaved(json.data.layout as Floor4Layout, json.data.mapping as Floor4Mapping);
    } catch (e) {
      setStartError((e as Error)?.message || "The layout could not be changed.");
    } finally {
      setStarting(false);
    }
  };
  const openBox = (box: "total" | "eb" | "dg") => {
    if (box !== "total" && customPopup([box === "eb" ? energy.ebToday.id : energy.dgToday.id])) return;
    // The Total is Today's EB plus Today's DG: its pop-up draws the two.
    if (box === "total") return setTrendOpen({ title: `${energy.title} · ${energy.total.label}`, parts: [[energy.ebToday.id, "EB", "kWh"], [energy.dgToday.id, "DG", "kWh"]] });
    const part = box === "eb" ? energy.ebToday : energy.dgToday;
    setTrendOpen({ title: part.label, parts: [[part.id, part.label, "kWh"]] });
  };
  // The pop-ups of a zone and of a meter read devices and sensors: with a cluster in place of one, the trend pop-up is
  // opened, which draws every mapped reading, a cluster's as well.
  const ofCluster = (...ids: string[]) => ids.some((id) => mapping[id]?.mode === "cluster");
  const openClimate = (id: string, title: string, temperature: string, humidity: string) => {
    if (customPopup([temperature, humidity])) return;
    if (ofCluster(temperature, humidity)) return setTrendOpen({ title, parts: [[humidity, "Humidity", "%"], [temperature, "Temperature", "°C"]] });
    setOpenZone(id as CalloutId);
  };
  const openRow = (rowId: string) => {
    if (customPopup([rowId, rowWidget(rowId, "eb"), rowWidget(rowId, "dg")])) return;
    const meter = design?.sections.flatMap((s) => (s.kind === "energy" ? s.items : [])).find((i) => i.id === rowId);
    if (meter && ofCluster(rowId)) return setTrendOpen({ title: itemName(meter), parts: [[rowId, itemName(meter), "kWh"]] });
    if (ofCluster(rowWidget(rowId, "eb"), rowWidget(rowId, "dg"))) return setTrendOpen({ title: layout.energy.rows.find((r) => r.id === rowId)?.label ?? rowId, parts: [[rowWidget(rowId, "eb"), "EB", "kWh"], [rowWidget(rowId, "dg"), "DG", "kWh"]] });
    // The same pop-up as the 5th floor's source table; each row remembers its own chart settings.
    setEnergyPrefs((all) => (all[rowId] ? all : { ...all, [rowId]: defaultEnergyPrefs(Date.now()) }));
    setOpenSource(rowId);
  };
  const openMeter = (label: string | null) => {
    // The Total is the BTU meters added up: its pop-up draws each meter.
    if (label === null) return setTrendOpen({ title: `${hvac.title} · ${hvac.total.label}`, parts: hvac.meters.map((m): [string, string, string] => [m.id, m.label, "kWh"]) });
    const meter = hvac.meters.find((m) => m.label === label);
    if (meter && customPopup([meter.id])) return;
    if (meter) setTrendOpen({ title: meter.label, parts: [[meter.id, meter.label, "kWh"]] });
  };
  const openAhu = (id: string) => {
    const unit = layout.ahuCsu.find((u) => u.id === id);
    if (unit && customPopup([unit.id])) return;
    // An AHU with pop-up settings opens the same pop-up dashboard as the 5th floor's AHUs.
    if (unit && ahus.equipment[unit.id]) return setOpenAhuUnit(unit.id);
    if (unit) setTrendOpen({ title: unit.label, parts: [[unit.id, "Run status (1 ON, 0 OFF)", ""]] });
  };
  const openVrv = (id: string) => {
    if (!customPopup([vrvWidget(id, "temperature"), vrvWidget(id, "error")])) setOpenVrvUnit(id);
  };
  const openYoga = (id: string) => {
    const location = layout.yoga.find((l) => l.id === id);
    if (location && customPopup([yogaWidget(location.id)])) return;
    if (location) setTrendOpen({ title: `YOGA · ${location.label}`, parts: [[yogaWidget(location.id), "Total", ""]] });
  };

  // The VRV units in the 5th floor's shape, for the 5th floor's own card and pop-up: room temperature and error from
  // the unit's rows of the EDIT table; on / off, the device and the error rule from its pop-up settings, when it has
  // them (without them on / off is not known). The Automation widget is the 5th floor's sample, tied to no unit.
  const vrvUnits: VrvUnit[] = floor4VrvUnits(layout, values, ahus.vrv);
  const vrvIndex = layout.vrv.findIndex((u) => u.id === openVrvUnit);
  // A VRV tile of a design's units card: its own reading is the room temperature.
  const designVrv = design && openVrvUnit ? design.sections.flatMap((s) => s.items).find((i) => i.id === openVrvUnit) : undefined;
  const vrvShown: VrvUnit | null = designVrv ? designVrvUnit(designVrv.id, itemName(designVrv), mapping[designVrv.id] ? values : {}, ahus.vrv) : vrvIndex >= 0 ? vrvUnits[vrvIndex] : null;
  // The OFF history of a Yoga location of a design (with pop-up settings), as the 5th floor's Yoga card opens it.
  const [openYogaHistory, setOpenYogaHistory] = useState<string | null>(null);
  const [yogaPrefs, setYogaPrefs] = useState<Record<string, YogaOffPrefs>>({});
  const closeYogaHistory = useCallback(() => setOpenYogaHistory(null), []);
  const yogaHistoryShown = openYogaHistory ? ahus.yoga[openYogaHistory] : undefined;
  // The pop-ups of a design's names, meters and units.
  const designPopups = {
    onArea: (id: string) => openClimate(id, design?.areas.find((a) => a.id === id)?.name ?? id, areaWidget(id), areaHumidityWidget(id)),
    onMeter: openRow,
    onUnit: (id: string, kind: DesignUnitKind) => {
      if (customPopup([id])) return true;
      if ((kind === "ahu" || kind === "csu") && ahus.equipment[id]) {
        setOpenAhuUnit(id);
        return true;
      }
      // Every VRV unit opens the 5th floor's unit pop-up; without settings its on / off is not known.
      if (kind === "vrv") {
        setOpenVrvUnit(id);
        return true;
      }
      if (kind === "yoga" && ahus.yoga[id]) {
        setYogaPrefs((all) => (all[id] ? all : { ...all, [id]: defaultYogaOffPrefs(Date.now()) }));
        setOpenYogaHistory(id);
        return true;
      }
      return false;
    },
  };
  // With pop-up settings on a Yoga location, the card is the 5th floor's (ON and OFF counts, purifier list, OFF
  // history). A location without settings keeps its mapped Total and has no counts.
  const yogaShown: YogaLocation[] | null = layout.yoga.some((l) => ahus.yoga[l.id])
    ? layout.yoga.map((l) => ahus.yoga[l.id] ?? { label: l.label, devID: "", total: values[yogaWidget(l.id)]?.value ?? null, on: null, off: null, missing: 0, purifiers: [], lastReading: null, stale: false })
    : null;

  return (
    <FloorProvider value={info}>
    <div data-testid="dashboard-floor4" data-cards={showKpis || showSide} data-floor={level} data-floor-id={floor?.id ?? ""} data-floor-name={info.name} data-live={live} data-mapped={mapped > 0} data-mapped-count={mapped} data-own-image={!!image} data-loading={loading} data-preset={selection.preset} data-period={`${selection.period.startTime}/${selection.period.endTime}`} className="flex min-h-dvh flex-col gap-3 lg:h-dvh lg:overflow-hidden">
      <DashboardHeader
        live={live}
        floor={level}
        actions={
          <>
            {mayEdit ? (
              <>
                {floor && live ? (
                  <button type="button" data-testid="f4-design" aria-haspopup="dialog" title={design ? "Check the names of the cards and tiles read from the design, or upload another design" : "Draw this floor's page from the picture of its dashboard design"} onClick={() => setDesigning(true)} className={button}>
                    {design ? "EDIT DESIGN" : "UPLOAD DESIGN"}
                  </button>
                ) : null}
                {design ? null : (
                  <button type="button" data-testid="f4-layout" aria-haspopup="dialog" onClick={() => setArranging(true)} className={button}>
                    EDIT LAYOUT
                  </button>
                )}
                <button type="button" data-testid="f4-edit" aria-haspopup="dialog" onClick={() => setEditing(true)} className={button}>
                  EDIT
                </button>
              </>
            ) : null}
            {live ? <DeleteDashboard floor={tool} /> : null}
          </>
        }
      >
        <TimePicker selection={selection} loading={loading} onChange={setSelection} enabled={picker.enabled} />
        {live ? <TimePickerEdit floor={tool} settings={picker} onSaved={(next) => { setPicker(next); resetSelection(next); }} /> : null}
        {reads ? null : (
          <p role="status" data-testid="floor4-note" className="min-w-0 truncate rounded border border-[#F2D58A] bg-[#FFF8E1] px-3 py-1.5 text-[13px] text-[#7A5600]">
            {floor ? `${info.name}: nothing is mapped to a device or cluster yet, so no values are shown.` : FLOOR4_NOTE}
          </p>
        )}
      </DashboardHeader>
      {error ? (
        <p role="status" data-testid="f4-refresh-error" className="shrink-0 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[14px] text-red-700">
          Live refresh failed: {error}. Showing the last values received.
        </p>
      ) : null}
      {design ? (
        <>
          {!design.sections.length && !design.areas.length ? (
            <div data-testid="design-plan-only" className="flex shrink-0 flex-wrap items-center gap-3 rounded bg-white px-4 py-2.5 text-[13.5px] text-[#40566D]">
              <p className="min-w-0 flex-1">Only the floor plan was found in the uploaded picture: no card and no name could be read on it.{mayEdit ? <> Upload the picture of the floor’s dashboard design with <b>EDIT DESIGN</b>, {mayRemove ? "build the layout by hand (zones and equipment), " : ""}or start with the standard dashboard layout.</> : null}</p>
              {live && mayEdit ? (
                <>
                  {mayRemove ? <button type="button" data-testid="f4-design-off" disabled={starting} onClick={buildByHand} className={button}>Build it by hand</button> : null}
                  <button type="button" data-testid="f4-template" disabled={starting} onClick={startStandard} className="cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">{starting ? "Starting…" : "Use the standard dashboard layout"}</button>
                </>
              ) : null}
              {startError ? <p role="alert" data-testid="f4-template-error" className="w-full text-[#B42318]">{startError}</p> : null}
            </div>
          ) : null}
          <Panel testId="design-floor-panel" className="flex-1 !p-5">
            {designLegend.length || (zoneEdit && !design.planCard) ? (
              // As on the 5th floor: over the floor plan, the zones' names at its left and EDIT FLOOR LAYOUT at its
              // right (not over the cards beside the plan).
              <div data-testid="design-plan-bar" style={planPlace ? { marginLeft: planPlace.left, width: planPlace.width } : undefined} className="mb-3 flex max-w-full shrink-0 flex-wrap items-start justify-between gap-3 self-start [&>ul]:mb-0 [&>ul]:min-w-0 [&>ul]:shrink">
                {designLegend.length ? <ZoneLegend zones={designLegend} testId="design-zones-legend" /> : <span />}
                {design.planCard ? null : zoneEdit}
              </div>
            ) : null}
            <DesignedFloor design={design} image={image} name={info.name} mapping={mapping} values={values} loading={loading} live={live} yoga={ahus.yoga} earlierLabel={earlier.label} onOpen={(title, parts) => { if (parts.length !== 1 || !customPopup([parts[0][0]])) setTrendOpen({ title, parts }); }} popups={designPopups} onPlanPlace={keepPlanPlace} planTool={design.planCard ? zoneEdit : null} />
          </Panel>
        </>
      ) : (
      <div className={`flex min-h-0 flex-1 flex-col gap-3 ${showSide ? "lg:grid lg:grid-cols-[1247fr_521fr]" : ""}`}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
          {!showKpis ? null : <div className={`grid shrink-0 grid-cols-1 gap-3 ${KPI_COLUMNS[layout.kpis.length] ?? "sm:grid-cols-3"} lg:h-[9.375rem]`}>
            {layout.kpis.map((kpi) => {
              const time = cardTime(kpi.id);
              return (
              <ComparisonCard
                key={kpi.id}
                testId={kpi.id}
                name={kpi.id}
                title={kpi.title}
                unit={values[kpi.id]?.unit || kpi.unit}
                current={mapping[kpi.id] ? (values[kpi.id]?.value ?? null) : null}
                previous={mapping[kpi.id] ? (values[kpi.id]?.previous ?? null) : null}
                previousLabel={time.earlier.label}
                previousPeriod={time.earlier.period}
                period={time.period}
                state={!mapping[kpi.id] ? "signedOut" : loading || !(kpi.id in values) ? "loading" : "ready"}
                icon={kpi.icon}
                iconColor={kpi.iconColor}
                glow={kpi.glow}
                // A card read over the range (a cluster, or one sensor) has the earlier period's figure, as the 5th floor's cards.
                image={values[kpi.id]?.image}
                note={values[kpi.id]?.note}
                hidePrevious={!mapping[kpi.id] || values[kpi.id]?.previous === undefined}
                onOpen={() => { if (!customPopup([kpi.id])) setTrendOpen({ title: kpi.title, parts: [[kpi.id, kpi.title, kpi.unit]] }); }}
              />
              );
            })}
          </div>}
          <FloorPlan
            callouts={data.callouts}
            plan={plan}
            onZoneClick={(zone) => openClimate(zone, layout.zones.find((z) => z.id === zone)?.title ?? zone, zoneWidget(zone, "temperature"), zoneWidget(zone, "humidity"))}
            action={
              !mayEdit ? undefined : <button type="button" data-testid="f4-plan-edit" aria-haspopup="dialog" title="Change the picture and the zones of the floor plan" onClick={() => setPlanning(true)} className={button}>
                EDIT FLOOR LAYOUT
              </button>
            }
          />
        </div>
        {!showSide ? null : <div data-testid="f4-side" data-grown={grown} className={`flex min-h-0 min-w-0 flex-col gap-3 ${grown ? "lg:overflow-y-auto lg:[&>section]:min-h-[auto] lg:[&>section]:shrink-0" : ""}`}>
          {showEnergy ? <EnergyCard energy={data.energy} onSourceClick={openRow} onBoxClick={openBox} /> : null}
          {floor && layout.zones.length === 0 && floor4EquipmentList(layout).length === 0 ? (
            <div data-testid="floor-no-equipment" className="rounded bg-white px-4 py-3 text-[13.5px] leading-relaxed text-[#40566D]">
              <p>This floor has no zone and no equipment yet.{mayEdit ? <> Start with the standard dashboard layout (six zones, the energy, HVAC, AHU / CSU, VRV and Yoga cards and the plan drawing), or add your own with <b>EDIT FLOOR LAYOUT</b> and <b>EDIT LAYOUT</b>. Then map the devices and sensors with <b>EDIT</b>.</> : null}</p>
              {live && mayEdit ? <button type="button" data-testid="f4-template" disabled={starting} onClick={startStandard} className="mt-2 cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">{starting ? "Starting…" : "Use the standard dashboard layout"}</button> : null}
              {startError ? <p role="alert" data-testid="f4-template-error" className="mt-2 text-[#B42318]">{startError}</p> : null}
            </div>
          ) : null}
          {/* A card is shown for the equipment the floor has. (The 4th floor has at least one of each.) */}
          {hvac.meters.length ? <HvacCard hvac={data.hvac} onMeterClick={openMeter} /> : null}
          {layout.ahuCsu.length ? <Floor4AhuCard layout={layout} values={values} live={live} onOpen={openAhu} /> : null}
          {layout.vrv.length ? <Floor4VrvCard layout={layout} units={vrvUnits} onOpen={openVrv} setPoints={setPoints} onSetPoint={keepSetPoint} readOnly={!mayEdit} /> : null}
          {!layout.yoga.length ? null : yogaShown ? <YogaCard locations={yogaShown} live={live} historyApi={`${api}/yoga-off-history`} className="lg:flex-[248]" /> : <Floor4YogaCard layout={layout} values={values} onOpen={openYoga} />}
        </div>}
      </div>
      )}
      {/* An editing window closes too when Edit is taken back while it is open. */}
      {zoning && designPlan && mayEdit ? <DesignZonesEdit api={api} name={info.name} design={designPlan} image={image} onImage={onImage} onSaved={onDesignSaved} onClose={() => setZoning(false)} /> : null}
      {designing && mayEdit ? <DesignEdit api={api} name={info.name} design={design} onSaved={onDesignSaved} onClose={() => setDesigning(false)} /> : null}
      {editing && mayEdit ? <Floor4Edit start={floor && !design ? "info" : "mapping"} layout={layout} mapping={mapping} image={image} picked={selection} onImage={onImage} onSaved={onSaved} onEquipment={() => { announceFloorChange(level); setAhuRead((n) => n + 1); }} onElements={setElementView} onClose={() => setEditing(false)} /> : null}
      {zoneOpenId && zoneConfig ? <ZoneDetail key={zoneOpenId} zone={zoneOpenId as CalloutId} config={zoneConfig} source={`${api}/zone-trend`} live={live && zoneConfig.sensors.length > 0} onClose={closeZone} /> : null}
      {vrvShown ? <UnitDetail key={openVrvUnit} unit={vrvShown} live={live} onClose={closeVrv} setPoint={setPoints[`f4-${openVrvUnit}`] ?? SET_POINT_DEFAULT} readOnly={!mayEdit} /> : null}
      {ahuShown ? (
        <AhuDetail key={ahuShown.id} title={ahuShown.label} place={info.name} item={{ label: ahuShown.label, state: null, tone: "neutral" }} run={ahus.runs[ahuShown.id]} live={live} trendApi={`${api}/ahu-trend`} unitId={ahuShown.id} onClose={closeAhu} />
      ) : null}
      {sourceRow && openSource && energyPrefs[openSource] ? (
        <EnergyDetail
          key={openSource}
          label={sourceRow.label}
          devID={openSource}
          api={`${api}/energy-trend`}
          // A design's meter reads the one sensor mapped to it.
          feed={designMeter ? "Energy Consumption" : undefined}
          // A feed with no meter mapped has nothing to read.
          live={live && mapping[designMeter ? openSource : rowWidget(openSource, energyPrefs[openSource].source)]?.mode === "sensor"}
          prefs={energyPrefs[openSource]}
          onPrefs={(next) => setEnergyPrefs((all) => ({ ...all, [openSource]: next }))}
          global={selection}
          onClose={closeSource}
        />
      ) : null}
      {yogaHistoryShown && openYogaHistory && yogaPrefs[openYogaHistory] ? (
        <YogaOffHistory
          key={openYogaHistory}
          label={yogaHistoryShown.label}
          slug={yogaSlug(yogaHistoryShown.label)}
          devID={yogaHistoryShown.devID}
          purifiers={yogaHistoryShown.purifiers}
          live={live}
          prefs={yogaPrefs[openYogaHistory]}
          onPrefs={(next) => setYogaPrefs((all) => ({ ...all, [openYogaHistory]: next }))}
          onClose={closeYogaHistory}
          api={`${api}/yoga-off-history`}
        />
      ) : null}
      {trendOpen ? <Floor4TrendDetail key={trendOpen.parts.map((p) => p[0]).join(",")} title={trendOpen.title} lines={trendLines} live={live} start={trendOpen.parts.length === 1 ? ownTime(trendOpen.parts[0][0])?.selection : undefined} onClose={closeTrend} /> : null}
      {popupOpen && popupShown?.image ? <ElementPopupView key={popupOpen} element={{ id: popupOpen, name: widgets.find((w) => w.id === popupOpen)?.name ?? popupOpen }} popup={popupShown} selection={selection} live={live} onClose={closePopup} /> : null}
      {planning && mayEdit ? <Floor4PlanEdit layout={layout} equipment={layout} autoRead={autoRead} image={image} onImage={onImage} onSaved={onLayoutSaved} onClose={() => { setPlanning(false); setAutoRead(false); }} /> : null}
      {arranging && mayEdit ? <Floor4LayoutEdit layout={layout} onSaved={onLayoutSaved} onClose={() => setArranging(false)} /> : null}
    </div>
    </FloorProvider>
  );
}
