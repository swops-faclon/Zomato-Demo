/**
 * The 4th floor of the main dashboard.
 *
 * FLOOR4_LAYOUT is the one description of what is on the floor's page: the page is drawn from
 * it, and the EDIT table lists its elements from it (floor4Widgets). An element added to, taken
 * from or renamed in this layout is added to, taken from or renamed in both, with no other change.
 * Every element has a stable id; its device/sensor or cluster mapping is saved under that id
 * (floor4Mapping.ts), never under its name. No device, sensor or cluster ID is written here.
 */
import type { CalloutData, CalloutId, DashboardData } from "./types";
import type { IconName } from "@/components/dashboard/icons";

/** How a cluster is read for a data card: energy used, or the average of its members; and over which time. */
export interface ClusterRead {
  read: "consumption" | "average";
  /** period: the page's time picker. today: 00:00 to now. month: the running calendar month. */
  range: "period" | "today" | "month";
}

export type WidgetType = "Card" | "Widget" | "Table row" | "Status";

/** One data-driven element of the page, as the EDIT table lists it. */
export interface Floor4Widget {
  id: string;
  name: string;
  type: WidgetType;
  /** Present on a data card: it can be mapped to a cluster in place of a device and sensor. */
  cluster?: ClusterRead;
}

const ENERGY: ClusterRead = { read: "consumption", range: "period" };
const TODAY: ClusterRead = { read: "consumption", range: "today" };

export const FLOOR4_LAYOUT = {
  number: 4,
  name: "4th Floor",
  /** The headline tiles. */
  kpis: [
    { id: "kpi-consumption", title: "Total Consumption", unit: "kWh", cluster: ENERGY, icon: "kpiBolt" as IconName, iconColor: "#3F4D66", glow: "rgba(47, 110, 229, 0.42)" },
    { id: "kpi-demand", title: "Peak Demand", unit: "kW", cluster: { read: "average", range: "period" } as ClusterRead, icon: "kpiPulse" as IconName, iconColor: "#513F66", glow: "rgba(198, 81, 251, 0.42)" },
    { id: "kpi-temperature", title: "Average Temperature", unit: "°C", cluster: { read: "average", range: "period" } as ClusterRead, icon: "kpiTemp" as IconName, iconColor: "#3F6657", glow: "rgba(81, 251, 175, 0.42)" },
  ],
  /** The zones of the plan; each has a temperature and a humidity reading. */
  zones: [
    { id: "zoneA" as CalloutId, title: "Zone A" },
    { id: "zoneB" as CalloutId, title: "Zone B" },
    { id: "zoneC" as CalloutId, title: "Zone C" },
    { id: "zoneD" as CalloutId, title: "Zone D" },
    { id: "zoneE" as CalloutId, title: "Zone E" },
    { id: "zoneF" as CalloutId, title: "Zone F" },
  ],
  energy: {
    title: "Total Energy Consumption",
    total: { id: "energy-total", label: "Total", cluster: { read: "consumption", range: "month" } as ClusterRead },
    ebToday: { id: "energy-eb-today", label: "Today’s EB (Grid)", cluster: TODAY },
    dgToday: { id: "energy-dg-today", label: "Today’s DG (Generator)", cluster: TODAY },
    rows: [
      { id: "energy-row-sdb-s1", label: "SDB S-1 (Incomer No.1)" },
      { id: "energy-row-sdb-s2", label: "SDB S-2 (Incomer No.2)" },
    ],
  },
  hvac: {
    title: "Total HVAC Consumption",
    total: { id: "hvac-total", label: "Total", cluster: TODAY },
    meters: [
      { id: "hvac-btu-1", label: "BTU 1", cluster: TODAY },
      { id: "hvac-btu-2", label: "BTU 2", cluster: TODAY },
      { id: "hvac-btu-3", label: "BTU 3", cluster: TODAY },
    ],
  },
  ahuCsu: [
    { id: "ahu-st1", label: "AHU(ST1)" },
    { id: "ahu-st3", label: "AHU(ST3)" },
    { id: "csu-cafeteria", label: "Cafeteria Csu" },
  ],
  vrv: [
    { id: "vrv-meeting-room-12", label: "Meeting Room-12" },
    { id: "vrv-board-room-1", label: "Board Room Unit 1" },
    { id: "vrv-board-room-2", label: "Board Room Unit 2" },
    { id: "vrv-board-room-3", label: "Board Room Unit 3" },
  ],
  yoga: [
    { id: "yoga-st1", label: "ST1 Location" },
    { id: "yoga-st3", label: "ST3 Location" },
  ],
};

/** Ids of the readings of an element that has more than one. */
export const zoneWidget = (zone: string, reading: "temperature" | "humidity") => `zone-${zone}-${reading}`;
export const rowWidget = (row: string, feed: "eb" | "dg") => `${row}-${feed}`;
export const vrvWidget = (unit: string, reading: "temperature" | "error") => `${unit}-${reading}`;
export const yogaWidget = (location: string) => `${location}-total`;

/** Every data-driven element of the 4th-floor page, read from its layout, in the order of the page. */
export function floor4Widgets(layout = FLOOR4_LAYOUT): Floor4Widget[] {
  const { energy, hvac } = layout;
  return [
    ...layout.kpis.map((k): Floor4Widget => ({ id: k.id, name: k.title, type: "Card", cluster: k.cluster })),
    ...layout.zones.flatMap((z): Floor4Widget[] => [
      { id: zoneWidget(z.id, "temperature"), name: `${z.title} · Temperature`, type: "Widget" },
      { id: zoneWidget(z.id, "humidity"), name: `${z.title} · Humidity`, type: "Widget" },
    ]),
    { id: energy.total.id, name: `${energy.title} · ${energy.total.label}`, type: "Card", cluster: energy.total.cluster },
    { id: energy.ebToday.id, name: energy.ebToday.label, type: "Card", cluster: energy.ebToday.cluster },
    { id: energy.dgToday.id, name: energy.dgToday.label, type: "Card", cluster: energy.dgToday.cluster },
    ...energy.rows.flatMap((r): Floor4Widget[] => [
      { id: rowWidget(r.id, "eb"), name: `${r.label} · EB (kWh)`, type: "Table row" },
      { id: rowWidget(r.id, "dg"), name: `${r.label} · DG (kWh)`, type: "Table row" },
    ]),
    { id: hvac.total.id, name: `${hvac.title} · ${hvac.total.label}`, type: "Card", cluster: hvac.total.cluster },
    ...hvac.meters.map((m): Floor4Widget => ({ id: m.id, name: m.label, type: "Card", cluster: m.cluster })),
    ...layout.ahuCsu.map((u): Floor4Widget => ({ id: u.id, name: u.label, type: "Status" })),
    ...layout.vrv.flatMap((u): Floor4Widget[] => [
      { id: vrvWidget(u.id, "temperature"), name: `${u.label} · Room Temperature`, type: "Widget" },
      { id: vrvWidget(u.id, "error"), name: `${u.label} · Error`, type: "Widget" },
    ]),
    ...layout.yoga.map((l): Floor4Widget => ({ id: yogaWidget(l.id), name: `${l.label} · Total`, type: "Widget" })),
  ];
}

/** What an element is mapped to: one device and sensor, or (a data card only) one cluster. */
export type Floor4Source = { mode: "sensor"; devID: string; sensor: string } | { mode: "cluster"; clusterID: string };
export type Floor4Mapping = Record<string, Floor4Source>;

/** The live value of a mapped element. */
export interface Floor4Value {
  value: number | null;
  unit: string;
  /** ISO time of a sensor's reading; null for a cluster or when there is no reading. */
  time: string | null;
}
export type Floor4Values = Record<string, Floor4Value>;

/** The names of the layout, as the 3D page lists them. */
export const FLOOR4 = {
  number: FLOOR4_LAYOUT.number,
  name: FLOOR4_LAYOUT.name,
  zones: FLOOR4_LAYOUT.zones.map((z) => z.id),
  energyRows: FLOOR4_LAYOUT.energy.rows.map((r) => r.label),
  btuMeters: FLOOR4_LAYOUT.hvac.meters.map((m) => m.label),
  ahuCsu: FLOOR4_LAYOUT.ahuCsu.map((u) => u.label),
  vrv: FLOOR4_LAYOUT.vrv.map((u) => u.label),
  yoga: FLOOR4_LAYOUT.yoga.map((l) => l.label),
};

/** Said on the page while nothing of the 4th floor is mapped. */
export const FLOOR4_NOTE = "4th Floor: the cluster and device mapping is pending, so no values are shown.";

const NO_READING = { value: null, unit: "", time: null };

/**
 * The 4th floor's data in the shape of the 5th floor's, with the values of its mapped elements
 * (none given: every value empty). `base` gives only the time range and the name of the earlier range.
 */
export function floor4Data(base: DashboardData, values: Floor4Values = {}): DashboardData {
  const v = (id: string) => values[id]?.value ?? null;
  const reading = (id: string, unit: string) => (values[id] ? { value: values[id].value, unit: values[id].unit || unit, time: values[id].time } : { ...NO_READING, unit });
  const { energy, hvac } = FLOOR4_LAYOUT;
  const none = { current: null, previous: null };
  return {
    generatedAt: base.generatedAt,
    period: base.period,
    comparison: { ...base.comparison, currentKwh: v("kpi-consumption"), previousKwh: null, peakKw: { current: v("kpi-demand"), previous: null }, temperatureC: { current: v("kpi-temperature"), previous: null } },
    kpis: { totalConsumptionKwh: v("kpi-consumption"), demandKw: v("kpi-demand"), averageTemperature: v("kpi-temperature") },
    callouts: Object.fromEntries(
      FLOOR4_LAYOUT.zones.map((z): [string, CalloutData] => [z.id, { temperature: reading(zoneWidget(z.id, "temperature"), "°C"), humidity: reading(zoneWidget(z.id, "humidity"), "%") }]),
    ) as Record<CalloutId, CalloutData>,
    energy: {
      totalKwh: v(energy.total.id),
      today: { ebKwh: { ...none, current: v(energy.ebToday.id) }, dgKwh: { ...none, current: v(energy.dgToday.id) } },
      ebKwh: null,
      dgKwh: null,
      rows: energy.rows.map((r) => ({ label: r.label, devID: "", ebKwh: v(rowWidget(r.id, "eb")), dgKwh: v(rowWidget(r.id, "dg")) })),
    },
    hvac: { totalKwh: v(hvac.total.id), meters: hvac.meters.map((m) => ({ label: m.label, value: v(m.id), unit: "kWh" })) },
    vrv: [],
    yoga: [],
    ahuCsu: [],
    runStatus: [],
    ups: [],
  };
}
