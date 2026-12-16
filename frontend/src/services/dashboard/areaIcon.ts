/**
 * The icon of one card (area) of a pop-up: which icon of the Lucide library it shows, and how (size, colour, background,
 * place). It is part of that area's own record, beside its mapping and never in it: an icon changes nothing of what the
 * card reads or how that is worked out, and a reading never changes an icon. Shared by the browser and the server.
 */

/**
 * The library, by category. The names are Lucide's; components/icons/icons.ts gives each one its drawing, and does not compile when
 * the installed Lucide has no icon of a name in this list, so a name that is offered can always be drawn.
 */
export const ICON_CATEGORIES = [
  { id: "energy", label: "Energy", name: "Energy and Electrical", icons: ["zap", "battery", "battery-charging", "plug", "power", "power-off", "activity", "gauge", "chart-line", "chart-column", "utility-pole", "cable", "circuit-board", "lightbulb", "sun", "solar-panel", "waves", "signal", "radio-tower", "server"] },
  { id: "hvac", label: "HVAC", name: "HVAC and Air Conditioning", icons: ["fan", "wind", "thermometer", "thermometer-sun", "thermometer-snowflake", "snowflake", "air-vent", "heater", "wind-arrow-up", "cloud", "gauge", "wind-arrow-down", "house", "building", "factory", "rotate-cw", "refresh-cw"] },
  { id: "temperature", label: "Temperature", name: "Temperature and Humidity", icons: ["thermometer", "thermometer-sun", "thermometer-snowflake", "droplets", "droplet", "cloud-drizzle", "cloud-rain", "cloud-fog", "waves", "gauge", "activity"] },
  { id: "equipment", label: "Equipment", name: "Equipment and Machinery", icons: ["cog", "settings", "settings-2", "wrench", "hammer", "fan", "factory", "construction", "drill", "box", "package", "workflow", "component", "monitor", "server", "database", "cpu", "hard-drive"] },
  { id: "water", label: "Water", name: "Water and Pump", icons: ["droplet", "droplets", "waves", "waves-arrow-up", "glass-water", "pipette", "shower-head", "gauge", "activity", "move-down", "move-up", "arrow-down-up", "fuel"] },
  { id: "air", label: "Air quality", name: "Air Quality and Environmental", icons: ["wind", "cloud", "cloud-sun", "cloud-fog", "leaf", "tree-deciduous", "sun", "moon", "thermometer", "droplets", "gauge", "biohazard", "scan", "radio"] },
  { id: "ups", label: "UPS", name: "UPS, Battery and Backup", icons: ["battery", "battery-charging", "battery-full", "battery-medium", "battery-low", "power", "plug", "zap", "shield-check", "shield-alert", "activity", "server", "power-off"] },
  { id: "security", label: "Security", name: "Security and Safety", icons: ["shield", "shield-check", "shield-alert", "lock", "unlock", "key", "camera", "cctv", "eye", "siren", "bell", "alert-triangle", "circle-alert", "octagon-alert", "fire-extinguisher", "flame", "door-open", "door-closed"] },
  { id: "monitoring", label: "Monitoring", name: "Monitoring and Dashboard", icons: ["layout-dashboard", "chart-line", "chart-column", "chart-pie", "activity", "gauge", "monitor", "monitor-check", "database", "list", "clipboard-list", "file-chart-line", "calendar", "clock", "history", "search", "info", "circle-help"] },
  { id: "status", label: "Status", name: "Status and Control", icons: ["check-circle", "circle-check", "circle-x", "circle-alert", "alert-triangle", "pause", "play", "power", "toggle-left", "toggle-right", "circle-dot", "clock", "refresh-cw", "loader-circle", "ban", "settings"] },
  { id: "building", label: "Building", name: "Building and Location", icons: ["building", "building-2", "house", "factory", "warehouse", "map-pin", "map", "navigation", "door-open", "door-closed", "stairs-arrow-up-right", "elevator", "panels-top-left", "layers", "columns"] },
  { id: "general", label: "General", name: "General Utility", icons: ["user", "users", "calendar", "clock", "bell", "mail", "phone", "file-text", "download", "upload", "pencil", "trash-2", "plus", "minus", "search", "filter", "menu", "more-horizontal", "more-vertical", "maximize", "minimize"] },
] as const;
export type IconCategory = (typeof ICON_CATEGORIES)[number];
export type IconName = IconCategory["icons"][number];
/** Every icon once, in the order of the categories. */
export const ICON_NAMES: IconName[] = [...new Set<IconName>(ICON_CATEGORIES.flatMap((c) => [...c.icons]))];

/** Icons asked for by a name that Lucide has not: the nearest one it has, shown under the name that was asked for. */
const ASKED_AS: Partial<Record<IconName, string>> = {
  "wind-arrow-up": "ventilation",
  "wind-arrow-down": "airflow",
  "waves-arrow-up": "water",
  "tree-deciduous": "tree",
  "stairs-arrow-up-right": "stairs",
};
/** Other names of an icon, for the search: Lucide's second names, and what it stands for in a building. */
const ALSO: Partial<Record<IconName, string>> = {
  zap: "energy electricity lightning bolt",
  activity: "pulse status signal",
  gauge: "meter pressure reading",
  droplets: "humidity moisture",
  droplet: "water humidity",
  "waves-arrow-up": "level tank",
  "air-vent": "ac air conditioner ahu",
  fan: "blower exhaust",
  snowflake: "cooling chiller",
  heater: "heating",
  fuel: "diesel dg pump",
  "utility-pole": "grid eb mains",
  "circle-x": "x-circle cross fault",
  "circle-alert": "alert-circle warning",
  "alert-triangle": "triangle-alert warning alarm",
  unlock: "lock-open",
  "circle-help": "question",
  flame: "fire gas",
  house: "home",
};
/** How an icon is called on the page. */
export const iconLabel = (name: IconName): string => {
  const text = (ASKED_AS[name] ?? name).replace(/-/g, " ");
  return text[0].toUpperCase() + text.slice(1);
};

const words = (text: string) => text.toLowerCase().replace(/[-_\s]+/g, " ").trim();
/** The icons of a category ("": every one) that a search finds: by name first, then by what they are for. */
export function findIcons(search: string, category: IconCategory["id"] | ""): IconName[] {
  const inside: readonly IconName[] = ICON_CATEGORIES.find((c) => c.id === category)?.icons ?? ICON_NAMES;
  const asked = words(search);
  if (!asked) return [...inside];
  const named = inside.filter((n) => words(`${n} ${ASKED_AS[n] ?? ""}`).includes(asked));
  const meant = inside.filter((n) => words(ALSO[n] ?? "").includes(asked));
  // "temperature" finds the thermometers: the icons of every category with that in its name.
  const kin = ICON_CATEGORIES.filter((c) => words(c.name).includes(asked)).flatMap((c) => c.icons.filter((n) => (inside as readonly string[]).includes(n)));
  return [...new Set<IconName>([...named, ...meant, ...kin])];
}

export type IconSize = "xs" | "sm" | "md" | "lg" | "xl";
export const ICON_SIZES: { id: IconSize; label: string; name: string; px: number }[] = [
  { id: "xs", label: "XS", name: "Extra Small", px: 12 },
  { id: "sm", label: "S", name: "Small", px: 16 },
  { id: "md", label: "M", name: "Medium", px: 20 },
  { id: "lg", label: "L", name: "Large", px: 28 },
  { id: "xl", label: "XL", name: "Extra Large", px: 40 },
];
/** The limits of a size in pixels. */
export const ICON_PX = { min: 8, max: 96 };
export const isIconPx = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= ICON_PX.min && v <= ICON_PX.max;
export const iconPx = (size: IconSize | number | undefined): number => (typeof size === "number" ? Math.max(ICON_PX.min, Math.min(ICON_PX.max, Number.isFinite(size) ? size : 20)) : (ICON_SIZES.find((s) => s.id === size)?.px ?? 20));

export type IconColor = "default" | "white" | "black" | "green" | "red" | "orange" | "blue" | "yellow";
export const ICON_COLORS: { id: IconColor; label: string; hex: string }[] = [
  { id: "default", label: "Default", hex: "#40566D" },
  { id: "white", label: "White", hex: "#FFFFFF" },
  { id: "black", label: "Black", hex: "#000000" },
  { id: "green", label: "Green", hex: "#15803D" },
  { id: "red", label: "Red", hex: "#D92D20" },
  { id: "orange", label: "Orange", hex: "#EA580C" },
  { id: "blue", label: "Blue", hex: "#2F55D4" },
  { id: "yellow", label: "Yellow", hex: "#EAB308" },
];
/** An own colour: "#RRGGBB". */
export type HexColor = `#${string}`;
export const isHexColor = (v: unknown): v is HexColor => typeof v === "string" && /^#[0-9A-F]{6}$/i.test(v);
export const iconColorOf = (color: IconColor | HexColor | undefined): string => (isHexColor(color) ? color : (ICON_COLORS.find((c) => c.id === color) ?? ICON_COLORS[0]).hex);

/** Behind the icon: nothing, the card's own background, or an own colour. */
export type IconBackground = "transparent" | "card";
export const ICON_BACKGROUNDS: { id: IconBackground; label: string; name: string }[] = [
  { id: "transparent", label: "Transparent", name: "Nothing behind the icon" },
  { id: "card", label: "Card", name: "Default card background" },
];

export type IconPosition = "before-title" | "after-title" | "above-title" | "left-of-value" | "right-of-value";
export const ICON_POSITIONS: { id: IconPosition; label: string }[] = [
  { id: "before-title", label: "Before title" },
  { id: "after-title", label: "After title" },
  { id: "above-title", label: "Above title" },
  { id: "left-of-value", label: "Left side of value" },
  { id: "right-of-value", label: "Right side of value" },
];

/** How an icon is drawn. */
export interface IconLook {
  iconSize: IconSize | number;
  iconColor: IconColor | HexColor;
  iconBackground: IconBackground | HexColor;
  iconPosition: IconPosition;
  /** Off: the card shows no icon, and keeps its settings. */
  iconEnabled: boolean;
}
/** The icon of one area. An area without `icon` has none, and none of the others. */
export type AreaIcon = { icon?: IconName } & Partial<IconLook>;
export const DEFAULT_LOOK: IconLook = { iconSize: "md", iconColor: "default", iconBackground: "transparent", iconPosition: "before-title", iconEnabled: true };
/** "Default icon" of the selector, whatever the card shows. */
export const DEFAULT_ICON: IconName = "gauge";
/** An area's icon taken away (a field with no value is not kept). */
export const NO_ICON: AreaIcon = { icon: undefined, iconSize: undefined, iconColor: undefined, iconBackground: undefined, iconPosition: undefined, iconEnabled: undefined };

/** The icon of an area as it may be kept: every setting of it, or none at all; null when one cannot be used. */
export function cleanIcon(raw: unknown): AreaIcon | null {
  const sent = (typeof raw === "object" && raw !== null ? raw : {}) as Record<keyof IconLook | "icon", unknown>;
  if (sent.icon === undefined || sent.icon === null) return {};
  const icon = ICON_NAMES.find((n) => n === sent.icon);
  const { iconSize = DEFAULT_LOOK.iconSize, iconColor = DEFAULT_LOOK.iconColor, iconBackground = DEFAULT_LOOK.iconBackground, iconPosition = DEFAULT_LOOK.iconPosition, iconEnabled = DEFAULT_LOOK.iconEnabled } = sent;
  const size = isIconPx(iconSize) ? iconSize : ICON_SIZES.find((s) => s.id === iconSize)?.id;
  const own = (v: unknown) => (isHexColor(v) ? (v.toUpperCase() as HexColor) : undefined);
  const color = own(iconColor) ?? ICON_COLORS.find((c) => c.id === iconColor)?.id;
  const background = own(iconBackground) ?? ICON_BACKGROUNDS.find((b) => b.id === iconBackground)?.id;
  const position = ICON_POSITIONS.find((p) => p.id === iconPosition)?.id;
  if (!icon || size === undefined || !color || !background || !position || typeof iconEnabled !== "boolean") return null;
  return { icon, iconSize: size, iconColor: color, iconBackground: background, iconPosition: position, iconEnabled };
}
