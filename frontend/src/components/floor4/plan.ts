/**
 * The 4th-floor plan, as drawn in its layout drawing (the drawing's own coordinates, the same
 * drawing area as the 5th floor's): the picture, the outline of each zone and each zone's box.
 */
import type { CalloutBox } from "@/components/dashboard/FloorPlan";
import { FLOOR4_LAYOUT, FLOOR4_ZONE_BOX, type Floor4Layout } from "@/services/dashboard/floor4";
import type { CalloutId } from "@/services/dashboard/types";

export const FLOOR4_PLAN_IMAGE = "/dashboard/floorplan-4.svg";

/** The box of each zone of a layout. */
export const floor4Boxes = (zones: Floor4Layout["zones"]): CalloutBox[] => zones.map((z) => ({ id: z.id, title: z.title, color: z.color, x: z.x, y: z.y, ...FLOOR4_ZONE_BOX }));

export const FLOOR4_CALLOUTS: CalloutBox[] = floor4Boxes(FLOOR4_LAYOUT.zones);

const same = (a: [number, number][], b: [number, number][] | undefined) => !!b && a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);

/**
 * The boundary of each zone that has one, as the plan draws and presses it. A boundary that is not
 * the first-drawn one of its zone is not in the first picture, so it is drawn (`outline`).
 */
export const floor4Areas = (zones: Floor4Layout["zones"]): { id: CalloutId; label: string; color: string; d: string; outline?: boolean }[] =>
  zones
    .filter((z) => z.area.length >= 3)
    .map((z) => ({
      id: z.id,
      label: z.title,
      color: z.areaColor ?? z.color,
      d: `M${z.area.map((p) => `${p[0]} ${p[1]}`).join("L")}Z`,
      outline: !same(z.area, FLOOR4_LAYOUT.zones.find((f) => f.id === z.id)?.area),
    }));

export const FLOOR4_ZONE_AREAS = floor4Areas(FLOOR4_LAYOUT.zones);

export const FLOOR4_PLAN = { image: FLOOR4_PLAN_IMAGE, boxes: FLOOR4_CALLOUTS, areas: FLOOR4_ZONE_AREAS, name: "4th floor" };
