/**
 * A floor's dashboard as its uploaded design shows it. Plain data, read by the page and the server.
 *
 * When a picture of a dashboard design (or of a floor plan) is uploaded for a floor, the server reads
 * it (designReader.ts): the cards with their titles, colours, icons and tiles, where each one is, the
 * floor plan, the legend of the plan and the names written on the plan. The floor's page is then drawn
 * from this description, in the design's own places, in place of the standard layout. Every tile of a
 * card and every name on the plan is an element that EDIT maps to a device and sensor of the user's
 * own IOsense account; nothing is mapped when a design is read, and no device ID is written here.
 */

/** A box on the design, in the design's own units (its pixels), from the top left corner of the dashboard. */
export interface DesignBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How a text of the design is written: its size in the design's units and its colour. */
export interface DesignText {
  size: number;
  color: string;
  /** How bold it is (500, 600, 700); none: as the page writes its cards. */
  weight?: number;
}

/** Where a value is written in its tile: the middle of its line, the side it starts from, and its size. */
export interface DesignValue {
  x: number;
  y: number;
  size: number;
  align: "left" | "right";
}

/** A box or a line drawn in a card, or the look of one tile. */
export interface DesignLook {
  fill: string | null;
  border: string | null;
  radius: number;
}

/** A text of a card that is no tile's own: the heading of a table's column or row, or the name of a unit over its readings. */
export interface DesignNote {
  id: string;
  text: string;
  /** The side it is written from, and the middle of its line, from the card's top left corner. */
  x: number;
  y: number;
  align: "left" | "right";
  style: DesignText;
}

/**
 * What the tiles of a card are:
 * - energy: energy meters; each shows the energy it used over the page's time range, and the card's header the sum.
 * - units: one piece of equipment per tile (AHU 1, UPS 2…); each shows the latest reading it is mapped to.
 * - fields: the readings of one piece of equipment (Flow Rate, Totaliser…); the card's title is the equipment.
 */
export type DesignKind = "energy" | "units" | "fields";
export const DESIGN_KINDS: { kind: DesignKind; label: string }[] = [
  { kind: "energy", label: "Energy meters (energy used over the time range, header shows the total)" },
  { kind: "units", label: "Units (one piece of equipment in each tile)" },
  { kind: "fields", label: "Readings of one piece of equipment (the card is the equipment)" },
];

export interface DesignItem {
  id: string;
  label: string;
  box: DesignBox;
  /** Where the label starts, from the tile's top left corner, and how it is written. */
  labelX: number;
  labelY: number;
  text: DesignText;
  /** What it belongs to in its card: the row of a table ("EME 1") or the unit over it ("FM 1"). Its full name has it. */
  group?: string;
  /** Its label is written as the heading of its column, not in the tile. */
  bare?: true;
  /** Its own look, when it is not the look of the card's tiles. */
  look?: DesignLook;
  /** Where its value is written; none: where the page puts it. */
  value?: DesignValue;
}

/** The whole name of a tile in its card: "EME 1 · EB (kWh)", "FM 2 · Flow Rate", "AHU 1". */
export const itemName = (i: Pick<DesignItem, "label" | "group">) => (i.group ? `${i.group} · ${i.label}` : i.label);

export interface DesignIcon {
  box: DesignBox;
  /** The icon as the design draws it: a small PNG picture (data: address). */
  src: string;
}

export interface DesignSection {
  id: string;
  title: string;
  kind: DesignKind;
  box: DesignBox;
  /** The card's own background and border (none: the card is not outlined). */
  fill: string;
  border: string | null;
  radius: number;
  head: {
    /** Height of the header from the card's top. */
    h: number;
    /** The header's own colour; none: the card's. */
    fill: string | null;
    text: DesignText;
    /** Where the title starts, from the card's top left corner. */
    titleX: number;
    titleY: number;
    icon: DesignIcon | null;
  };
  tile: { fill: string; border: string | null; radius: number };
  items: DesignItem[];
  /** The card's own colours when they run into each other (a gradient): a small picture (data: address) drawn over the whole card. */
  wash?: string;
  /** What the card draws behind its tiles: the boxes and lines of a table, its headings, its other icons. */
  panels?: (DesignLook & { box: DesignBox })[];
  rules?: { box: DesignBox; color: string }[];
  notes?: DesignNote[];
  icons?: DesignIcon[];
  /** An energy card that has its own totals among its tiles (or is one figure): no sum is written in its header. */
  noTotal?: true;
}

/** What a colour of the plan's legend stands for: the temperature status of an area (zone.ts), when its name says so. */
export type DesignStatus = "cold" | "normal" | "hot";
export interface DesignLegendItem {
  label: string;
  color: string;
  status: DesignStatus | null;
  /** The zone of the plan it names. */
  area?: string;
}
export interface DesignLegend {
  title: string;
  box: DesignBox;
  text: DesignText;
  fill: string;
  border: string | null;
  radius: number;
  items: DesignLegendItem[];
  /** It names the zones of the plan. */
  zones?: true;
}

/** The readings of an area that the plan can have a box for. */
export type DesignReading = "temperature" | "humidity";
export const DESIGN_READINGS: DesignReading[] = ["temperature", "humidity"];

/** A box drawn on the plan for one reading of an area (a white box with a thermometer or a drop): its value is written in it. */
export interface DesignSlot {
  box: DesignBox;
  /** Where the value starts, from the box's left side (after the icon drawn in it). */
  textX: number;
  /** The box is not on the picture (it was placed in EDIT FLOOR LAYOUT): the page draws it, with its icon. */
  drawn?: boolean;
}

/**
 * A zone of the plan: its colour (a strong colour, as the 5th floor's zones: its name, its outline in EDIT FLOOR
 * LAYOUT and the colour it takes under the pointer) and its boundary (corner points, in the design's units).
 */
export interface DesignZone {
  color: string;
  outline: [number, number][];
}

/**
 * A name written on the floor plan (a room, a zone, an area): where it is written on the design. An area can be a
 * zone the plan draws in a colour (a press anywhere in it opens its pop-up), and have boxes on the plan in which its
 * temperature and humidity are written.
 */
export interface DesignArea {
  id: string;
  name: string;
  box: DesignBox;
  zone?: DesignZone;
  slots?: Partial<Record<DesignReading, DesignSlot>>;
  /** The name is not written on the picture (a zone added by hand, or one with no name that could be read): the page writes it. */
  showName?: boolean;
}

/** The most corners of a zone's boundary. */
export const DESIGN_OUTLINE_MAX = 200;

export interface FloorDesign {
  v: 1;
  /** When the design was read (epoch ms). */
  at: number;
  /** The size of the dashboard on the design, and its background. */
  frame: { w: number; h: number; fill: string };
  /** Where the floor plan is drawn on the dashboard (the floor's picture is this part of the design); none: no plan. */
  plan: DesignBox | null;
  /** The card that holds the floor plan, when the design draws one around it. */
  planCard?: DesignLook & { box: DesignBox };
  legend: DesignLegend | null;
  areas: DesignArea[];
  sections: DesignSection[];
  /** What the reading could not use, in plain words, for the person who checks it. */
  notes: string[];
}

export const DESIGN_LABEL_MAX = 60;
export const DESIGN_SECTION_MAX = 24;
/** The most places for a value in one card (the cells of a table are places). */
export const DESIGN_ITEM_MAX = 60;
export const DESIGN_AREA_MAX = 60;

/**
 * The legend of a plan after its zones were changed in the editors: a zone that was renamed has its new name, one taken
 * away is left out, a new one is added in its colour. A legend that does not name the zones stays as it is.
 */
export function legendAfter(design: FloorDesign, areas: DesignArea[]): DesignLegend | null {
  const { legend } = design;
  if (!legend?.zones) return legend;
  const items = legend.items.flatMap((i): DesignLegendItem[] => {
    if (!i.area) return [i];
    const now = areas.find((a) => a.id === i.area);
    if (!now?.zone) return [];
    const before = design.areas.find((a) => a.id === i.area);
    return [{ ...i, color: now.zone.color, label: before && before.name !== now.name ? now.name : i.label }];
  });
  for (const a of areas) if (a.zone && !items.some((i) => i.area === a.id)) items.push({ label: a.name, color: a.zone.color, status: null, area: a.id });
  const letters = (list: DesignLegendItem[]) => list.reduce((n, i) => n + i.label.length * legend.text.size * 0.56 + 31, 0);
  const w = Math.max(60, Math.min(design.frame.w - legend.box.x, legend.box.w + letters(items) - letters(legend.items)));
  return { ...legend, items, box: { ...legend.box, w: Math.round(w * 10) / 10 } };
}

/** The id of an area's temperature reading. */
export const areaWidget = (area: string) => `${area}-temperature`;
/** The id of an area's humidity reading: mapped beside its temperature, shown in the area's pop-up as a 5th-floor zone's. */
export const areaHumidityWidget = (area: string) => `${area}-humidity`;

/**
 * What a tile of a units card is, as the 5th floor knows its equipment: an AHU or a CSU (ON / OFF from its run
 * status, 1 ON and 0 OFF), a UPS (ON from 1 up), a VRV unit (its room temperature) or a Yoga location (its
 * purifiers). Read from the tile's name, then from the card's title; null: a unit of another kind, shown with its reading.
 */
export type DesignUnitKind = "ahu" | "csu" | "ups" | "vrv" | "yoga";
const UNIT_WORDS: [RegExp, DesignUnitKind][] = [
  [/\bcsu(?![a-z])/i, "csu"],
  [/\bahu(?![a-z])|air[\s-]?handling/i, "ahu"],
  [/\bups(?![a-z])/i, "ups"],
  [/\bvr[vf](?![a-z])|\bfcu(?![a-z])|\bsplit\b|indoor unit/i, "vrv"],
  [/\byoga\b|purifier/i, "yoga"],
];
export function designUnitKind(section: Pick<DesignSection, "kind" | "title">, item: Pick<DesignItem, "label" | "group">): DesignUnitKind | null {
  if (section.kind !== "units") return null;
  for (const text of [item.label, item.group ?? "", section.title]) {
    const hit = UNIT_WORDS.find(([re]) => re.test(text));
    if (hit) return hit[1];
  }
  return null;
}
/** The units whose tile shows ON / OFF, as the 5th floor's AHU / CSU and UPS cards do. */
export const isStatusUnit = (kind: DesignUnitKind | null): kind is "ahu" | "csu" | "ups" => kind === "ahu" || kind === "csu" || kind === "ups";

/** What legend status a temperature has (cold below, normal within, hot above the zone limits). */
export const DESIGN_STATUS_WORDS: [RegExp, DesignStatus][] = [
  [/\b(cool|cold|low|chill)/i, "cold"],
  [/\b(hot|warm|high)/i, "hot"],
  [/\b(normal|ok|good|comfort|ideal)/i, "normal"],
];
export const statusOfWord = (word: string): DesignStatus | null => DESIGN_STATUS_WORDS.find(([re]) => re.test(word))?.[1] ?? null;

/** What EDIT lists the cards that are one figure under, and the readings of the plan. */
export const CARDS_GROUP = "Cards";
export const ZONES_GROUP = "Zones";

/** The data-driven elements of a design, in the order of the page: every tile of every card, then every name on the plan. */
export function designWidgets(design: FloorDesign): { id: string; name: string; group: string; short: string; type: "Card" | "Widget" | "Status"; periodEnergy?: true }[] {
  const seen = new Map<string, number>();
  const named = (name: string) => {
    const n = (seen.get(name.toLowerCase()) ?? 0) + 1;
    seen.set(name.toLowerCase(), n);
    return n > 1 ? `${name} (${n})` : name;
  };
  return [
    ...design.sections.flatMap((s) =>
      s.items.map((i) => {
        // A card that is one figure is called by its title alone.
        const alone = i.value && s.items.length === 1 && i.label === s.title;
        const name = named(alone ? s.title : `${s.title} · ${itemName(i)}`);
        return {
          id: i.id,
          name,
          group: alone || !s.title.trim() ? CARDS_GROUP : s.title,
          short: alone ? name : name.slice(`${s.title} · `.length),
          // An AHU, CSU or UPS tile shows its run status (1 ON, 0 OFF), as the 5th floor's status cards.
          type: s.kind === "fields" ? ("Widget" as const) : isStatusUnit(designUnitKind(s, i)) ? ("Status" as const) : ("Card" as const),
          ...(s.kind === "energy" ? { periodEnergy: true as const } : {}),
        };
      }),
    ),
    ...design.areas.flatMap((a) =>
      [
        { id: areaWidget(a.id), name: named(`${a.name} · Temperature`) },
        { id: areaHumidityWidget(a.id), name: named(`${a.name} · Humidity`) },
      ].map((w) => ({ ...w, group: ZONES_GROUP, short: w.name, type: "Widget" as const })),
    ),
  ];
}
