/**
 * A whole dashboard design drawn in code, as a designer's export would be: three headline cards with a colour wash and
 * an icon, a plan in a card of its own with a legend that names its zones, a card with a total, two tiles and a table,
 * light grey tiles, a unit with its own lines, two meters with two readings each, and a card with one tile. One zone
 * (Lab) is small, and the box with its readings stands mostly outside it.
 */
export const WHOLE_DESIGN = { w: 1600, h: 1100 };

/** Every element of the design, as the page and EDIT must name it. */
export const WHOLE_ELEMENTS = [
  "Site Consumption",
  "Peak Load (Now)",
  "Mean Temperature",
  "Total Energy Use · Total",
  "Total Energy Use · Today's Mains (Grid)",
  "Total Energy Use · Today's Genset (DG)",
  ...["Feeder 1", "Feeder 2", "Feeder 3", "Total Use"].flatMap((row) => ["EB (kWh)", "DG (kWh)"].map((column) => `Total Energy Use · ${row} · ${column}`)),
  "AHU Status · AHU 1",
  "AHU Status · AHU 2",
  "VRV Status · VRV 1",
  "VRV Status · VRV 1 · Unit 1",
  "VRV Status · VRV 1 · Unit 2",
  "Water Meter Status · FM 1 · Flow Rate",
  "Water Meter Status · FM 1 · Totaliser",
  "Water Meter Status · FM 2 · Flow Rate",
  "Water Meter Status · FM 2 · Totaliser",
  "Smoke Alarm · Smoke Alarm 1",
];
export const WHOLE_ZONES = ["Studio", "Lab", "Gallery", "Dining"];

const COLOURS: Record<string, [line: string, fill: string]> = { Studio: ["#1A76F9", "#DCEAFE"], Lab: ["#EC6701", "#FDE3CC"], Gallery: ["#A820D9", "#F2DDFB"], Dining: ["#00A251", "#D9F6E5"] };

export function wholeDesignSvg(): Buffer {
  const esc = (s: string) => s.replace(/&/g, "&amp;");
  const t = (x: number, y: number, text: string, o: { size?: number; fill?: string; weight?: number; end?: boolean; middle?: boolean } = {}) =>
    `<text x="${x}" y="${y}" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="${o.size ?? 14}" font-weight="${o.weight ?? 400}" fill="${o.fill ?? "#646465"}"${o.end ? ' text-anchor="end"' : o.middle ? ' text-anchor="middle"' : ""}>${esc(text)}</text>`;
  const card = (x: number, y: number, w: number, h: number, fill = "#FFFFFF") => `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="3.5" fill="${fill}" stroke="#D2D2D2"/>`;
  const tile = (x: number, y: number, w: number, h: number) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="3" fill="#FFFFFF" stroke="#E4E5E7"/>`;
  const grey = (x: number, y: number, w: number, h: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#F3F4F5"/>`;
  const line = (x: number, y: number, w: number) => `<rect x="${x}" y="${y}" width="${w}" height="1" fill="#E4E5E7"/>`;
  const title = (x: number, y: number, text: string) => t(x, y, text, { fill: "#2B2B2B", weight: 700 });
  const headline = (x: number, text: string, wash: string, dark: string) => [card(x, 0, 360, 130, `url(#${wash})`), t(x + 20, 34, text), `<circle cx="${x + 316}" cy="42" r="22" fill="${dark}"/>`, `<path d="M${x + 318} 30 L${x + 308} 44 H${x + 315} L${x + 313} 54 L${x + 324} 40 H${x + 317} Z" fill="#FFFFFF"/>`];
  const wash = (id: string, colour: string) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0.4"><stop offset="0.72" stop-color="#FFFFFF"/><stop offset="1" stop-color="${colour}"/></linearGradient>`;
  const zone = (name: string, outline: string, x: number, y: number) => `<path d="${outline}" fill="${COLOURS[name][1]}" stroke="${COLOURS[name][0]}" stroke-width="1.2"/>` + t(x, y, name, { fill: COLOURS[name][0], weight: 700, size: 15 });
  const reading = (name: string, x: number, y: number) =>
    [
      `<rect x="${x + 0.5}" y="${y + 0.5}" width="119" height="91" rx="4" fill="#FFFFFF" stroke="${COLOURS[name][0]}"/>`,
      t(x + 12, y + 25, name, { fill: COLOURS[name][0], weight: 700, size: 13 }),
      `<path d="M${x + 21} ${y + 38} C${x + 16} ${y + 45} ${x + 15} ${y + 47} ${x + 15} ${y + 49} A6 6 0 0 0 ${x + 27} ${y + 49} C${x + 27} ${y + 47} ${x + 26} ${y + 45} ${x + 21} ${y + 38} Z" fill="none" stroke="#305EFF" stroke-width="1.4"/>`,
      `<rect x="${x + 19}" y="${y + 65}" width="4" height="10" rx="2" fill="#D92D20"/><circle cx="${x + 21}" cy="${y + 77}" r="3.6" fill="#D92D20"/>`,
    ].join("");
  const desk = (x: number, y: number) => `<rect x="${x}" y="${y}" width="22" height="14" fill="none" stroke="#C9CED6"/><path d="M${x} ${y + 7} h22 M${x + 11} ${y} v14" stroke="#C9CED6" stroke-width="0.8"/>`;
  const rooms = [];
  for (let x = 200; x < 900; x += 60) for (let y = 260; y < 960; y += 52) if (!(y > 420 && y < 560 && x < 420)) rooms.push(desk(x, y));
  const legend = ["Studio", "Lab", "Gallery", "Dining"].map((name, n) => `<circle cx="${102 + n * 96}" cy="186" r="6" fill="none" stroke="${COLOURS[name][0]}" stroke-width="2.4"/><circle cx="${102 + n * 96}" cy="186" r="2.2" fill="${COLOURS[name][0]}"/>` + t(114 + n * 96, 191, name, { size: 15, fill: "#2B2B2B" }));
  const R = 1132;
  const rows = ["Feeder 1", "Feeder 2", "Feeder 3", "Total Use"];
  const parts = [
    `<defs>${wash("washA", "#A3C0F7")}${wash("washB", "#E2B0FB")}${wash("washC", "#A9F8D0")}</defs>`,
    `<rect width="${WHOLE_DESIGN.w}" height="${WHOLE_DESIGN.h}" fill="#FFFFFF"/>`,
    ...headline(0, "Site Consumption", "washA", "#3C4A66"),
    ...headline(380, "Peak Load (Now)", "washB", "#54406A"),
    ...headline(760, "Mean Temperature", "washC", "#3E6A58"),
    // The plan in its card, with the legend of its zones.
    card(0, 144, 1120, 956),
    `<rect x="20.5" y="168.5" width="460" height="35" rx="7" fill="#FFFFFF" stroke="#E4E5E7"/>`, t(34, 191, "Zones:", { size: 15, fill: "#2B2B2B" }), ...legend,
    `<path d="M180 240 H940 V980 H180 Z" fill="none" stroke="#B5BEC8" stroke-width="2"/>`,
    `<path d="M180 420 H940 M180 570 H940 M180 760 H940 M560 240 V980 M380 420 V570" fill="none" stroke="#B5BEC8" stroke-width="1.4"/>`,
    ...rooms,
    zone("Studio", "M570 250 H930 V410 H700 V330 H570 Z", 572, 237),
    zone("Lab", "M190 450 H270 V510 H190 Z", 190, 445),
    zone("Gallery", "M570 770 H930 V970 H570 Z", 570, 1000),
    zone("Dining", "M190 770 H550 V970 H300 V860 H190 Z", 190, 1000),
    reading("Studio", 740, 300),
    reading("Lab", 256, 470),
    reading("Gallery", 620, 820),
    reading("Dining", 340, 830),
    // A total, two tiles and a table.
    card(R, 0, 468, 430), title(R + 12, 27, "Total Energy Use"),
    tile(R + 12, 46, 444, 38), t(R + 22, 70, "Total"),
    tile(R + 12, 96, 216, 60), t(R + 22, 118, "Today's Mains (Grid)"),
    tile(R + 240, 96, 216, 60), t(R + 250, 118, "Today's Genset (DG)"),
    tile(R + 12, 172, 444, 246), grey(R + 13, 173, 442, 46),
    t(R + 22, 201, "Source", { weight: 500 }), t(R + 300, 201, "EB (kWh)", { end: true }), t(R + 446, 201, "DG (kWh)", { end: true }),
    ...rows.flatMap((name, n) => [line(R + 13, 219 + n * 50, 442), t(R + 22, 249 + n * 50, name)]),
    card(R, 446, 468, 112), title(R + 12, 472, "AHU Status"), grey(R + 12, 488, 216, 58), grey(R + 240, 488, 216, 58), t(R + 22, 511, "AHU 1"), t(R + 250, 511, "AHU 2"),
    card(R, 574, 468, 178), title(R + 12, 600, "VRV Status"), tile(R + 12, 616, 444, 124), grey(R + 13, 617, 442, 58), t(R + 22, 640, "VRV 1"), t(R + 22, 696, "Unit 1"), line(R + 13, 707, 442), t(R + 22, 728, "Unit 2"),
    card(R, 768, 468, 200), title(R + 12, 794, "Water Meter Status"),
    ...[0, 228].flatMap((dx, n) => [tile(R + 12 + dx, 810, 216, 146), grey(R + 13 + dx, 811, 214, 40), t(R + 22 + dx, 836, `FM ${n + 1}`), t(R + 22 + dx, 883, "Flow Rate"), line(R + 13 + dx, 903, 214), t(R + 22 + dx, 935, "Totaliser")]),
    card(R, 984, 270, 116), title(R + 12, 1010, "Smoke Alarm"), grey(R + 12, 1030, 246, 56), t(R + 135, 1063, "Smoke Alarm 1", { middle: true }),
  ];
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WHOLE_DESIGN.w}" height="${WHOLE_DESIGN.h}" viewBox="0 0 ${WHOLE_DESIGN.w} ${WHOLE_DESIGN.h}">${parts.join("")}</svg>`);
}
