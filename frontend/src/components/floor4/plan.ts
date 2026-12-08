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

export const FLOOR4_ZONE_AREAS: { id: CalloutId; label: string; color: string; d: string }[] = [
  { id: "zoneF", label: "Zone F", color: "#FF7C30", d: "M299.5 340.5H52.5V477H163.5V508.5H191.5V470H299.5V340.5Z" },
  { id: "zoneE", label: "Zone E", color: "#B87B00", d: "M769.5 340.5H305V477H276.5V574H438V510H769.5V340.5Z" },
  { id: "zoneD", label: "Zone D", color: "#3086FF", d: "M1193 340.5H772.291V565.5H869.5V594H954V510.35H1063.5V483.5H1144.5V522H1193V340.5Z" },
  { id: "zoneC", label: "Zone C", color: "#0A8A26", d: "M1210 659V783H773V570H867V597.5H954.75V625.5H1042.5V659H1210Z" },
  { id: "zoneB", label: "Zone B", color: "#A530FF", d: "M768.5 625V783H363V578H438V625H768.5Z" },
  { id: "zoneA", label: "Zone A", color: "#FF3030", d: "M359 578V783H53.6163L52 625H85.5V659.5H165V625H276.5V578H359Z" },
];

export const FLOOR4_PLAN = { image: FLOOR4_PLAN_IMAGE, boxes: FLOOR4_CALLOUTS, areas: FLOOR4_ZONE_AREAS, name: "4th floor" };
