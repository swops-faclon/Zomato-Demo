/**
 * The 5th-floor plan as the pages draw it. With nothing saved in EDIT FLOOR LAYOUT it is the
 * built-in drawing; an organisation's own zones and picture are put over it.
 */
import { LEGEND, type FloorPlanDrawing } from "@/components/dashboard/FloorPlan";
import { BUILT_IN_ZONES, CALLOUTS, FLOOR5_ZONE_BOX, sameArea, ZONE_AREAS, type Floor5Zone } from "@/services/dashboard/floor5Plan";
import type { CalloutId, DashboardData } from "@/services/dashboard/types";

export const FLOOR5_PLAN_IMAGE = "/dashboard/floorplan-base.svg";

export const floor5Path = (area: [number, number][]) => `M${area.map((p) => `${p[0]} ${p[1]}`).join("L")}Z`;

/** True while a zone's boundary is the one the built-in picture draws. */
export const builtInArea = (zone: Pick<Floor5Zone, "id" | "area">) => sameArea(zone.area, BUILT_IN_ZONES.find((f) => f.id === zone.id)?.area);

/**
 * The zones named over the plan: the built-in names in their own order, without a zone that was
 * removed and with the new name of a renamed one; then the zones that were added.
 */
function floor5Legend(bounded: Floor5Zone[]): { label: string; color: string }[] {
  const kept = LEGEND.flatMap((entry) => {
    const zone = bounded.find((z) => z.id === entry.id);
    if (!zone) return [];
    const first = BUILT_IN_ZONES.find((f) => f.id === zone.id);
    return [{ label: zone.title === first?.title ? entry.label : zone.title, color: zone.color === first?.color ? entry.color : zone.color }];
  });
  return [...kept, ...bounded.filter((z) => !LEGEND.some((entry) => entry.id === z.id)).map((z) => ({ label: z.title, color: z.color }))];
}

/** The drawing of the organisation's own plan; undefined while it is the built-in one. */
export function floor5Drawing(plan: DashboardData["plan"]): FloorPlanDrawing | undefined {
  if (!plan || (!plan.zones && !plan.image)) return undefined;
  const zones: Floor5Zone[] = plan.zones ?? BUILT_IN_ZONES;
  const bounded = zones.filter((z) => z.area.length >= 3);
  return {
    image: plan.image ?? FLOOR5_PLAN_IMAGE,
    name: "5th floor",
    // A built-in box keeps its own size (the battery room's is taller); an added zone has the size of a zone's box.
    boxes: zones.map((z) => {
      const first = CALLOUTS.find((c) => c.id === z.id);
      return { id: z.id as CalloutId, title: z.title, color: z.color, x: z.x, y: z.y, width: first?.width ?? FLOOR5_ZONE_BOX.width, height: first?.height ?? FLOOR5_ZONE_BOX.height };
    }),
    // A boundary that the picture does not draw (a changed one, or any one over a picture of the user's own) is drawn over it.
    areas: bounded.map((z) => {
      const first = builtInArea(z) ? ZONE_AREAS.find((a) => a.id === z.id) : undefined;
      return { id: z.id as CalloutId, label: z.title, color: z.color, d: first?.d ?? floor5Path(z.area), outline: !!plan.image || !first };
    }),
    ...(plan.zones ? { legend: floor5Legend(bounded) } : {}),
  };
}
