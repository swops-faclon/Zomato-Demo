/**
 * The 4th floor of the main dashboard.
 *
 * A layout is the one description of what is on the floor's page: the page is drawn from it, and
 * the EDIT table lists its elements from it (floor4Widgets). An element added to, taken from or
 * renamed in the layout is added to, taken from or renamed in both, with no other change.
 * FLOOR4_LAYOUT is the layout as first drawn; EDIT LAYOUT saves an organisation's own lists of
 * elements (Floor4Custom, floor4Layout.ts), and applyFloor4Custom makes its layout from them.
 * Every element has a stable id; its device/sensor or cluster mapping is saved under that id
 * (floor4Mapping.ts), never under its name. No device, sensor or cluster ID is written here.
 */
import type { CalloutData, CalloutId, DashboardData } from "./types";
import type { IconName } from "@/components/dashboard/icons";
import { CARDS_GROUP, designWidgets, ZONES_GROUP, type FloorDesign } from "./design";

/** How a cluster is read for a data card: energy used, or the average of its members; and over which time. */
export interface ClusterRead {
  read: "consumption" | "average";
  /** period: the page's time picker. today: 00:00 to now. */
  range: "period" | "today";
}

export type WidgetType = "Card" | "Widget" | "Table row" | "Status";

/** One data-driven element of the page, as the EDIT table lists it. */
export interface Floor4Widget {
  id: string;
  name: string;
  /** What EDIT lists it under: the card it is on, "Cards" for a card that is one figure, "Zones" for the plan. */
  group: string;
  /** Its name under that heading: `name` without the heading's own words. */
  short: string;
  type: WidgetType;
  /** Present on a data card: how it reads a cluster that is saved with no Cluster Operator of its own. */
  cluster?: ClusterRead;
  /** A meter of a design's energy card: mapped to a device and sensor, it shows the energy used over the page's time range. */
  periodEnergy?: true;
}

/** A zone of the floor plan: its box at x, y of the drawing and the corner points of its boundary (none: no boundary). */
export interface Floor4Zone {
  id: string;
  title: string;
  color: string;
  /** The first-drawn zones only: the colour of the boundary as the picture draws it. */
  areaColor?: string;
  x: number;
  y: number;
  area: [number, number][];
}

/** Corner points of a boundary written as a path of M, L, H, V and Z commands (as the first drawing's are). */
function corners(d: string): [number, number][] {
  const points: [number, number][] = [];
  let x = 0;
  let y = 0;
  for (const [, cmd, rest] of d.matchAll(/([MLHVZ])([^MLHVZ]*)/g)) {
    const n = rest.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (cmd === "M" || cmd === "L") for (let i = 0; i + 1 < n.length; i += 2) points.push([(x = n[i]), (y = n[i + 1])]);
    else if (cmd === "H") for (const v of n) points.push([(x = v), y]);
    else if (cmd === "V") for (const v of n) points.push([x, (y = v)]);
  }
  const [first, last] = [points[0], points[points.length - 1]];
  if (points.length > 1 && first[0] === last[0] && first[1] === last[1]) points.pop();
  return points;
}

const zone = (id: CalloutId, title: string, color: string, x: number, y: number, areaColor: string, d: string): Floor4Zone & { id: CalloutId } => ({ id, title, color, areaColor, x, y, area: corners(d) });

const ENERGY: ClusterRead = { read: "consumption", range: "period" };
const TODAY: ClusterRead = { read: "consumption", range: "today" };

/** Where a piece of equipment stands on the floor plan (the drawing's own units), and the zone it is in (none: not in a zone). */
export interface Floor4Place {
  x: number;
  y: number;
  zone?: string;
}
/** Equipment of the floor that has no card on the dashboard (a DG set, a panel, a pump): its name and what it is. Shown on the plan and in the 3D view only. */
export interface Floor4Extra {
  id: string;
  label: string;
  category: string;
}

export const FLOOR4_LAYOUT = {
  /**
   * An added floor whose page is drawn from its uploaded design (design.ts): its cards, tiles, plan and
   * names on the plan, in the design's places. None: the page is drawn from the lists below.
   */
  design: null as FloorDesign | null,
  /** The places of the equipment on the plan, by the equipment's id. Set in EDIT FLOOR LAYOUT; with none, a thing stands where the first picture draws it. */
  places: {} as Record<string, Floor4Place>,
  /** Other equipment of the floor, with no dashboard card. */
  extras: [] as Floor4Extra[],
  number: 4,
  name: "4th Floor",
  /** The headline tiles. */
  kpis: [
    { id: "kpi-consumption", title: "Total Consumption", unit: "kWh", cluster: ENERGY, icon: "kpiBolt" as IconName, iconColor: "#3F4D66", glow: "rgba(47, 110, 229, 0.42)" },
    { id: "kpi-demand", title: "Peak Demand", unit: "kW", cluster: { read: "average", range: "period" } as ClusterRead, icon: "kpiPulse" as IconName, iconColor: "#513F66", glow: "rgba(198, 81, 251, 0.42)" },
    { id: "kpi-temperature", title: "Average Temperature", unit: "°C", cluster: { read: "average", range: "period" } as ClusterRead, icon: "kpiTemp" as IconName, iconColor: "#3F6657", glow: "rgba(81, 251, 175, 0.42)" },
  ],
  /** The zones of the plan; each has a temperature and a humidity reading, shown in a box at x, y of the drawing, and a boundary. */
  zones: [
    zone("zoneA" as CalloutId, "Zone A", "#D91200", 132, 671, "#FF3030", "M359 578V783H53.6163L52 625H85.5V659.5H165V625H276.5V578H359Z"),
    zone("zoneB" as CalloutId, "Zone B", "#8501EB", 502, 671, "#A530FF", "M768.5 625V783H363V578H438V625H768.5Z"),
    zone("zoneC" as CalloutId, "Zone C", "#0A8A26", 976, 680, "#0A8A26", "M1210 659V783H773V570H867V597.5H954.75V625.5H1042.5V659H1210Z"),
    zone("zoneD" as CalloutId, "Zone D", "#1A76F9", 923, 359, "#3086FF", "M1193 340.5H772.291V565.5H869.5V594H954V510.35H1063.5V483.5H1144.5V522H1193V340.5Z"),
    zone("zoneE" as CalloutId, "Zone E", "#B07703", 476, 362, "#B87B00", "M769.5 340.5H305V477H276.5V574H438V510H769.5V340.5Z"),
    zone("zoneF" as CalloutId, "Zone F", "#FF7C30", 102, 359, "#FF7C30", "M299.5 340.5H52.5V477H163.5V508.5H191.5V470H299.5V340.5Z"),
  ],
  energy: {
    title: "Total Energy Consumption",
    // The Total is not mapped: it is Today's EB plus Today's DG.
    total: { id: "energy-total", label: "Total" },
    ebToday: { id: "energy-eb-today", label: "Today’s EB (Grid)", cluster: TODAY },
    dgToday: { id: "energy-dg-today", label: "Today’s DG (Generator)", cluster: TODAY },
    rows: [
      { id: "energy-row-sdb-s1", label: "SDB S-1 (Incomer No.1)" },
      { id: "energy-row-sdb-s2", label: "SDB S-2 (Incomer No.2)" },
    ],
  },
  hvac: {
    title: "Total HVAC Consumption",
    // The Total is not mapped: it is the BTU meters of the card, added up.
    total: { id: "hvac-total", label: "Total" },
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

export type Floor4Layout = typeof FLOOR4_LAYOUT;

/** The lists of the layout that EDIT LAYOUT can add to, rename, put in another order, or take from. */
export type Floor4Group = "energyRows" | "btuMeters" | "kpis" | "ahuCsu" | "vrv" | "yoga";
/** What a headline card shows: energy used (kWh), or the average of a reading. */
export type KpiKind = "energy" | "average";
export interface Floor4Item {
  id: string;
  label: string;
  /** Headline cards only. */
  kind?: KpiKind;
}
export type Floor4Custom = Record<Floor4Group, Floor4Item[]>;

export const FLOOR4_GROUPS: { key: Floor4Group; title: string; one: string; many: string; prefix: string; max: number }[] = [
  { key: "energyRows", title: "Total Energy Consumption · Energy meters", one: "row", many: "rows", prefix: "energy-row-", max: 6 },
  { key: "btuMeters", title: "Total HVAC Consumption · BTU meters", one: "BTU meter", many: "BTU meters", prefix: "hvac-btu-", max: 6 },
  { key: "kpis", title: "Headline cards", one: "card", many: "cards", prefix: "kpi-", max: 4 },
  { key: "ahuCsu", title: "AHU / CSU Status", one: "unit", many: "units", prefix: "ahu-", max: 8 },
  { key: "vrv", title: "VRV System Status", one: "unit", many: "units", prefix: "vrv-", max: 8 },
  { key: "yoga", title: "YOGA (Air Purifier) Devices", one: "location", many: "locations", prefix: "yoga-", max: 4 },
];
export const FLOOR4_LABEL_MAX = 60;

/** The drawing area of the plan and the size of a zone's box, in the drawing's own units. */
export const FLOOR4_PLAN_VIEW = { x: 10, y: 318, width: 1226, height: 502 };
export const FLOOR4_ZONE_BOX = { width: 120, height: 93.5 };
export const FLOOR4_ZONE_COLORS = ["#D91200", "#8501EB", "#0A8A26", "#1A76F9", "#B07703", "#FF7C30", "#0E8C9A", "#C2185B"];
export const FLOOR4_ZONE_MAX = 12;
export const FLOOR4_ZONE_NAME_MAX = 30;
/** A boundary has no corner (none drawn) or 3 to this many. */
export const FLOOR4_AREA_MAX = 80;

export const FLOOR4_EXTRA_MAX = 24;
export const FLOOR4_CATEGORY_MAX = 30;

/** One piece of equipment of a floor, whatever card it is on: for the floor information, the plan and the 3D view. No device or sensor is part of it. */
export interface Floor4EquipmentItem {
  id: string;
  label: string;
  category: string;
  /** The list of the dashboard it is in; "extras" for equipment with no card. */
  group: Floor4Group | "extras";
}
export function floor4EquipmentList(layout: Floor4Layout): Floor4EquipmentItem[] {
  return [
    ...layout.energy.rows.map((r) => ({ id: r.id, label: r.label, category: "Energy source (EB / DG)", group: "energyRows" as const })),
    ...layout.hvac.meters.map((m) => ({ id: m.id, label: m.label, category: "BTU meter", group: "btuMeters" as const })),
    ...layout.ahuCsu.map((u) => ({ id: u.id, label: u.label, category: /csu/i.test(u.label) ? "CSU" : "AHU", group: "ahuCsu" as const })),
    ...layout.vrv.map((u) => ({ id: u.id, label: u.label, category: "VRV", group: "vrv" as const })),
    ...layout.yoga.map((l) => ({ id: l.id, label: l.label, category: "Yoga Air Purifier", group: "yoga" as const })),
    ...layout.extras.map((e) => ({ id: e.id, label: e.label, category: e.category, group: "extras" as const })),
  ];
}

/** The corners of a zone: its boundary, or its box when it has none. */
export const floor4ZoneCorners = (z: Floor4Zone): [number, number][] => (z.area.length >= 3 ? z.area : [[z.x, z.y], [z.x + FLOOR4_ZONE_BOX.width, z.y], [z.x + FLOOR4_ZONE_BOX.width, z.y + FLOOR4_ZONE_BOX.height], [z.x, z.y + FLOOR4_ZONE_BOX.height]]);
/** The zone whose boundary holds a point of the plan (the smallest one when boundaries overlap), or undefined. */
export function floor4ZoneAt(zones: Floor4Zone[], x: number, y: number): Floor4Zone | undefined {
  const inside = (corners: [number, number][]) => {
    let hit = false;
    for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
      const [xi, yi] = corners[i];
      const [xj, yj] = corners[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  const size = (corners: [number, number][]) => Math.abs(corners.reduce((sum, [x1, y1], i) => sum + x1 * corners[(i + 1) % corners.length][1] - corners[(i + 1) % corners.length][0] * y1, 0)) / 2;
  return zones.filter((z) => z.area.length >= 3 && inside(z.area)).sort((a, b) => size(a.area) - size(b.area))[0];
}

/** The editable lists of a layout. */
export function floor4Custom(layout: Floor4Layout = FLOOR4_LAYOUT): Floor4Custom {
  return {
    energyRows: layout.energy.rows.map((r) => ({ id: r.id, label: r.label })),
    btuMeters: layout.hvac.meters.map((m) => ({ id: m.id, label: m.label })),
    kpis: layout.kpis.map((k) => ({ id: k.id, label: k.title, kind: k.cluster.read === "consumption" ? "energy" : "average" })),
    ahuCsu: layout.ahuCsu.map((u) => ({ id: u.id, label: u.label })),
    vrv: layout.vrv.map((u) => ({ id: u.id, label: u.label })),
    yoga: layout.yoga.map((l) => ({ id: l.id, label: l.label })),
  };
}

/** The layout with an organisation's own lists. A first-drawn headline card keeps its own unit, icon and colours. */
export function applyFloor4Custom(custom: Floor4Custom | null | undefined, zones?: Floor4Zone[] | null): Floor4Layout {
  if (zones) {
    // A first-drawn zone that kept its colour keeps the boundary colour of the first picture.
    const firstOf = (z: Floor4Zone) => FLOOR4_LAYOUT.zones.find((f) => f.id === z.id && f.color === z.color);
    return { ...applyFloor4Custom(custom), zones: zones.map((z) => ({ id: z.id as CalloutId, title: z.title, color: z.color, ...(firstOf(z)?.areaColor ? { areaColor: firstOf(z)!.areaColor } : {}), x: z.x, y: z.y, area: z.area })) };
  }
  if (!custom) return FLOOR4_LAYOUT;
  const [energyCard, , averageCard] = FLOOR4_LAYOUT.kpis;
  const plain = (items: Floor4Item[]) => items.map((i) => ({ id: i.id, label: i.label }));
  return {
    ...FLOOR4_LAYOUT,
    kpis: custom.kpis.map((item) => {
      const first = FLOOR4_LAYOUT.kpis.find((k) => k.id === item.id);
      if (first) return { ...first, title: item.label };
      // An added card: energy in kWh, or an average that takes the unit of its sensor.
      return item.kind === "energy"
        ? { ...energyCard, id: item.id, title: item.label }
        : { ...averageCard, id: item.id, title: item.label, unit: "", icon: "kpiPulse" as IconName, iconColor: "#513F66", glow: "rgba(198, 81, 251, 0.42)" };
    }),
    energy: { ...FLOOR4_LAYOUT.energy, rows: plain(custom.energyRows) },
    hvac: { ...FLOOR4_LAYOUT.hvac, meters: custom.btuMeters.map((i) => ({ id: i.id, label: i.label, cluster: TODAY })) },
    ahuCsu: plain(custom.ahuCsu),
    vrv: plain(custom.vrv),
    yoga: plain(custom.yoga),
  };
}

/**
 * The layout a floor added from the main dashboard starts with: the headline cards, and no zone and
 * no equipment (a floor has only what is installed on it; EDIT LAYOUT and EDIT FLOOR LAYOUT add them).
 */
export const BLANK_FLOOR_LAYOUT: Floor4Layout = applyFloor4Custom({ energyRows: [], btuMeters: [], kpis: floor4Custom().kpis, ahuCsu: [], vrv: [], yoga: [] }, []);

/** Ids of the readings of an element that has more than one. */
export const zoneWidget = (zone: string, reading: "temperature" | "humidity") => `zone-${zone}-${reading}`;
export const rowWidget = (row: string, feed: "eb" | "dg") => `${row}-${feed}`;
export const vrvWidget = (unit: string, reading: "temperature" | "error") => `${unit}-${reading}`;
export const yogaWidget = (location: string) => `${location}-total`;

/**
 * Whether an element is energy used in a day: a row of the energy table, or a card that reads today's
 * consumption. Mapped to a device and sensor, it shows what the meter used today (00:00 to now), never
 * the meter's running reading.
 */
export const floor4Daily = (w: Floor4Widget) => !!w.periodEnergy || w.type === "Table row" || (w.cluster?.read === "consumption" && w.cluster.range === "today");

/** The known figures added up; null when none is known. */
const added = (figures: (number | null)[]) => {
  const known = figures.filter((f): f is number => f !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
};

/** An element as the lists below give it: with no short name of its own, it is called by its name. */
type ListedWidget = Omit<Floor4Widget, "group" | "short">;
const under = (group: string, widgets: ListedWidget[]): Floor4Widget[] => widgets.map((w) => ({ ...w, group, short: w.name }));
const cardTitle = (key: Floor4Group) => FLOOR4_GROUPS.find((g) => g.key === key)!.title;

/** Every data-driven element of the 4th-floor page, read from its layout, in the order of the page. */
export function floor4Widgets(layout: Floor4Layout = FLOOR4_LAYOUT): Floor4Widget[] {
  // A floor drawn from its design has the design's elements, and no other.
  if (layout.design) return designWidgets(layout.design);
  const { energy, hvac } = layout;
  return [
    ...under(CARDS_GROUP, layout.kpis.map((k): ListedWidget => ({ id: k.id, name: k.title, type: "Card", cluster: k.cluster }))),
    ...under(ZONES_GROUP, layout.zones.flatMap((z): ListedWidget[] => [
      { id: zoneWidget(z.id, "temperature"), name: `${z.title} · Temperature`, type: "Widget" },
      { id: zoneWidget(z.id, "humidity"), name: `${z.title} · Humidity`, type: "Widget" },
    ])),
    ...under(energy.title, [
      { id: energy.ebToday.id, name: energy.ebToday.label, type: "Card", cluster: energy.ebToday.cluster },
      { id: energy.dgToday.id, name: energy.dgToday.label, type: "Card", cluster: energy.dgToday.cluster },
      ...energy.rows.flatMap((r): ListedWidget[] => [
        { id: rowWidget(r.id, "eb"), name: `${r.label} · EB (kWh)`, type: "Table row" },
        { id: rowWidget(r.id, "dg"), name: `${r.label} · DG (kWh)`, type: "Table row" },
      ]),
    ]),
    ...under(hvac.title, hvac.meters.map((m): ListedWidget => ({ id: m.id, name: m.label, type: "Card", cluster: m.cluster }))),
    ...under(cardTitle("ahuCsu"), layout.ahuCsu.map((u): ListedWidget => ({ id: u.id, name: u.label, type: "Status" }))),
    ...under(cardTitle("vrv"), layout.vrv.flatMap((u): ListedWidget[] => [
      { id: vrvWidget(u.id, "temperature"), name: `${u.label} · Room Temperature`, type: "Widget" },
      { id: vrvWidget(u.id, "error"), name: `${u.label} · Error`, type: "Widget" },
    ])),
    ...under(cardTitle("yoga"), layout.yoga.map((l): ListedWidget => ({ id: yogaWidget(l.id), name: `${l.label} · Total`, type: "Widget" }))),
  ];
}

/**
 * What an element is mapped to: one device and sensor, or one cluster of the account. `name`: what the cluster was
 * called when it was saved, written by the server, to say which one is missing when the account no longer has it.
 */
export type Floor4Source = { mode: "sensor"; devID: string; sensor: string } | { mode: "cluster"; clusterID: string; name?: string };
export type Floor4Mapping = Record<string, Floor4Source>;

/** The live value of a mapped element. */
export interface Floor4Value {
  value: number | null;
  unit: string;
  /** ISO time of a sensor's reading; null for a cluster or when there is no reading. */
  time: string | null;
  /**
   * A data card mapped to a cluster: the same figure for the earlier period it is compared with
   * (the picked range: the equivalent earlier range; today: the whole of yesterday). Absent when there is none.
   */
  previous?: number | null;
  /** Read by the element's settings (elementConfig.ts): how the figure was made, or why there is none. */
  note?: string;
  /** Read by the element's settings: the operation that made the figure. */
  operation?: "instant" | "average" | "consumption" | "sum" | "min" | "max" | "median" | "mode";
  /** Image mode (elementConfig.ts): the address of the image the element shows now, in place of a value; null: none. */
  image?: string | null;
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
export function floor4Data(base: DashboardData, values: Floor4Values = {}, layout: Floor4Layout = FLOOR4_LAYOUT): DashboardData {
  const v = (id: string) => values[id]?.value ?? null;
  const before = (id: string) => values[id]?.previous ?? null;
  // Image mode: the element's image is shown in place of its value.
  const picture = (id: string) => values[id]?.image;
  const reading = (id: string, unit: string) => (values[id] ? { value: values[id].value, unit: values[id].unit || unit, time: values[id].time, image: values[id].image } : { ...NO_READING, unit });
  const { energy, hvac } = layout;
  return {
    generatedAt: base.generatedAt,
    period: base.period,
    comparison: { ...base.comparison, currentKwh: v("kpi-consumption"), previousKwh: before("kpi-consumption"), peakKw: { current: v("kpi-demand"), previous: before("kpi-demand") }, temperatureC: { current: v("kpi-temperature"), previous: before("kpi-temperature") } },
    kpis: { totalConsumptionKwh: v("kpi-consumption"), demandKw: v("kpi-demand"), averageTemperature: v("kpi-temperature") },
    callouts: Object.fromEntries(
      layout.zones.map((z): [string, CalloutData] => [z.id, { temperature: reading(zoneWidget(z.id, "temperature"), "°C"), humidity: reading(zoneWidget(z.id, "humidity"), "%") }]),
    ) as Record<CalloutId, CalloutData>,
    energy: {
      // Today's EB plus today's DG, each counted once; empty while neither is known.
      totalKwh: added([v(energy.ebToday.id), v(energy.dgToday.id)]),
      today: { ebKwh: { current: v(energy.ebToday.id), previous: before(energy.ebToday.id), image: picture(energy.ebToday.id) }, dgKwh: { current: v(energy.dgToday.id), previous: before(energy.dgToday.id), image: picture(energy.dgToday.id) } },
      ebKwh: null,
      dgKwh: null,
      // A row is known by its own id (no device id is written in the layout).
      rows: energy.rows.map((r) => ({ label: r.label, devID: r.id, ebKwh: v(rowWidget(r.id, "eb")), dgKwh: v(rowWidget(r.id, "dg")), ebImage: picture(rowWidget(r.id, "eb")), dgImage: picture(rowWidget(r.id, "dg")) })),
    },
    hvac: { totalKwh: added(hvac.meters.map((m) => v(m.id))), meters: hvac.meters.map((m) => ({ label: m.label, value: v(m.id), unit: "kWh", image: picture(m.id) })) },
    vrv: [],
    yoga: [],
    ahuCsu: [],
    runStatus: [],
    ups: [],
  };
}
