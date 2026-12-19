"use client";

import dynamic from "next/dynamic";
import { useDayMode } from "./daytime";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AhuDetail } from "@/components/dashboard/AhuDetail";
import { consumptionChange } from "@/components/dashboard/ConsumptionCard";
import { fetchDashboard } from "@/components/dashboard/Dashboard";
import { defaultEnergyPrefs, EnergyDetail, type EnergyPrefs } from "@/components/dashboard/EnergyDetail";
import { TimePicker, type TimeSelection } from "@/components/dashboard/TimePicker";
import { markAppReady, resetAppReady } from "@/components/loading/ready";
import { requestRefresh } from "@/components/dashboard/refresh";
import { onFloorChange } from "@/components/floorSync";
import { UnitDetail } from "@/components/dashboard/UnitDetail";
import { defaultYogaOffPrefs, YogaOffHistory, type YogaOffPrefs } from "@/components/dashboard/YogaOffHistory";
import { ZoneDetail } from "@/components/dashboard/ZoneDetail";
import { fetchUpsDetail } from "@/components/ups/shared";
import { LOGIN_DISABLED_MESSAGE, RESTRICTED_MESSAGE } from "@/security/message";
import { mayOpenFloor } from "@/security/permissions";
import type { PublicUser, Role } from "@/security/users";
import { UPS_UNITS } from "@/services/dashboard/config";
import { CSU_MODE_TEXT } from "@/services/dashboard/csu";
import { DEFAULT_PRESET, presetPeriod } from "@/services/dashboard/period";
import type { CalloutId, DashboardData } from "@/services/dashboard/types";
import { alarmState, type UpsDetail } from "@/services/dashboard/ups";
import { faultStatus } from "@/services/dashboard/vrv";
import { yogaSlug } from "@/services/dashboard/yoga";
import type { EnergyMeterRow } from "@/services/dashboard/energyMeters";
import { fetchEnergyMeters } from "./energyMeters";
import { buildFloor4Items, buildItems, SELECTED_COLOR, SYSTEMS, TONE_COLOR, upsAlarms, type Item, type SystemId } from "./model";
import { FLOORS, LAYOUT_FLOOR, LIVE_FLOOR, RECEPTION_FLOOR, setAddedLevels, setBuilding, setNoDashboardLevels } from "./Building";
import { mayOn, mayOpen as mayOpenView, type ViewerInfo } from "@/security/grants";
import { floorsOf, homeLocation, locationHref, type LocationInfo } from "@/services/dashboard/locations";
import { floorInfo, FloorProvider } from "@/components/floors/FloorContext";
import { LocationProvider } from "@/components/locations/LocationContext";
import { useFloors } from "@/components/floors/useFloors";
import { useFloorSettings } from "@/components/floors/useFloorSettings";
import { keepSelection, openSelection } from "@/components/dashboard/useFloorSelection";
import { DEFAULT_TIME_PICKER, defaultSelection } from "@/services/dashboard/floorSettings";
import { BLANK_FLOOR_LAYOUT, FLOOR4_LAYOUT, floor4Data, floor4Widgets, rowWidget, yogaWidget, type Floor4Layout, type Floor4Mapping, type Floor4Values } from "@/services/dashboard/floor4";
import { designVrvUnit, floor4VrvUnits, NO_FLOOR4_LIVE, popupUnits, type Floor4Live } from "@/services/dashboard/floor4Equipment";
import { elementTime, popupReady, type ElementSettingsView } from "@/services/dashboard/elementConfig";
import { floorTree } from "@/services/dashboard/floorTree";
import type { FloorModel } from "@/services/dashboard/floorModel";
import { ElementPopupView } from "@/components/floor4/ElementPopupView";
import { Floor4TrendDetail, type TrendLine } from "@/components/floor4/Floor4TrendDetail";
import { designAreaZoneConfig, floor4ZoneConfig } from "@/services/dashboard/floor4Zone";
import { itemName } from "@/services/dashboard/design";
import { JourneyUI } from "./journey/JourneyUI";
import { inLobby, ROLE_LABEL, useJourney } from "./journey/useJourney";
import "./journey/journey.css";
import { UpsOverlay } from "./UpsOverlay";
import { useTween } from "./useTween";
import { useFloorModel } from "./useFloorModel";
import { usePictureHeight } from "./usePictureHeight";
import { groundOf } from "./ground";
import { buildDesignItems, cardSystem } from "./designItems";
import { DesignCards, ZoneCard } from "./FloorCards";
import { ModelNotice } from "./ModelNotice";
import { SceneGuard } from "./SceneGuard";
import { ModelEditor } from "./modelEditor/ModelEditor";
import "./test3d.css";
import "./test3d-dark.css";

// The 3D view needs the browser's WebGL, so it is not drawn on the server.
const Scene = dynamic(() => import("./Scene"), { ssr: false });

const REFRESH_MS = 60_000;
/** How long the camera takes to reach a floor or to go back to the whole building. */
const MOVE_MS = 2500;
/** Title and place of the AHU / CSU pop-ups, as on the main dashboard's card. */
const AHU_POPUP: Record<string, { title: string; place: string }> = {
  "AHU(ST1)": { title: "AHU 1", place: "5th Floor (ST-01)" },
  "AHU(ST3)": { title: "AHU 2", place: "5th Floor (ST-03)" },
  "Cafeteria Csu": { title: "CSU", place: "5th Floor (Cafeteria)" },
};

const fmt = (v: number | null | undefined, unit = "", d = 1) =>
  v === null || v === undefined || !Number.isFinite(v) ? "--" : `${v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })}${unit ? ` ${unit}` : ""}`;

function changeText(current: number | null, previous: number | null, label: string): string {
  const change = consumptionChange(current, previous);
  if (!change || change.percent === null) return "";
  if (change.direction === "same") return `No change vs ${label}`;
  return `${change.direction === "up" ? "↑" : "↓"} ${change.percent.toFixed(2)} % vs ${label}`;
}

/** Short name of a thing for the small boxes of the bottom panel. */
function shortName(item: Item): string {
  if (item.kind === "yoga") {
    const m = item.name.match(/ST-(\d+).*?(\d+)$/);
    return m ? `ST-${m[1]} · ${m[2]}` : item.name;
  }
  if (item.kind === "meter") return item.name.replace(/\s*\(.*\)$/, "");
  return item.name;
}

/** The live readings shown in the card of the selected thing. */
function infoRows(item: Item, data: DashboardData, ups: Record<string, UpsDetail>): [string, string][] {
  const id = item.key.slice(item.key.indexOf(":") + 1);
  // A zone or a room: its readings are in the pop-up over the floor, not in this card.
  if (item.kind === "zone" || item.kind === "room") return [];
  if (item.kind === "wld") return [["Status", item.state]];
  if (item.kind === "vrv") {
    const u = data.vrv.find((v) => v.label === id);
    if (!u) return [];
    const fault = faultStatus(u.errorCode, u.faultRule);
    return [
      ["Device", u.devID],
      ["Power", item.state === "Malfunction" ? (u.power === 1 ? "ON" : u.power === 0 ? "OFF" : "N/A") : item.state],
      [u.temperatureLabel, fmt(u.roomTemperature, "°C")],
      ["Set point", fmt(u.setPoint, "°C")],
      ["Fault", fault === "normal" ? "Normal" : fault === "malfunction" ? "Malfunction" : "Unknown"],
    ];
  }
  if (item.kind === "meter") {
    const r = data.energy.rows.find((row) => row.devID === id);
    return r ? [["Device", r.devID], ["EB energy (period)", fmt(r.ebKwh, "kWh")], ["DG energy (period)", fmt(r.dgKwh, "kWh")]] : [];
  }
  if (item.kind === "ahu") {
    const run = data.runStatus[Number(id)];
    if (!run) return [];
    const rows: [string, string][] = [["Device", run.devID], ["Run status", run.status ? run.status.toUpperCase() : "N/A"]];
    if (run.card) {
      rows.push(["Control mode", run.card.mode ?? "N/A"], ["Return air", fmt(run.card.returnAirC, "°C", 2)], ["Supply air", fmt(run.card.supplyAirC, "°C", 2)], ["Delta T", fmt(run.card.deltaT, "°C", 2)]);
    }
    if (run.csu) {
      const { csu } = run;
      rows.push(
        ["Trip", csu.trip.state ?? "N/A"],
        ["Control mode", csu.mode ? CSU_MODE_TEXT[csu.mode] : "N/A"],
        ["Flow rate", fmt(csu.btu.flow.value, csu.btu.flow.unit, 2)],
        ["BTU temperature 1", fmt(csu.btu.temp1.value, csu.btu.temp1.unit || "°C", 2)],
        ["BTU temperature 2", fmt(csu.btu.temp2.value, csu.btu.temp2.unit || "°C", 2)],
        ["Delta T", fmt(csu.btu.deltaT, "°C", 2)],
      );
    }
    return rows;
  }
  if (item.kind === "ups") {
    const d = ups[id];
    const run = data.ups[UPS_UNITS.findIndex((u) => u.id === id)];
    const rows: [string, string][] = [["Device", run?.devID ?? ""], ["Status", run?.status ? run.status.toUpperCase() : "N/A"]];
    if (d) {
      const known = d.alarms.filter((a) => alarmState(a.value) !== "unknown").length;
      rows.push(
        ["Output load", fmt(d.loadPercent, "%")],
        ["Output power", fmt(d.outputKw, "kW")],
        ["Battery +ve", fmt(d.battery.positive.value, "V")],
        ["Battery −ve", fmt(d.battery.negative.value, "V")],
        ["Active alarms", known ? String(upsAlarms(d).length) : "No alarm data"],
      );
    }
    return rows;
  }
  if (item.kind === "yoga") {
    const [label, index] = [id.slice(0, id.lastIndexOf(":")), Number(id.slice(id.lastIndexOf(":") + 1))];
    const location = data.yoga.find((l) => l.label === label);
    const p = location?.purifiers[index];
    return p ? [["Location", label], ["Device", `${location.devID} · ${p.sensor}`], ["Reading", fmt(p.value, p.unit, 0)], ["Status", p.status ? p.status.toUpperCase() : "N/A"]] : [];
  }
  return [];
}

/** A pop-up of the 4th floor: `id` is the id of the unit, location or table row on the main dashboard's layout. */
type Popup4 = { type: "vrv4"; id: string } | { type: "ahu4"; id: string } | { type: "meter4"; id: string } | { type: "yoga4"; id: string } | { type: "trend4"; title: string; parts: [id: string, label: string, unit: string][]; /** The period it opens with, for an element with its own time settings. */ start?: TimeSelection } | { type: "custom4"; id: string };
type Popup = Popup4 | { type: "zone"; id: CalloutId } | { type: "zone4"; id: string } | { type: "vrv"; label: string } | { type: "meter"; devID: string } | { type: "ahu"; index: number } | { type: "yoga"; slug: string };

/** What a floor is, for the floor list. */
const floorKind = (n: number, added = false, gone = false) => (gone ? { text: "No dashboard", color: "#8A96A3" } : added ? { text: "Live BMS", color: "#2DD4BF" } : n === LIVE_FLOOR ? { text: "Live BMS", color: "#22C55E" } : n === LAYOUT_FLOOR ? { text: "Live BMS", color: "#2DD4BF" } : n === RECEPTION_FLOOR ? { text: "Reception", color: "#38BDF8" } : { text: "Under development", color: "#F59E0B" });

/**
 * The 3D test page: the floor in 3D with the main dashboard's live readings around it.
 * `security` is the Security Mode setting of the server (security/mode.ts). The page only shows
 * it; the server is what refuses the floors and their data while it is ON.
 * `access` is the user whose password the server verified at reception (an Admin's session opens
 * the floors while Security Mode is ON); `accounts` are the default accounts of the three roles
 * (User ID and display name only), for the conversation at reception.
 */
export function TestDashboard({
  initialData,
  live,
  security = false,
  access = null,
  accounts = null,
  location,
  viewer = null,
  modeOn,
}: {
  /** Security Mode as it is set, when the page is drawn open for an identified sub-user while it is ON (the page's mark for the watch that notices a change of the setting). */
  modeOn?: boolean;
  initialData: DashboardData;
  live: boolean;
  /** The location whose building is shown: Gurgaon's nine levels, or another location's own levels with its added floors. */
  location?: LocationInfo;
  /** Who is looking: a sub-user is shown the floors they were given, the others are shut. */
  viewer?: ViewerInfo | null;
  security?: boolean;
  access?: PublicUser | null;
  accounts?: Record<Role, PublicUser | null> | null;
}) {
  const router = useRouter();
  const place = location ?? homeLocation();
  // The building of this location, set before anything of it is drawn or listed.
  setBuilding(place.builtIn ? null : place.levels, place.storeys);
  // The user verified in this visit, until the server's page says the same.
  const [granted, setGranted] = useState<PublicUser | null>(null);
  const user = access ?? granted;
  /** Security Mode ON and nobody verified at reception: the building overview only. */
  const locked = security && !user;
  /** A visitor: Floor 5 only, as a place; no monitoring data, panels or pop-ups. */
  const guest = security && user?.role === "visitor";
  /** No monitoring data is given to this browser (the server refuses it). */
  const noData = locked || guest;
  /** The other pages (main dashboard) are for an Admin only while Security Mode is ON. */
  const pagesShut = security && user?.role !== "admin";
  const goneRef = useRef<number[]>([]);
  // The floors added from the main dashboard (the + button) in this location: each is a floor with a BMS view, at its own level of the building.
  const { floors: allAdded } = useFloors(!noData);
  const everyAdded = useMemo(() => floorsOf(allAdded, place.id), [allAdded, place.id]);
  // A sub-user opens the floors they were given. A level with no floor they know of is open only when the whole location was given:
  // the server does not name a floor to a person who may not see it, so this page cannot tell it from an empty level.
  const subMay = useCallback(
    (n: number) => {
      if (viewer?.kind !== "sub" && viewer?.kind !== "blocked") return true;
      const key = n === LIVE_FLOOR ? "5" : n === LAYOUT_FLOOR ? "4" : everyAdded.find((f) => f.number === n)?.id;
      return mayOn(viewer, place.id, key ?? null, "view");
    },
    [viewer, everyAdded, place.id],
  );
  const mayOpen = useCallback((n: number) => (!security || viewer?.kind === "sub" || mayOpenFloor(user, n)) && subMay(n), [security, user, viewer, subMay]);
  const shut = useMemo(() => (guest || viewer?.kind === "sub" || viewer?.kind === "blocked" ? FLOORS.filter((n) => !mayOpen(n)) : undefined), [guest, viewer, mayOpen]);
  const [data, setData] = useState(initialData);
  // Values the server sends later (after the sign-in at reception) take the place of the first ones.
  const [sent, setSent] = useState(initialData);
  if (sent !== initialData) {
    setSent(initialData);
    setData(initialData);
  }
  const [error, setError] = useState("");
  const [selection, pickRange] = useState<TimeSelection>({ preset: DEFAULT_PRESET, period: initialData.period });
  const [loading, setLoading] = useState(false);
  const [system, setSystem] = useState<SystemId>("overview");
  const [selected, setSelected] = useState<string | null>(null);
  const [resetTick, setResetTick] = useState(0);
  const [ups, setUps] = useState<Record<string, UpsDetail>>({});
  const [popup, setPopup] = useState<Popup | null>(null);
  const [energyPrefs, setEnergyPrefs] = useState<Record<string, EnergyPrefs>>({});
  const [yogaPrefs, setYogaPrefs] = useState<Record<string, YogaOffPrefs>>({});
  const closePopup = useCallback(() => setPopup(null), []);
  // The open floor (null: the whole building) and whether the camera is still on its way there.
  const [floor, setFloor] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  const moveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Edit 3D model: its window, and the model it shows in 3D before it is saved. Both belong to the open floor.
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState<FloorModel | null>(null);
  const closeEditor = useCallback(() => {
    setEditing(false);
    setPreview(null);
  }, []);
  useEffect(() => () => { if (moveTimer.current) clearTimeout(moveTimer.current); }, []);
  // The page is on screen with its first values: the loading screen may go.
  useEffect(() => {
    markAppReady();
    return resetAppReady;
  }, []);
  // Security Mode ON: the notice shown when a floor or a monitoring page is asked for.
  const [restricted, setRestricted] = useState(false);
  const restrictedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (restrictedTimer.current) clearTimeout(restrictedTimer.current); }, []);
  const refuse = useCallback(() => {
    setRestricted(true);
    if (restrictedTimer.current) clearTimeout(restrictedTimer.current);
    restrictedTimer.current = setTimeout(() => setRestricted(false), 6000);
  }, []);
  /** Opens a floor, or the whole building with null. One move at a time: a pick during a move is ignored. */
  const goTo = useCallback(
    (next: number | null) => {
      // Security Mode ON: a floor opens only for a user verified at reception who may go there
      // (a visitor: Floor 5 only), from the building, the list or the Floor box alike.
      if (next !== null && !mayOpen(next)) {
        refuse();
        return;
      }
      // A floor whose dashboard was deleted on the main dashboard has no view to open.
      if (next !== null && goneRef.current.includes(next)) return;
      if (moving || next === floor) return;
      setSelected(null);
      setSystem("overview");
      closeEditor();
      setFloor(next);
      setMoving(true);
      moveTimer.current = setTimeout(() => setMoving(false), MOVE_MS);
    },
    [moving, floor, mayOpen, refuse, closeEditor],
  );
  // The sign-in journey: role, reception, password, lift, floor.
  const journey = useJourney({
    accounts,
    onGranted: (verified) => {
      setGranted(verified);
      // The server now gives this browser the floors: read the page again for the live values.
      router.refresh();
    },
    onFinish: (n) => {
      setSelected(null);
      setSystem("overview");
      setFloor(n);
      setMoving(true);
      if (moveTimer.current) clearTimeout(moveTimer.current);
      moveTimer.current = setTimeout(() => setMoving(false), MOVE_MS);
    },
  });
  const walking = inLobby(journey.phase);
  const logOut = async () => {
    try {
      await fetch("/api/access/logout", { method: "POST", cache: "no-store" });
    } catch {
      // The page is read again below either way.
    }
    setGranted(null);
    setPopup(null);
    setUpsOpen(null);
    setSelected(null);
    setSystem("overview");
    setFloor(null);
    router.refresh();
  };
  /** A floor with a BMS view is open: the live 5th floor, or the layout of the 4th. */
  // The saved settings of the floors: how each floor's time picker opens, and which floors have no dashboard (Delete Dashboard).
  const { all: floorSettings, read: settingsRead } = useFloorSettings(!noData);
  /** The levels whose dashboard was deleted on the main dashboard: floors with no BMS view, until a new dashboard is created. */
  const goneLevels = useMemo(() => {
    const levels = [...([LAYOUT_FLOOR, LIVE_FLOOR] as number[]).filter((n) => floorSettings[String(n)]?.dashboardDeleted), ...everyAdded.filter((f) => floorSettings[f.id]?.dashboardDeleted).map((f) => f.number)];
    setNoDashboardLevels(levels);
    return levels;
  }, [floorSettings, everyAdded]);
  /** The levels listed on the page: a sub-user is shown theirs only, not the others as "Restricted". */
  const listedLevels = FLOORS.filter((n) => !goneLevels.includes(n) && subMay(n));
  const addedFloors = useMemo(() => everyAdded.filter((f) => !floorSettings[f.id]?.dashboardDeleted), [everyAdded, floorSettings]);
  // Another location has no 5th floor: nothing of it is read.
  const gone5 = !place.builtIn || goneLevels.includes(LIVE_FLOOR);
  // Delete Dashboard takes the floor's 3D view away: it is in no list of floors, it does not open, and when it is
  // the open floor the page goes back to the building.
  useEffect(() => {
    goneRef.current = goneLevels;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the open floor's dashboard was deleted (on this page's tab or another)
    if (floor !== null && goneLevels.includes(floor)) setFloor(null);
  }, [goneLevels, floor]);
  // The picture of an open floor that has no dashboard (the 4th floor or an added floor): the floor is still drawn, with nothing monitored on it.
  const [bare, setBare] = useState<{ floor: number; image: string | null } | null>(null);
  const bareApi = floor !== null && floor !== LIVE_FLOOR && goneLevels.includes(floor) ? (floor === LAYOUT_FLOOR ? "/api/floor4" : `/api/floors/${everyAdded.find((f) => f.number === floor)?.id ?? ""}`) : null;
  useEffect(() => {
    if (!bareApi || floor === null) return;
    const controller = new AbortController();
    fetch(`${bareApi}/layout`, { cache: "no-store", signal: controller.signal })
      .then((res) => res.json())
      .then((json) => {
        if (json?.success) setBare({ floor, image: (json.data.image as string | null) ?? null });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [bareApi, floor]);
  const addedLevels = useMemo(() => {
    const levels = addedFloors.map((f) => f.number);
    setAddedLevels(levels);
    return levels;
  }, [addedFloors]);
  const addedHere = addedFloors.find((f) => f.number === floor);
  /** The floor's own name and where its data is read (the 4th floor's, or the added floor's). */
  const here = useMemo(() => floorInfo(addedHere), [addedHere]);
  const api = here.api;
  /** A floor drawn from its saved layout, with the values of what is mapped on it: the 4th floor, or an added floor. */
  const four = (floor === LAYOUT_FLOOR && !goneLevels.includes(LAYOUT_FLOOR)) || !!addedHere;
  const monitored = (floor === LIVE_FLOOR && !gone5) || four;
  // The global time picker is the open floor's own: the same settings (default duration, durations offered)
  // and the same picked range as on that floor's page of the main dashboard.
  const pickerOf = floor === null ? null : (floorSettings[addedHere?.id ?? String(floor)]?.timePicker ?? null);
  const picker = useMemo(() => pickerOf ?? DEFAULT_TIME_PICKER, [pickerOf]);
  useEffect(() => {
    if (floor === null || !monitored || !settingsRead) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the range kept for the floor is known only in the browser
    pickRange(openSelection(floor, picker) ?? defaultSelection(picker, Date.now()));
  }, [floor, monitored, settingsRead, picker]);
  const setSelection = useCallback(
    (next: TimeSelection) => {
      pickRange(next);
      if (floor !== null) keepSelection(floor, next);
    },
    [floor],
  );
  const onFloorLive = monitored && !moving && !guest;
  // The UPS whose dashboard is open over the 3D page.
  const [upsOpen, setUpsOpen] = useState<string | null>(null);
  const closeUps = useCallback(() => setUpsOpen(null), []);
  const shown = useRef(initialData.period);
  const { preset } = selection;
  const { startTime, endTime } = selection.period;

  // The two reads of this page, kept here so the refresh button and a returning connection can run them.
  const loadDashboard = useRef<((queue?: boolean) => Promise<boolean>) | null>(null);
  const loadUps = useRef<(() => Promise<boolean>) | null>(null);
  /** The read of the 4th floor's saved configuration and values, while that floor is open. */
  const loadFloor4 = useRef<(() => Promise<boolean>) | null>(null);
  /** How many reads are on their way: the refresh icon turns while this is above 0. */
  const [reading, setReading] = useState(0);
  const [refreshed, setRefreshed] = useState(false);

  // Same refresh as the main dashboard: every minute, and at once when the range changes.
  useEffect(() => {
    if (!live || gone5) return;
    const controller = new AbortController();
    // One read at a time: a timed read is skipped while another is still on its way.
    let busy = false;
    // A saved change of the floor's mapping that arrives during a read: one more read follows it, so the change is not missed.
    let again = false;
    const load = async (queue = false): Promise<boolean> => {
      if (busy) {
        if (queue) again = true;
        return false;
      }
      busy = true;
      setReading((n) => n + 1);
      const period = preset === "custom" ? { startTime, endTime } : presetPeriod(preset, Date.now());
      try {
        const next = await fetchDashboard(period, controller.signal);
        shown.current = next.period;
        setData(next);
        setError("");
        return true;
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error)?.message || "Refresh failed");
        // The server refuses: the access session has ended. The page is read again and shows the overview only.
        if ((e as Error)?.message === RESTRICTED_MESSAGE) {
          setGranted(null);
          setFloor(null);
          router.refresh();
        }
        return false;
      } finally {
        busy = false;
        setReading((n) => n - 1);
        if (!controller.signal.aborted) setLoading(false);
        if (again && !controller.signal.aborted) {
          again = false;
          void load();
        }
      }
    };
    loadDashboard.current = load;
    if (shown.current.startTime !== startTime || shown.current.endTime !== endTime) {
      setLoading(true);
      void load();
    }
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
      loadDashboard.current = null;
    };
  }, [live, gone5, preset, startTime, endTime, router]);

  // The Energy Meters follow the time picker of this page: each incomer's energy over the picked range
  // (Current Month at first), read again every minute and at once when the range changes.
  const [meterRows, setMeterRows] = useState<EnergyMeterRow[] | null>(null);
  const loadMeters = useRef<(() => Promise<boolean>) | null>(null);
  useEffect(() => {
    if (!live || gone5) return;
    const controller = new AbortController();
    let busy = false;
    const load = async () => {
      if (busy) return false;
      busy = true;
      const period = preset === "custom" ? { startTime, endTime } : presetPeriod(preset, Date.now());
      try {
        const next = await fetchEnergyMeters(period, controller.signal);
        if (!controller.signal.aborted) setMeterRows(next.rows);
        return true;
      } catch (e) {
        if (!controller.signal.aborted) console.error("[3d] energy meters:", (e as Error)?.message);
        return false;
      } finally {
        busy = false;
      }
    };
    loadMeters.current = load;
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
      loadMeters.current = null;
      // The values of the range before are not shown under the new range.
      setMeterRows(null);
    };
  }, [live, gone5, preset, startTime, endTime]);

  /** Reads everything on the page again, with the same requests as the timed refresh. Nothing else changes. */
  const refreshAll = useCallback(async (queue = false) => {
    // The pop-up or UPS dashboard that is open reads its own data again too.
    requestRefresh();
    const results = await Promise.all([loadDashboard.current?.(queue) ?? false, loadUps.current?.() ?? false, loadMeters.current?.() ?? false, loadFloor4.current?.() ?? false]);
    return results[0];
  }, []);
  const doneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (doneTimer.current) clearTimeout(doneTimer.current); }, []);
  const onRefreshClick = async () => {
    // No monitoring data for this browser (not signed in at reception, or a visitor): only the page is read again.
    if (noData) {
      router.refresh();
      setRefreshed(true);
      if (doneTimer.current) clearTimeout(doneTimer.current);
      doneTimer.current = setTimeout(() => setRefreshed(false), 2000);
      return;
    }
    // A press while a read is on its way starts nothing new.
    if (reading > 0 || !live) return;
    setRefreshed(false);
    if (await refreshAll()) {
      setRefreshed(true);
      if (doneTimer.current) clearTimeout(doneTimer.current);
      doneTimer.current = setTimeout(() => setRefreshed(false), 2000);
    }
  };
  // A change of the 5th floor's data mapping saved on the main dashboard: its readings are read again at once.
  useEffect(() => {
    if (!live) return;
    return onFloorChange(LIVE_FLOOR, () => void refreshAll(true));
  }, [live, refreshAll]);
  // When the connection comes back, or the tab is looked at again, the page catches up at once.
  useEffect(() => {
    if (!live) return;
    const catchUp = () => {
      if (document.visibilityState === "visible" && navigator.onLine) void refreshAll();
    };
    window.addEventListener("online", catchUp);
    document.addEventListener("visibilitychange", catchUp);
    return () => {
      window.removeEventListener("online", catchUp);
      document.removeEventListener("visibilitychange", catchUp);
    };
  }, [live, refreshAll]);

  // Each UPS's own readings (load, power, battery, alarms), from the UPS pages' API.
  useEffect(() => {
    if (!live || gone5) return;
    const controller = new AbortController();
    // One read at a time, as for the dashboard data.
    let busy = false;
    const load = async () => {
      if (busy) return false;
      busy = true;
      setReading((n) => n + 1);
      try {
        const results = await Promise.allSettled(UPS_UNITS.map((u) => fetchUpsDetail(u.id, controller.signal)));
        if (controller.signal.aborted) return false;
        // A UPS that did not answer keeps its last readings.
        setUps((old) => {
          const next = { ...old };
          results.forEach((r, i) => {
            if (r.status === "fulfilled") next[UPS_UNITS[i].id] = r.value;
          });
          return next;
        });
        return results.some((r) => r.status === "fulfilled");
      } finally {
        busy = false;
        setReading((n) => n - 1);
      }
    };
    loadUps.current = load;
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
      loadUps.current = null;
    };
  }, [live, gone5]);

  // The 4th floor as its page of the main dashboard has it: the layout (its lists, zones, boundaries and
  // picture) and the values of the elements mapped there. Read when the floor is opened, then every minute,
  // so a change made on the main dashboard is on this page with no other step.
  const [f4Error, setF4Error] = useState("");
  const [f4Read, setF4] = useState<{ api: string; layout: Floor4Layout; image: string | null; mapping: Floor4Mapping; values: Floor4Values; equipment: Floor4Live; /** The elements' own settings (time, Cluster Operator, pop-up). */ elements: ElementSettingsView | null } | null>(null);
  // What was read belongs to one floor: until the open floor's own is read, it has its starting layout and no value (never another floor's).
  const f4 = useMemo(() => (f4Read && f4Read.api === api ? f4Read : { api, layout: addedHere ? BLANK_FLOOR_LAYOUT : FLOOR4_LAYOUT, image: null, mapping: {}, values: {}, equipment: NO_FLOOR4_LIVE, elements: null }), [f4Read, api, addedHere]);
  /** False until an added floor's own page is read: nothing of a floor is listed before it is known what it has. */
  const known4 = !addedHere || !live || f4Read?.api === api;
  useEffect(() => {
    if (!live || !four) return;
    const controller = new AbortController();
    let busy = false;
    const read = async <T,>(url: string): Promise<T> => {
      const res = await fetch(url, { cache: "no-store", signal: controller.signal });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || "Could not read the floor");
      return json.data as T;
    };
    // A change saved while a read is on its way is read straight after it, so the newest configuration is never missed.
    let again = false;
    const load = async (): Promise<boolean> => {
      if (busy) {
        again = true;
        return false;
      }
      busy = true;
      again = false;
      setReading((n) => n + 1);
      const period = preset === "custom" ? { startTime, endTime } : presetPeriod(preset, Date.now());
      try {
        // The pop-up settings made in the main dashboard's EDIT, with the readings of the units that have them.
        // Without them the floor is shown as it is with none.
        const [plan, mapping, equipment, elements] = await Promise.all([
          read<{ layout: Floor4Layout; image: string | null }>(`${api}/layout`),
          read<Floor4Mapping>(`${api}/mapping`),
          read<Floor4Live>(`${api}/equipment`).catch((e) => {
            if (!controller.signal.aborted) console.warn("[test3d] 4th floor pop-up settings:", (e as Error)?.message);
            return NO_FLOOR4_LIVE;
          }),
          read<ElementSettingsView>(`${api}/elements`).catch((e) => {
            if (!controller.signal.aborted) console.warn("[test3d] element settings:", (e as Error)?.message);
            return null;
          }),
        ]);
        // With nothing mapped and no element in Image mode, IOsense is asked for nothing.
        const values = Object.keys(mapping).length || Object.values(elements?.settings ?? {}).some((s) => s.image) ? await read<Floor4Values>(`${api}/values?${new URLSearchParams({ start: String(period.startTime), end: String(period.endTime), rows: "period" })}`) : {};
        // A layout that did not change stays the same object, so the floor is not built again every minute.
        setF4((old) => ({ api, layout: old?.api === api && JSON.stringify(old.layout) === JSON.stringify(plan.layout) ? old.layout : plan.layout, image: plan.image, mapping, values, equipment, elements: elements ?? (old?.api === api ? old.elements : null) }));
        setF4Error("");
        return true;
      } catch (e) {
        // The floor stays as it was last read in full: never a part of the new configuration with a part of the old.
        if (!controller.signal.aborted) {
          console.error("[test3d] 4th floor:", (e as Error)?.message);
          setF4Error((e as Error)?.message || "Could not read the floor");
        }
        return false;
      } finally {
        busy = false;
        setReading((n) => n - 1);
        if (again && !controller.signal.aborted) void load();
      }
    };
    loadFloor4.current = load;
    void load();
    const timer = setInterval(load, REFRESH_MS);
    // A change saved on the main dashboard (in this tab or another) is read at once, not at the next timed read.
    const stop = onFloorChange(floor ?? LAYOUT_FLOOR, () => void load());
    return () => {
      controller.abort();
      clearInterval(timer);
      stop();
      loadFloor4.current = null;
      setF4Error("");
    };
  }, [live, four, floor, api, preset, startTime, endTime]);
  const f4Mapped = Object.keys(f4.mapping).length + Object.keys(f4.equipment.equipment).length;

  // What the Energy Meters show: the picked range's energy of each incomer, in place of the
  // "today" values of the main dashboard's source table. Until it is read, no value is shown.
  // The 4th floor's data in the shape of the 5th floor's: only elements that are mapped have a value.
  const blank = useMemo(() => floor4Data(data, Object.fromEntries(Object.entries(f4.values).filter(([id]) => f4.mapping[id])), f4.layout), [data, f4]);
  const view = useMemo(() => {
    if (four) return blank;
    const rows = data.energy.rows.map((r) => {
      const m = meterRows?.find((x) => x.devID === r.devID);
      return { ...r, ebKwh: m ? m.ebKwh : null, dgKwh: m ? m.dgKwh : null };
    });
    return { ...data, energy: { ...data.energy, rows } };
  }, [data, meterRows, four, blank]);
  /** What the cards of the open floor show: the live data, or the 4th floor's empty values. */
  const fd = four ? blank : data;
  const fLive = live && (!four || f4Mapped > 0);
  // The floor's 3D model, read from its own picture (floorModel.ts). One is shown while it is being corrected
  // (preview), else the published one; a draft that waits for its check is seen by who may edit the floor.
  const { view: readModel, keep: keepModel, reload: reloadModel } = useFloorModel(api, live && four && !guest, floor ?? LAYOUT_FLOOR);
  // Who may edit: as the server said with the model, and as this page's rights are now (they may be taken back while it is open).
  const mayEdit = mayOn(viewer, place.id, floor === LIVE_FLOOR ? "5" : (here.record?.id ?? "4"), "edit");
  const modelView = useMemo(() => (readModel?.mayEdit && !mayEdit ? { ...readModel, mayEdit: false } : readModel), [readModel, mayEdit]);
  const model = four ? (preview ?? modelView?.model ?? (modelView?.mayEdit && modelView.state !== "failed" ? modelView.draft : null) ?? null) : null;
  const tall = usePictureHeight(four && !model ? f4.image : null);
  const design = four ? f4.layout.design : undefined;
  // The ground of a floor with a picture of its own. The 4th floor stands on the building's plan while it shows its first-drawn one.
  const ground = useMemo(() => (four && (design || model || f4.image) ? groundOf(f4.layout, model, tall ?? undefined) : null), [four, design, model, f4.image, f4.layout, tall]);
  const tree = useMemo(() => (four ? (ground?.tree ?? floorTree(f4.layout)) : null), [four, ground, f4.layout]);
  // The 4th floor has zones, energy meters (EB and DG), AHU, CSU, VRV and Yoga air purifiers only:
  // no UPS and no water leak detection is listed, counted or drawn for it. A floor drawn from its design has
  // its dashboard's own cards, by their own titles.
  const systems = useMemo((): { id: SystemId; label: string }[] => (design && tree ? [...SYSTEMS.filter((s) => s.id === "overview" || s.id === "zones"), ...tree.cards.map((card) => ({ id: cardSystem(card.id), label: card.title }))] : four ? SYSTEMS.filter((s) => s.id !== "ups" && s.id !== "wld") : SYSTEMS), [design, tree, four]);
  const labelOf = (id: SystemId) => systems.find((s) => s.id === id)?.label ?? "";
  const items = useMemo(() => {
    if (!four) return buildItems(view, live, ups);
    if (design && ground) return buildDesignItems(f4.layout, f4.values, f4.mapping, f4.equipment, ground);
    return buildFloor4Items(f4.layout, f4.values, f4.mapping, f4.equipment, !ground, ground ?? undefined);
  }, [four, view, live, ups, f4, design, ground]);
  const widgets4 = useMemo(() => (four ? floor4Widgets(f4.layout) : []), [four, f4.layout]);
  const item = selected ? items.find((i) => i.key === selected) : undefined;
  const select = useCallback((key: string | null) => setSelected(key), []);
  // A visitor looks at the floor only: a click on a zone or a piece of equipment selects nothing.
  const ignore = useCallback(() => {}, []);
  const pick = (target: Item) => {
    setSelected(target.key);
    if (target.system !== system && system !== "overview") setSystem(target.system);
  };
  const reset = () => {
    setSelected(null);
    setSystem("overview");
    setResetTick((n) => n + 1);
  };

  /** The element of this thing with a pop-up of its own (Configure Pop-up), when it has one. */
  const customOf = (target: Item): string | undefined => (four ? target.elements?.find((id) => popupReady(f4.elements?.settings[id])) : undefined);
  const openDetails = (target: Item) => {
    // The 4th floor: a zone with a mapped reading opens its pop-up (readings and trend chart); nothing else has details.
    // The other things of the 4th floor open the same pop-ups as on the main dashboard's 4th-floor page: the 5th
    // floor's own pop-up for a unit with pop-up settings (and for a VRV unit or an energy meter), or else the
    // trend chart of its mapped reading. A thing with nothing mapped has nothing to open.
    if (four) {
      const id = target.ref;
      const own = customOf(target);
      const trend = (title: string, parts: [string, string, string][]) => setPopup({ type: "trend4", title, parts, start: parts.length === 1 ? elementTime(widgets4, f4.elements, parts[0][0], selection, Date.now())?.selection : undefined });
      // As on the dashboard, an element's configured pop-up (Configure Pop-up) comes first.
      if (own) setPopup({ type: "custom4", id: own });
      // As on the dashboard: the pop-ups of a zone and of a meter read devices and sensors, so with a cluster in place
      // of one, the trend of every mapped reading is opened.
      // So does a row of an energy table of a design: one meter with a reading for each column.
      else if (((target.kind === "zone" || target.kind === "meter") && target.elements?.some((e) => f4.mapping[e]?.mode === "cluster")) || (design && target.equip === "meter" && (target.elements?.length ?? 0) > 1)) {
        const all = [...(tree?.zones ?? []), ...(tree?.equipment ?? [])].flatMap((x) => x.parameters);
        trend(target.name, (target.elements ?? []).flatMap((e): [string, string, string][] => {
          const p = all.find((x) => x.id === e);
          return p ? [[p.id, target.elements!.length === 1 ? target.name : p.name, p.unit]] : [];
        }));
      }
      else if (target.kind === "zone") {
        if (target.mapped) setPopup({ type: "zone4", id: target.key.slice("zone:f4-".length) });
      } else if (!id || !target.mapped) return;
      else if (target.kind === "vrv") setPopup({ type: "vrv4", id });
      else if (target.kind === "ahu" && target.popup) setPopup({ type: "ahu4", id });
      else if (target.kind === "ahu") trend(target.name, [[id, design ? target.name : "Run status (1 ON, 0 OFF)", ""]]);
      // A card of readings (BTU, flow, water) and any other unit of a design: the trend of its mapped readings.
      else if (target.equip && target.equip !== "meter" && !(target.equip === "yoga" && target.popup)) trend(target.name, tree?.equipment.find((e) => e.id === id)?.parameters.map((p): [string, string, string] => [p.id, target.elements?.length === 1 ? target.name : p.name, p.unit]) ?? []);
      else if (target.kind === "meter") {
        // As for the 5th floor on this page, a meter's charts follow the page's time picker from the start.
        setEnergyPrefs((all) => {
          if (all[`f4:${id}`]) return all;
          const first = defaultEnergyPrefs(Date.now());
          return { ...all, [`f4:${id}`]: { ...first, charts: { eb: { ...first.charts.eb, linked: true }, dg: { ...first.charts.dg, linked: true } } } };
        });
        setPopup({ type: "meter4", id });
      } else if (target.kind === "yoga") {
        if (target.popup) {
          setYogaPrefs((all) => (all[`f4:${id}`] ? all : { ...all, [`f4:${id}`]: defaultYogaOffPrefs(Date.now()) }));
          setPopup({ type: "yoga4", id });
        } else trend(`YOGA · ${target.name}`, [[yogaWidget(id), "Total", ""]]);
      }
      return;
    }
    const id = target.key.slice(target.key.indexOf(":") + 1);
    if (target.kind === "zone" || target.kind === "room" || target.kind === "wld") {
      // A zone that was added to the plan and is not mapped yet has nothing to open.
      if (target.mapped !== false) setPopup({ type: "zone", id: id as CalloutId });
    }
    else if (target.kind === "vrv") setPopup({ type: "vrv", label: id });
    else if (target.kind === "ahu") setPopup({ type: "ahu", index: Number(id) });
    else if (target.kind === "meter") {
      // On this page a meter's charts follow the page's time picker from the start.
      setEnergyPrefs((all) => {
        if (all[id]) return all;
        const first = defaultEnergyPrefs(Date.now());
        return { ...all, [id]: { ...first, charts: { eb: { ...first.charts.eb, linked: true }, dg: { ...first.charts.dg, linked: true } } } };
      });
      setPopup({ type: "meter", devID: id });
    } else if (target.kind === "yoga") {
      const slug = yogaSlug(id.slice(0, id.lastIndexOf(":")));
      setYogaPrefs((all) => (all[slug] ? all : { ...all, [slug]: defaultYogaOffPrefs(Date.now()) }));
      setPopup({ type: "yoga", slug });
    }
  };

  const bySystem = (id: SystemId) => items.filter((i) => i.system === id);
  const listed = system === "overview" ? bySystem("zones") : bySystem(system);
  const alarms = items.filter((i) => i.tone === "bad" || i.tone === "warn");
  const upsAlarmLines = (four ? [] : UPS_UNITS).flatMap((u, i) => upsAlarms(ups[u.id]).map((a) => ({ key: `ups:${u.id}`, text: `${data.ups[i]?.label ?? u.label}: ${a.label}` })));
  const alarmLines = [
    ...alarms.filter((i) => i.kind !== "ups").map((i) => ({ key: i.key, text: `${i.name}: ${i.state}`, tone: i.tone })),
    ...upsAlarmLines.map((a) => ({ ...a, tone: "bad" as const })),
  ];
  const health = (["hvac", "vrv", "ups", "yoga"] as const).filter((id) => !four || id !== "ups").map((id) => {
    const group = bySystem(id);
    return { id, label: labelOf(id), total: group.length, on: group.filter((i) => i.state === "ON").length, off: group.filter((i) => i.state === "OFF").length, fault: group.filter((i) => i.tone === "bad").length };
  });
  /** The groups of the bottom panel: the cards of a design floor; else the five systems, without those the floor has none of. */
  const groups: SystemId[] = design && tree ? tree.cards.filter((card) => card.equipment.length).map((card) => cardSystem(card.id)) : (["hvac", "vrv", "yoga", "ups", "energy"] as const).filter((id) => !four || bySystem(id).length > 0);
  const upsKw = (four ? [] : UPS_UNITS).map((u) => ups[u.id]?.outputKw).filter((v): v is number => typeof v === "number");
  const c = fd.comparison;
  // The three headline values count up when their cards come on screen, then glide to each new reading.
  const daytime = useDayMode();
  const energyShown = useTween(onFloorLive ? c.currentKwh : null);
  // Energy card, daily rows: EB + DG together, today so far against the whole of yesterday.
  // Both come from the two existing "today" readings of the dashboard data; a missing one gives no total.
  const sumOf = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);
  const dayNow = sumOf(fd.energy.today.ebKwh.current, fd.energy.today.dgKwh.current);
  const dayBefore = sumOf(fd.energy.today.ebKwh.previous, fd.energy.today.dgKwh.previous);
  const dayChange = consumptionChange(dayNow, dayBefore);
  const dayText = !dayChange ? "--" : dayChange.direction === "same" ? "No change" : `${dayChange.direction === "up" ? "↑" : "↓"} ${fmt(dayChange.difference, "kWh")}${dayChange.percent === null ? "" : ` (${dayChange.percent.toFixed(2)} %)`}`;
  const peakShown = useTween(onFloorLive ? c.peakKw.current : null);
  const hvacShown = useTween(onFloorLive ? fd.hvac.totalKwh : null);
  const status = !fLive ? "No data" : loading ? "Loading" : "Live";

  const dot = (target: Item) => <i className="t3-dot" style={{ background: target.kind === "zone" ? target.color : TONE_COLOR[target.tone] }} />;
  /** One zone, room or piece of equipment to select: the same button in the left panel and in the zone bar. */
  const option = (i: Item) => (
    <button key={i.key} type="button" className="t3-li" aria-current={selected === i.key} data-testid={`t3-item-${i.key}`} data-tone={i.tone} onClick={() => pick(i)} title={i.name}>
      {dot(i)}
      <span>{shortName(i)}</span>
      {/* A zone or a room shows its readings only in its pop-up over the floor, after a click. */}
      {i.value && i.kind !== "zone" && i.kind !== "room" ? <b>{i.value}</b> : null}
      {i.state ? <small>{i.state}</small> : null}
    </button>
  );
  const yogaLocation = popup?.type === "yoga" ? data.yoga.find((l) => yogaSlug(l.label) === popup.slug) : undefined;
  const meterRow = popup?.type === "meter" ? data.energy.rows.find((r) => r.devID === popup.devID) : undefined;
  const vrvUnit = popup?.type === "vrv" ? data.vrv.find((u) => u.label === popup.label) : undefined;
  const ahuItem = popup?.type === "ahu" ? data.ahuCsu[popup.index] : undefined;

  const zone4 = popup?.type === "zone4" ? f4.layout.zones.find((z) => z.id === popup.id) : undefined;
  const area4 = popup?.type === "zone4" ? design?.areas.find((a) => a.id === popup.id) : undefined;
  const custom4 = popup?.type === "custom4" ? f4.elements?.settings[popup.id]?.popup : undefined;
  // The 4th floor's pop-ups, from the same layout, mapping and pop-up settings as its page of the main dashboard.
  const mapped4 = useMemo(() => Object.fromEntries(Object.entries(f4.values).filter(([id]) => f4.mapping[id])), [f4]);
  const vrv4Index = popup?.type === "vrv4" ? f4.layout.vrv.findIndex((u) => u.id === popup.id) : -1;
  const designItem = popup?.type === "vrv4" || popup?.type === "meter4" ? design?.sections.flatMap((s) => s.items).find((i) => i.id === popup.id) : undefined;
  const vrv4 = designItem && popup?.type === "vrv4" ? designVrvUnit(designItem.id, itemName(designItem), mapped4, f4.equipment.vrv) : vrv4Index >= 0 ? floor4VrvUnits(f4.layout, mapped4, f4.equipment.vrv)[vrv4Index] : undefined;
  const ahu4 = popup?.type === "ahu4" ? popupUnits(f4.layout).find((u) => u.id === popup.id && f4.equipment.equipment[u.id]) : undefined;
  const meter4 = popup?.type === "meter4" ? (designItem ?? f4.layout.energy.rows.find((r) => r.id === popup.id)) : undefined;
  const yoga4 = popup?.type === "yoga4" ? f4.equipment.yoga[popup.id] : undefined;
  const trend4: TrendLine[] =
    popup?.type === "trend4"
      ? popup.parts
          .filter(([id]) => f4.mapping[id])
          .map(([id, label, unit]) => {
            const reading = f4.values[id];
            const shown = reading?.unit || unit;
            return { id, label, unit: shown, now: reading && reading.value !== null ? `${fmt(reading.value, "", 2)}${shown ? ` ${shown}` : ""}` : "" };
          })
      : [];

  const infoCard = (item: Item) => (
    <section className="t3-info" data-testid="t3-info" data-key={item.key}>
      <div className="t3-info-top">
        <h3>{item.name}</h3>
        <button type="button" className="t3-btn" onClick={() => setSelected(null)} aria-label="Close">✕</button>
      </div>
      {item.state ? <span className="t3-chip" style={{ background: TONE_COLOR[item.tone] }}>{item.state}</span> : null}
      <div style={{ marginTop: 8 }}>
        {(four ? (item.info ?? []) : infoRows(item, view, ups)).map(([name, value]) => (
          <div key={name} className="t3-row"><span>{name}</span><b>{value}</b></div>
        ))}
      </div>
      {four ? (
        item.mapped || customOf(item) ? <button type="button" className="t3-open" data-testid="t3-open" onClick={() => openDetails(item)}>{item.kind === "yoga" && item.popup && !customOf(item) ? "Open OFF history" : "Open details and charts"}</button> : null
      ) : item.kind === "ups" ? (
        <button type="button" className="t3-open" data-testid="t3-open" onClick={() => setUpsOpen(item.key.slice(4))}>Open UPS dashboard</button>
      ) : (
        <button type="button" className="t3-open" data-testid="t3-open" onClick={() => openDetails(item)}>
          {item.kind === "yoga" ? "Open OFF history" : "Open details and charts"}
        </button>
      )}
    </section>
  );

  /** The card of a selected zone of a floor drawn from its layout: its readings and the equipment that stands in it. */
  const zoneCard = (zone: Item) => <ZoneCard zone={zone} equipment={items.filter((i) => i.kind !== "zone" && i.zone === zone.zone)} onItem={pick} onOpen={zone.mapped || customOf(zone) ? () => openDetails(zone) : undefined} onClose={() => setSelected(null)} />;

  return (
    <div className="t3" data-testid="t3-page" data-floor={floor ?? "overview"} data-security={(modeOn ?? security) ? "on" : "off"} data-location={place.id} data-access={user ? user.role : "none"} data-journey={journey.phase} data-daytime={daytime} data-moving={moving} data-live={live} data-system={system} data-selected={selected ?? ""} data-items={items.length} data-generated-at={data.generatedAt} data-plan-image={(four ? f4.image : view.plan?.image) ?? ""} data-model={!four || !modelView ? "" : model ? (preview ? "preview" : modelView.model ? `v${modelView.version}` : "draft") : modelView.state}>
      <div className="t3-canvas" data-testid="t3-canvas">
        {/* Without 3D graphics only the 3D view stops: the rest of the page stays. */}
        <SceneGuard>
          <Scene items={items} selected={selected} system={system} onSelect={guest ? ignore : select} onOpen={four && !f4Mapped ? undefined : (key) => { const target = items.find((i) => i.key === key); if (target) openDetails(target); }} resetTick={resetTick} floor={floor} ready={onFloorLive} onFloor={goTo} locked={locked} shut={shut} journey={journey} daytime={daytime} ground={ground} lines={modelView?.lines} planImage={(floor !== null && goneLevels.includes(floor) && floor !== LIVE_FLOOR ? (bare?.floor === floor ? bare.image : null) : four ? f4.image : view.plan?.image) ?? undefined} added={addedLevels} />
        </SceneGuard>
      </div>

      <header className="t3-bar">
        {pagesShut ? (
          <button type="button" className="t3-btn" data-testid="t3-back" onClick={refuse}>← Main dashboard</button>
        ) : mayOpenView(viewer, place.id, "dashboard") ? (
          <Link href={locationHref(place.id)} prefetch={false} className="t3-btn" data-testid="t3-back">← Main dashboard</Link>
        ) : (
          <Link href="/" prefetch={false} className="t3-btn" data-testid="t3-back">← All locations</Link>
        )}
        <div>
          <div className="t3-title">Building Management Dashboard{place.builtIn ? "" : ` · ${place.name}`}</div>
        </div>
        <label className="t3-btn">
          Floor:{" "}
          <select data-testid="t3-floor" value={floor ?? 0} disabled={moving || walking} onChange={(e) => goTo(Number(e.target.value) || null)} className="t3-select">
            <option value={0}>Building Overview</option>
            {listedLevels.map((n) => (
              <option key={n} value={n} disabled={guest && !mayOpen(n)}>Floor {n}</option>
            ))}
          </select>
        </label>
        {floor !== null ? (
          <button type="button" className="t3-btn t3-btn-strong" disabled={moving} onClick={() => goTo(null)} data-testid="t3-overview">⌂ Back to Building Overview</button>
        ) : null}
        {monitored && !guest ? (
          <div className="t3-picker t3-dark">
            <TimePicker selection={selection} loading={loading} onChange={setSelection} idPrefix="t3-time" enabled={picker.enabled} />
          </div>
        ) : null}
        <button
          type="button"
          className="t3-btn t3-refresh"
          title="Refresh Dashboard"
          aria-label="Refresh Dashboard"
          aria-busy={reading > 0}
          aria-disabled={noData ? false : !live || reading > 0}
          data-state={reading > 0 ? "busy" : refreshed ? "done" : "idle"}
          data-testid="t3-refresh"
          onClick={onRefreshClick}
        >
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {refreshed && reading === 0 ? <path d="M4.5 10.5 8.5 14.5 15.5 6" /> : <path d="M16.5 10a6.5 6.5 0 1 1-1.9-4.6M16.5 3.5v3.2h-3.2" />}
          </svg>
        </button>
        <span className="t3-live" data-live={live} data-testid="t3-live">
          <i />
          {guest ? "Visitor access: no monitoring data" : locked ? "Live data: Not accessible" : four && !f4Mapped ? `Floor ${floor}: no data mapped yet` : live ? `Live · ${new Date(data.generatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}` : "Not signed in: no values"}
        </span>
        {/* Security Mode as set on the server. A display only: it takes no click and no key, and nothing in the browser can change the setting. */}
        <span
          className="t3-sec"
          role="switch"
          aria-checked={security}
          aria-disabled="true"
          aria-label={`Security Mode: ${security ? "ON" : "OFF"}`}
          data-state={security ? "on" : "off"}
          data-testid="t3-security"
        >
          <b>SECURITY</b>
          <i aria-hidden="true"><i /></i>
          <span data-testid="t3-security-text">{security ? "ON – Security Mode Enabled" : "OFF – Security Mode Disabled"}</span>
        </span>
        {security && user ? (
          <>
            <span className="t3-user" data-testid="t3-user">{user.displayName} · {ROLE_LABEL[user.role]}</span>
            <button type="button" className="t3-btn" data-testid="t3-logout" disabled={walking} onClick={logOut}>Log out</button>
          </>
        ) : security ? (
          // Opens the choice of role. Choosing a role opens nothing: only the password check at reception does, on the server.
          <button type="button" className="t3-btn t3-btn-strong" data-testid="t3-login" disabled={journey.phase !== "idle"} onClick={journey.openRoles}>Login</button>
        ) : (
          <span className="t3-login-off" tabIndex={0} aria-describedby="t3-login-tip" data-testid="t3-login-wrap">
            <button type="button" className="t3-btn" disabled data-testid="t3-login">Login</button>
            <span role="tooltip" id="t3-login-tip" data-testid="t3-login-tip">{LOGIN_DISABLED_MESSAGE}</span>
          </span>
        )}
        <button type="button" className="t3-btn" onClick={reset} data-testid="t3-reset">⟲ Reset view</button>
      </header>
      {error ? <p role="status" className="t3-error" data-testid="t3-error">Live refresh failed: {error}. Showing the last values received.</p> : null}
      {!error && four && f4Error ? <p role="status" className="t3-error" data-testid="t3-f4-error">Floor {floor} could not be read again: {f4Error}. Showing the last configuration and values received.</p> : null}
      {restricted ? <p role="alert" className="t3-restricted" data-testid="t3-restricted">{RESTRICTED_MESSAGE}</p> : null}

      {walking ? null : onFloorLive ? (
      <aside className="t3-panel t3-left">
        <div className="t3-h"><span>Systems</span></div>
        {systems.map((s) => (
          <button
            key={s.id}
            type="button"
            className="t3-li"
            aria-pressed={system === s.id}
            data-testid={`t3-system-${s.id}`}
            onClick={() => {
              setSystem(s.id);
              setSelected(null);
            }}
          >
            <span>{s.label}</span>
            {s.id !== "overview" ? <small>{bySystem(s.id).length}</small> : null}
          </button>
        ))}
        {/* Here and not in the top bar: on most screens the bar has no room left for one more button. */}
        {four && live && modelView?.mayEdit ? (
          <button type="button" className="t3-btn t3-btn-strong t3-edit-model" data-testid="t3-edit-model" aria-haspopup="dialog" disabled={editing} onClick={() => { setSelected(null); setEditing(true); }}>Edit 3D model</button>
        ) : null}
        {/* Floor Overview: its zone options are above the floor layout, not in this panel. */}
        {system === "overview" ? null : (
          <>
            <div className="t3-h"><span>{labelOf(system)}</span><span>{fLive ? "Live" : ""}</span></div>
            {listed.map(option)}
          </>
        )}
      </aside>
      ) : (
      <aside className="t3-panel t3-left" data-testid="t3-floors">
        <div className="t3-h"><span>Building · {FLOORS.length} {FLOORS.length === 1 ? "floor" : "floors"}</span></div>
        {[...listedLevels].reverse().map((n) => (
          <button key={n} type="button" className="t3-li" aria-current={floor === n} disabled={moving} data-testid={`t3-floor-${n}`} onClick={() => goTo(n)}>
            <i className="t3-dot" style={{ background: !mayOpen(n) ? "#8A96A3" : floorKind(n, addedLevels.includes(n), goneLevels.includes(n)).color }} />
            <span>Floor {n}</span>
            <small>{!mayOpen(n) ? "Restricted" : guest ? "Visitor access" : floorKind(n, addedLevels.includes(n), goneLevels.includes(n)).text}</small>
          </button>
        ))}
        <p className="t3-sub" style={{ whiteSpace: "normal", marginTop: 12 }}>{guest ? "Visitor access: Floor 5 only." : locked ? "Security Mode is ON: the building overview only. Floor monitoring is restricted." : "Click a floor on the building, in this list, or in the Floor box at the top."}</p>
      </aside>
      )}

      {onFloorLive && !walking && system === "overview" ? (
        <div className="t3-top">
          <nav className="t3-zones" aria-label="Zones and rooms" data-testid="t3-zones">
            {listed.map(option)}
          </nav>
          {/* Floor Overview: a zone or a room has no card here; a press on its pop-up over the floor opens its details. */}
          {item && item.kind !== "zone" && item.kind !== "room" ? infoCard(item) : null}
          {four && item?.kind === "zone" ? zoneCard(item) : null}
          {four && modelView && !editing ? <ModelNotice view={modelView} floor={here.name} onEdit={() => setEditing(true)} /> : null}
        </div>
      ) : item && onFloorLive ? (four && item.kind === "zone" ? zoneCard(item) : infoCard(item)) : null}

      {onFloorLive && known4 && design && tree ? (
        <aside className="t3-panel t3-right" data-testid="t3-design-cards">
          <DesignCards tree={tree} items={items} values={f4.values} mapping={f4.mapping} loading={loading} live={live} selected={selected} onSystem={(id) => { setSystem(id); setSelected(null); }} onItem={(i) => setSelected(i.key)} />
          {alarmLines.length ? (
            <>
              <div className="t3-h"><span>Active alarms</span><span>{alarmLines.length}</span></div>
              <div data-testid="t3-alarms" data-count={alarmLines.length}>
                {alarmLines.map((a, n) => (
                  <button key={`${a.key}-${n}`} type="button" className="t3-li" onClick={() => setSelected(a.key)}>
                    <i className="t3-dot" style={{ background: TONE_COLOR[a.tone] }} />
                    <span>{a.text}</span>
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </aside>
      ) : onFloorLive && known4 ? (
      <aside className="t3-panel t3-right">
        <button type="button" className="t3-card" data-testid="t3-card-energy" onClick={() => { setSystem("energy"); setSelected(null); }}>
          <div className="t3-card-top"><span>Overall Energy Monitoring</span><span className="t3-card-status" data-state={status}>{status}</span></div>
          <div className="t3-card-value">{loading ? "--" : fmt(energyShown, "", 2)} <small>kWh</small></div>
          <div className="t3-sub">{loading ? "" : changeText(c.currentKwh, c.previousKwh, c.previousLabel)}</div>
          <div className="t3-card-rows">
            <span>Today&apos;s EB (Grid)</span><b data-testid="t3-day-eb">{fmt(fd.energy.today.ebKwh.current, "kWh")}</b>
            <span>Today&apos;s DG (Generator)</span><b data-testid="t3-day-dg">{fmt(fd.energy.today.dgKwh.current, "kWh")}</b>
            <span>Today&apos;s EB + DG</span><b data-testid="t3-day-today">{fmt(dayNow, "kWh")}</b>
            <span data-testid="t3-day-yesterday">Yesterday: {fmt(dayBefore, "kWh")}</span><b data-testid="t3-day-change" title={dayChange ? `${fmt(dayChange.difference, "kWh")} ${dayChange.direction === "up" ? "more" : dayChange.direction === "down" ? "less" : "difference"} than the whole of yesterday` : undefined}>{dayText}</b>
          </div>
        </button>
        <button type="button" className="t3-card" data-testid="t3-card-electrical" onClick={() => { setSystem(four ? "energy" : "ups"); setSelected(null); }}>
          <div className="t3-card-top"><span>Building Electrical Monitoring</span><span className="t3-card-status" data-state={status}>{status}</span></div>
          <div className="t3-card-value">{loading ? "--" : fmt(peakShown, "", 2)} <small>kW peak demand</small></div>
          <div className="t3-sub">{loading ? "" : changeText(c.peakKw.current, c.peakKw.previous, c.previousLabel)}</div>
          {four ? null : (
            <div className="t3-card-rows">
              <span>UPS output power (sum)</span><b>{upsKw.length ? fmt(upsKw.reduce((a, b) => a + b, 0), "kW") : "--"}</b>
              <span>UPS ON</span><b>{fLive ? `${fd.ups.filter((u) => u.status === "on").length} of ${fd.ups.length}` : "--"}</b>
            </div>
          )}
        </button>
        <button type="button" className="t3-card" data-testid="t3-card-hvac" onClick={() => { setSystem("hvac"); setSelected(null); }}>
          <div className="t3-card-top"><span>HVAC / Utility Monitoring</span><span className="t3-card-status" data-state={status}>{status}</span></div>
          <div className="t3-card-value">{loading ? "--" : fmt(hvacShown, "", 1)} <small>kWh HVAC</small></div>
          <div className="t3-card-rows">
            <span>Average temperature</span><b>{fmt(c.temperatureC.current, "°C", 2)}</b>
            {fd.hvac.meters.map((m) => (
              <span key={m.label} style={{ display: "contents" }}><span>{m.label}</span><b>{fmt(m.value, m.unit)}</b></span>
            ))}
          </div>
        </button>

        {view.energy.rows.length ? <div className="t3-h"><span>Energy by incomer</span><span>kWh</span></div> : null}
        {view.energy.rows.map((r) => (
          <div key={r.devID || r.label} className="t3-row" data-testid={`t3-meter-${r.devID || r.label}`} data-value={r.ebKwh ?? ""}><span>{r.label.replace(/\s*\(.*\)$/, "")}</span><b>{loading ? "--" : fmt(r.ebKwh)}</b></div>
        ))}

        <div className="t3-h"><span>Active alarms</span><span>{fLive ? alarmLines.length : ""}</span></div>
        <div data-testid="t3-alarms" data-count={alarmLines.length}>
          {!fLive ? <div className="t3-row"><span>No values</span></div> : alarmLines.length === 0 ? <div className="t3-row"><span>No active alarm in the readings received</span></div> : null}
          {alarmLines.map((a, n) => (
            <button key={`${a.key}-${n}`} type="button" className="t3-li" onClick={() => setSelected(a.key)}>
              <i className="t3-dot" style={{ background: TONE_COLOR[a.tone] }} />
              <span>{a.text}</span>
            </button>
          ))}
        </div>

        {health.some((h) => !four || h.total > 0) ? <div className="t3-h"><span>Equipment health</span><span>ON · OFF · Fault</span></div> : null}
        {health.filter((h) => !four || h.total > 0).map((h) => (
          <div key={h.id} className="t3-row" data-testid={`t3-health-${h.id}`}>
            <span>{h.label} ({h.total})</span>
            <b>{fLive ? `${h.on} · ${h.off} · ${h.fault}` : "--"}</b>
          </div>
        ))}
      </aside>

      ) : null}

      {onFloorLive && known4 && groups.length ? (
      <>
      <section className="t3-panel t3-bottom" data-testid="t3-bottom">
        {groups.map((id) => (
          <div key={id} className="t3-group" style={{ flex: id === "yoga" ? 1.5 : 1 }}>
            <div className="t3-group-title" title={labelOf(id)}>{labelOf(id)}</div>
            <div className="t3-chips">
              {bySystem(id).map((i) => (
                <button key={i.key} type="button" className="t3-eq" aria-pressed={selected === i.key} title={`${i.name}${i.state ? `: ${i.state}` : ""}`} data-testid={`t3-chip-${i.key}`} onClick={() => setSelected(i.key)}>
                  <i className="t3-dot" style={{ background: selected === i.key ? SELECTED_COLOR : TONE_COLOR[i.tone] }} />
                  <span>{shortName(i)}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>
      </>
      ) : null}

      {floor === null && !moving && !walking ? <p className="t3-hint" style={{ bottom: 24 }}>{locked ? "Building overview" : "Click a floor to open it"} · drag to turn the building · scroll to zoom</p> : null}
      {floor === LIVE_FLOOR && guest ? (
        <div className="t3-banner t3-banner-visitor" role="status" data-testid="t3-banner">
          <b>FLOOR 5 – VISITOR ACCESS</b>
          <span>{user?.host ? `You are here to meet ${user.host}. ` : ""}Monitoring information is not shown to visitors.</span>
        </div>
      ) : null}
      {monitored && moving && !guest ? (
        <div className="t3-loading" role="status" data-testid="t3-loading"><i />Loading Floor {floor} Monitoring...</div>
      ) : null}
      {floor === RECEPTION_FLOOR ? (
        <div className="t3-banner t3-banner-reception" role="status" data-testid="t3-banner">
          <b>FLOOR {floor} – RECEPTION</b>
          <span>Reception desk, visitor waiting area and security desk.</span>
        </div>
      ) : floor !== null && !monitored ? (
        <div className="t3-banner" role="status" data-testid="t3-banner">
          <b>FLOOR {floor} – {goneLevels.includes(floor) ? "NO DASHBOARD" : "UNDER DEVELOPMENT"}</b>
          <span>{goneLevels.includes(floor) ? "The dashboard of this floor was deleted on the main dashboard. Its monitoring returns when a new dashboard is created there." : "Construction and infrastructure development in progress."}</span>
        </div>
      ) : null}

      {/* The same pop-ups as the main dashboard. */}
      <div className="t3-dark" style={{ position: "relative", zIndex: 100 }}>
        {/* The pop-ups of a layout floor read through the open floor's own address. */}
        <LocationProvider location={place} locations={[place]} viewer={viewer}>
        <FloorProvider value={here}>
        {popup?.type === "zone" ? <ZoneDetail key={popup.id} zone={popup.id} config={view.zoneDetails?.[popup.id]} live={live} onClose={closePopup} /> : null}
        {zone4 ? <ZoneDetail key={`f4-${zone4.id}`} zone={zone4.id} config={floor4ZoneConfig(zone4, f4.mapping, f4.values)} source={`${api}/zone-trend`} live={live} onClose={closePopup} /> : null}
        {area4 ? <ZoneDetail key={`f4-${area4.id}`} zone={area4.id as CalloutId} config={designAreaZoneConfig(area4, f4.mapping, f4.values)} source={`${api}/zone-trend`} live={live} onClose={closePopup} /> : null}
        {popup?.type === "custom4" && custom4?.image ? <ElementPopupView key={popup.id} element={{ id: popup.id, name: widgets4.find((w) => w.id === popup.id)?.name ?? popup.id }} popup={custom4} selection={selection} live={live} onClose={closePopup} /> : null}
        {vrvUnit ? <UnitDetail unit={vrvUnit} live={live} readOnly={!mayEdit} onClose={closePopup} /> : null}
        {/* The 4th floor: the same pop-ups as its page of the main dashboard, reading through the 4th floor's own API. */}
        {popup?.type === "vrv4" && vrv4 ? <UnitDetail key={`f4-${popup.id}`} unit={vrv4} live={live} readOnly={!mayEdit} onClose={closePopup} /> : null}
        {popup?.type === "ahu4" && ahu4 ? (
          <AhuDetail key={`f4-${ahu4.id}`} title={ahu4.label} place={here.name} item={{ label: ahu4.label, state: null, tone: "neutral" }} run={f4.equipment.runs[ahu4.id]} live={live} trendApi={`${api}/ahu-trend`} unitId={ahu4.id} onClose={closePopup} />
        ) : null}
        {popup?.type === "meter4" && meter4 && energyPrefs[`f4:${popup.id}`] ? (
          <EnergyDetail
            key={`f4-${popup.id}`}
            label={meter4.label}
            devID={popup.id}
            api={`${api}/energy-trend`}
            // A feed with no meter mapped has nothing to read.
            live={live && f4.mapping[designItem ? popup.id : rowWidget(popup.id, energyPrefs[`f4:${popup.id}`].source)]?.mode === "sensor"}
            // A design's meter reads the one sensor mapped to it.
            feed={designItem ? "Energy Consumption" : undefined}
            prefs={energyPrefs[`f4:${popup.id}`]}
            onPrefs={(next) => setEnergyPrefs((all) => ({ ...all, [`f4:${popup.id}`]: next }))}
            global={selection}
            onClose={closePopup}
          />
        ) : null}
        {popup?.type === "yoga4" && yoga4 && yogaPrefs[`f4:${popup.id}`] ? (
          <YogaOffHistory key={`f4-${popup.id}`} label={yoga4.label} slug={yogaSlug(yoga4.label)} devID={yoga4.devID} purifiers={yoga4.purifiers} live={live} prefs={yogaPrefs[`f4:${popup.id}`]} onPrefs={(next) => setYogaPrefs((all) => ({ ...all, [`f4:${popup.id}`]: next }))} onClose={closePopup} api={`${api}/yoga-off-history`} />
        ) : null}
        {popup?.type === "trend4" ? <Floor4TrendDetail key={popup.parts.map((p) => p[0]).join(",")} title={popup.title} lines={trend4} live={live} start={popup.start} onClose={closePopup} /> : null}
        {popup?.type === "ahu" && ahuItem ? (
          <AhuDetail key={ahuItem.label} title={AHU_POPUP[ahuItem.label]?.title ?? ahuItem.label} place={AHU_POPUP[ahuItem.origin ?? ahuItem.label]?.place ?? ""} item={ahuItem} run={data.runStatus[popup.index]} live={live} onClose={closePopup} />
        ) : null}
        {popup?.type === "meter" && meterRow && energyPrefs[popup.devID] ? (
          <EnergyDetail key={popup.devID} label={meterRow.label} devID={popup.devID} live={live} prefs={energyPrefs[popup.devID]} onPrefs={(next) => setEnergyPrefs((all) => ({ ...all, [popup.devID]: next }))} global={selection} onClose={closePopup} />
        ) : null}
        {popup?.type === "yoga" && yogaLocation && yogaPrefs[popup.slug] ? (
          <YogaOffHistory key={popup.slug} label={yogaLocation.label} slug={popup.slug} devID={yogaLocation.devID} purifiers={yogaLocation.purifiers} live={live} prefs={yogaPrefs[popup.slug]} onPrefs={(next) => setYogaPrefs((all) => ({ ...all, [popup.slug]: next }))} onClose={closePopup} />
        ) : null}
        {editing && four && modelView?.mayEdit ? <ModelEditor key={api} api={api} floor={floor ?? LAYOUT_FLOOR} layout={f4.layout} mapping={f4.mapping} image={f4.image} view={modelView} onView={keepModel} onPreview={setPreview} onFloorSaved={() => { reloadModel(); void loadFloor4.current?.(); }} onClose={closeEditor} /> : null}
        </FloorProvider>
        </LocationProvider>
      </div>
      <JourneyUI journey={journey} />
      {upsOpen ? <UpsOverlay open={upsOpen} details={ups} live={live} onOpen={setUpsOpen} onClose={closeUps} /> : null}
    </div>
  );
}
