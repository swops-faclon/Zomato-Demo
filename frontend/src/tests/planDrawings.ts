/**
 * Floor designs drawn for the tests: the page of a dashboard with its cards, and a floor plan with walls, rooms, doors,
 * desks, chairs and painted zones. Two floors of different shape, so nothing that works for one can be made for it alone.
 */
const text = (x: number, y: number, s: number, t: string, fill = "#2B2B2B", weight = 400) => `<text x="${x}" y="${y}" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="${s}" font-weight="${weight}" fill="${fill}">${t}</text>`;
const band = (x: number, y: number, w: number, h: number, fill: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const tile = (x: number, y: number, w: number, h: number) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w}" height="${h}" rx="4" fill="#FFFFFF" stroke="#E2E2E2"/>`;
const drop = (x: number, y: number) => `<rect x="${x}" y="${y}" width="100" height="34" rx="6" fill="#FFFFFF"/><path d="M${x + 18} ${y + 6} C${x + 10} ${y + 17} ${x + 9} ${y + 20} ${x + 9} ${y + 22} A9 9 0 0 0 ${x + 27} ${y + 22} C${x + 27} ${y + 20} ${x + 26} ${y + 17} ${x + 18} ${y + 6} Z" fill="#1E88E5"/>`;
const thermo = (x: number, y: number) => `<rect x="${x}" y="${y}" width="100" height="34" rx="6" fill="#FFFFFF"/><rect x="${x + 14}" y="${y + 5}" width="8" height="17" rx="4" fill="#E53935"/><circle cx="${x + 18}" cy="${y + 24}" r="6" fill="#E53935"/>`;
const INK = "#4A5663";
const wall = (d: string, w = 7) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="square"/>`;
/** A door in a wall that runs along x: the wall is left open there, with the leaf and its swing. */
const door = (x: number, y: number, w: number, down = true) => `<path d="M${x} ${y} V${y + (down ? w : -w)} A${w} ${w} 0 0 ${down ? 0 : 1} ${x + w} ${y}" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
const chair = (x: number, y: number) => `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" rx="4" fill="#FFFFFF" stroke="${INK}" stroke-width="1.5"/>`;
/** A row of desks with a chair at each. */
const desks = (x: number, y: number, n: number) => Array.from({ length: n }, (_, i) => `<rect x="${x + i * 34}" y="${y}" width="34" height="17" fill="#FFFFFF" stroke="${INK}" stroke-width="1.5"/>${chair(x + i * 34 + 17, y + 26)}`).join("");
const meeting = (x: number, y: number, w: number, n: number) => `<rect x="${x}" y="${y}" width="${w}" height="26" rx="4" fill="#FFFFFF" stroke="${INK}" stroke-width="1.5"/>${Array.from({ length: n }, (_, i) => chair(x + (w * (i + 0.5)) / n, y - 10) + chair(x + (w * (i + 0.5)) / n, y + 36)).join("")}`;
const svg = (parts: string[]) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="3200" height="1800" viewBox="0 0 1600 900">${parts.join("")}</svg>`);

/** A wide floor with four zones (Zone A is L-shaped), two closed rooms and three cards: meters, VRV and AHU CSU. */
export const wideFloor = () => svg([
  band(0, 0, 1600, 900, "#FFFFFF"),
  `<path d="M50 120 H420 V250 H260 V420 H50 Z" fill="#FDE4E4"/>`, `<rect x="440" y="120" width="520" height="290" fill="#E5F0FE"/>`,
  `<rect x="50" y="440" width="400" height="190" fill="#E5FEEB"/>`, `<rect x="470" y="440" width="490" height="190" fill="#F3E5FE"/>`,
  wall("M40 110 H970 V640 H40 Z", 9),
  // The walls between the zones, each with a door left open.
  wall("M430 115 V420"), wall("M45 430 H180"), wall("M200 430 H700"), wall("M720 430 H965"), wall("M460 435 V635"),
  door(180, 430, 20), door(700, 430, 20),
  // Two closed rooms.
  wall("M780 115 V280 H830", 4), wall("M850 280 H965", 4), door(830, 280, 20),
  wall("M270 260 V425", 4), wall("M270 260 H330", 4), wall("M350 260 H428", 4), door(330, 260, 20, false),
  meeting(820, 190, 110, 4), meeting(300, 330, 100, 3),
  desks(70, 150, 5), desks(70, 340, 4), desks(470, 150, 7), desks(470, 350, 7), desks(70, 470, 8), desks(70, 570, 8), desks(500, 470, 10), desks(500, 570, 10),
  ...[[300, 200], [620, 260], [620, 520], [440, 600]].map(([x, y]) => `<rect x="${x}" y="${y}" width="14" height="14" fill="${INK}"/>`),
  text(290, 160, 15, "Zone A", "#454545", 700), text(480, 290, 15, "Zone B", "#454545", 700), text(70, 535, 15, "Zone C", "#454545", 700), text(870, 480, 15, "Zone D", "#454545", 700),
  drop(70, 220), thermo(70, 262), drop(660, 250), thermo(660, 290), drop(320, 510), thermo(200, 510), drop(850, 515), thermo(850, 560),
  band(1020, 0, 580, 80, "#FFF3DF"), text(1034, 32, 17, "Total Consumption"),
  tile(1032, 92, 176, 90), tile(1220, 92, 176, 90), tile(1408, 92, 176, 90), text(1046, 120, 14, "SDB 1", "#646465"), text(1234, 120, 14, "SDB 2", "#646465"), text(1422, 120, 14, "DG 1", "#646465"),
  band(1020, 300, 580, 48, "#FFE5EE"), text(1034, 330, 15, "VRV"),
  tile(1032, 360, 276, 70), tile(1320, 360, 276, 70), text(1048, 401, 16, "VRV 1", "#646465"), text(1336, 401, 16, "VRV 2", "#646465"),
  band(1020, 560, 580, 48, "#E7F6FE"), text(1034, 590, 15, "AHU CSU"),
  tile(1032, 620, 276, 70), tile(1320, 620, 276, 70), text(1048, 661, 16, "AHU 1", "#646465"), text(1336, 661, 16, "AHU 2", "#646465"),
]);

/** Another floor: nearly square, two zones side by side, one card. */
export const squareFloor = () => svg([
  band(0, 0, 1600, 900, "#FFFFFF"),
  `<rect x="160" y="60" width="280" height="760" fill="#E5FEEB"/>`, `<rect x="470" y="60" width="380" height="760" fill="#E5F0FE"/>`,
  wall("M150 50 H860 V830 H150 Z", 9), wall("M455 55 V300"), wall("M455 340 V825"),
  meeting(520, 160, 160, 5), desks(180, 140, 7), desks(180, 320, 7), desks(180, 500, 7), desks(180, 680, 7), desks(500, 420, 9), desks(500, 560, 9), desks(500, 700, 9),
  text(260, 100, 16, "North Wing", "#454545", 700), text(620, 100, 16, "South Wing", "#454545", 700),
  drop(180, 220), thermo(300, 220), drop(520, 300), thermo(640, 300),
  band(1020, 0, 580, 80, "#FFF3DF"), text(1034, 32, 17, "Total Consumption"),
  tile(1032, 92, 176, 90), tile(1220, 92, 176, 90), tile(1408, 92, 176, 90), text(1046, 120, 14, "EB Meter", "#646465"), text(1234, 120, 14, "DG Meter", "#646465"), text(1422, 120, 14, "UPS Meter", "#646465"),
]);
