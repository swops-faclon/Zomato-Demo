import type { CalloutId } from "./types";

/**
 * The 5th-floor plan as drawn in the design: the drawing area, the box of every zone, room and
 * leak detector, and the outline of each open-office zone. Plain data, read by the page, the 3D
 * page and the services. An organisation's own zones (EDIT FLOOR LAYOUT) are put over it.
 */
// The drawing area of the design, in the design file's own coordinates.
export const VIEW = { x: 10, y: 318, width: 1226, height: 502 };

export interface CalloutBox {
  id: CalloutId;
  title: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Position, size and colour of every callout box, as drawn in the design. */
export const CALLOUTS: CalloutBox[] = [
  { id: "zoneF", title: "Zone F", color: "#EC6701", x: 27, y: 377.5, width: 120, height: 93.5 },
  { id: "serverRoom", title: "Server Room", color: "#B07703", x: 303, y: 430.5, width: 120, height: 93.5 },
  { id: "zoneE", title: "ZE", color: "#B07703", x: 470, y: 360.5, width: 120, height: 93.5 },
  { id: "serverWld", title: "Server WLD", color: "#B07703", x: 467, y: 531.5, width: 110, height: 81.7 },
  { id: "upsRoom", title: "UPS Room", color: "#3086FF", x: 779, y: 398.5, width: 120, height: 93.5 },
  { id: "zoneD", title: "ZD", color: "#3086FF", x: 941, y: 332.5, width: 120, height: 93.5 },
  { id: "upsWld", title: "UPS WLD", color: "#3086FF", x: 893, y: 517.5, width: 121, height: 81.7 },
  { id: "batteryRoom", title: "Battery Room", color: "#3086FF", x: 654, y: 563, width: 120, height: 119.5 },
  { id: "zoneA", title: "ZA", color: "#FF3030", x: 209, y: 677.5, width: 120, height: 93.5 },
  { id: "zoneB", title: "ZB", color: "#A530FF", x: 435, y: 683.5, width: 120, height: 93.5 },
  { id: "zoneC", title: "ZC", color: "#0A8A26", x: 828, y: 676.5, width: 120, height: 93.5 },
];

/**
 * Outline of each open-office zone, as drawn (the coloured boundary) in the
 * design's coordinates. The outlines do not overlap. Rooms and leak detectors
 * have no outline of their own: their box is what is clicked.
 */
export const ZONE_AREAS: { id: CalloutId; label: string; color: string; d: string }[] = [
  { id: "zoneF", label: "Zone-F (Cafeteria)", color: "#EC6701", d: "M295 356H134V444.5H180V488.25H197.5V508H267V474.5H295V356Z" },
  { id: "zoneE", label: "Zone-E", color: "#B07703", d: "M763.5 356H299V478H270.5V621H351.25V607.5H432V511H763.5V356Z" },
  { id: "zoneD", label: "Zone-D", color: "#3086FF", d: "M1036 356H766.291V579.5H800V593H862V550H948V511.35H1036V449.5H1119V386.5H1036V356Z" },
  { id: "zoneC", label: "Zone-C", color: "#0A8A26", d: "M1120 750.5H1035V784H799.5V596H864.5V553H948V626.5H1035V686H1120V750.5Z" },
  { id: "zoneB", label: "Zone-B", color: "#A530FF", d: "M796.5 583.5L795.5 784H357V611H432V626H765V583L796.5 583.5Z" },
  { id: "zoneA", label: "Zone-A", color: "#FF3030", d: "M353 784H131V691H180V626H353V784Z" },
];


/** A zone of the plan as EDIT FLOOR LAYOUT keeps it: its box at x, y and the corner points of its boundary (none: no boundary). */
export interface Floor5Zone {
  id: string;
  title: string;
  color: string;
  x: number;
  y: number;
  area: [number, number][];
}

export const FLOOR5_ZONE_BOX = { width: 120, height: 93.5 };
export const FLOOR5_ZONE_MAX = 16;
export const FLOOR5_ZONE_NAME_MAX = 30;
export const FLOOR5_AREA_MAX = 80;

/** Corner points of a boundary written as a path of M, L, H, V and Z commands (as the drawing's are). */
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

/** The built-in zones, in the order the plan draws their boxes. */
export const BUILT_IN_ZONES: Floor5Zone[] = CALLOUTS.map((box) => ({ id: box.id, title: box.title, color: box.color, x: box.x, y: box.y, area: corners(ZONE_AREAS.find((a) => a.id === box.id)?.d ?? "") }));

export const sameArea = (a: [number, number][], b: [number, number][] | undefined) => !!b && a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);
