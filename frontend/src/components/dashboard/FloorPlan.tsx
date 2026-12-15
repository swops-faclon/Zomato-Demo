import type { ReactNode } from "react";
import type { CalloutData, CalloutId, DashboardData } from "@/services/dashboard/types";
import { leakStatus } from "@/services/dashboard/zone";
import { formatWithUnit } from "./format";
import { ICONS, type IconName } from "./icons";
import { Panel } from "./Panel";
import { CALLOUTS, VIEW, ZONE_AREAS, type CalloutBox } from "@/services/dashboard/floor5Plan";

// The drawing itself (boxes, outlines, drawing area) is plain data in services/dashboard/floor5Plan.
export { CALLOUTS, VIEW, ZONE_AREAS, type CalloutBox };

/** The zones named over the built-in plan. */
export const LEGEND: { id?: string; label: string; color: string }[] = [
  { id: "zoneF", label: "Zone F", color: "#EC6701" },
  { id: "zoneE", label: "Zone E", color: "#E99C00" },
  { id: "zoneD", label: "Zone D", color: "#1A76F9" },
  { id: "zoneC", label: "Zone C", color: "#0CAA2F" },
  { id: "zoneB", label: "Zone B", color: "#8501EB" },
  { id: "zoneA", label: "Zone A", color: "#D92D20" },
];

/** Size of a leak-status picture and where the badge sits inside it. */
const LEAK_BADGE = { imageWidth: 116, imageHeight: 57, left: 11.25, top: 11.25, width: 93, height: 34 };

const ICON_FILL: Record<string, string> = { droplet: "#305EFF", thermo: "#D92D20", hydrogen: "#1291D0" };

function Row({ icon, text, x, y }: { icon: IconName; text: string; x: number; y: number }) {
  const { origin, d } = ICONS[icon];
  return (
    <g>
      <path d={d} fill={ICON_FILL[icon]} transform={`translate(${x - origin[0]} ${y - origin[1]})`} />
      <text x={x + 26} y={y + 14.5} fontSize={14} fontWeight={600} fill="#2B2B2B">
        {text}
      </text>
    </g>
  );
}

function Callout({ box, data, onClick }: { box: CalloutBox; data: CalloutData | undefined; onClick?: () => void }) {
  const left = box.x + 12;
  const rows: { icon: IconName; text: string; image?: string | null }[] = [];
  if (data?.humidity) {
    rows.push({ icon: "droplet", text: formatWithUnit(data.humidity.value, data.humidity.unit || "%"), image: data.humidity.image });
  }
  if (data?.hydrogen) {
    rows.push({ icon: "hydrogen", text: formatWithUnit(data.hydrogen.value, data.hydrogen.unit, 2) });
  }
  if (data?.temperature) {
    rows.push({ icon: "thermo", text: formatWithUnit(data.temperature.value, data.temperature.unit || "°C"), image: data.temperature.image });
  }
  const leak = data?.leakZones;
  const status = leakStatus(leak?.[0] ?? null);

  return (
    <g data-testid={`callout-${box.id}`} onClick={onClick} className={onClick ? "cursor-pointer" : undefined}>
      <rect
        x={box.x + 0.5}
        y={box.y + 0.5}
        width={box.width - 1}
        height={box.height - 1}
        rx={3.5}
        fill="white"
        stroke={box.color}
        filter="url(#callout-shadow)"
      />
      <text x={left + 1} y={box.y + 25} fontSize={13} fontWeight={700} fill={box.color}>
        {box.title}
      </text>
      {rows.map((row, i) =>
        row.image === undefined ? (
          <Row key={row.icon} icon={row.icon} text={row.text} x={left} y={box.y + 36 + i * 26.7} />
        ) : row.image ? (
          // Image mode of the reading (another floor's EDIT): its image in the row's place, fitted and not stretched.
          <image key={row.icon} data-testid="element-image" href={row.image} x={left} y={box.y + 34 + i * 26.7} width={box.width - 24} height={24} preserveAspectRatio="xMinYMid meet" />
        ) : null,
      )}
      {leak && leak[0] !== null && leak[0] !== undefined ? (
        // Water-leak detector: the status picture for its D0 value (1 Healthy … 4 Alarm).
        status && status !== "unknown" ? (
          <image
            data-status={status}
            href={`/dashboard/leak-${status}.svg`}
            // The picture has a transparent margin for its shadow; the badge inside it is centred in the box.
            x={box.x + (box.width - LEAK_BADGE.width) / 2 - LEAK_BADGE.left}
            y={box.y + 34 - LEAK_BADGE.top}
            width={LEAK_BADGE.imageWidth}
            height={LEAK_BADGE.imageHeight}
          />
        ) : (
          <text data-status="unknown" x={left + 1} y={box.y + 58} fontSize={14} fontWeight={600} fill="#646465">
            Unknown
          </text>
        )
      ) : null}
    </g>
  );
}

/** "Zones:" and each zone's name in its colour, above a floor plan. */
export function ZoneLegend({ zones, testId }: { zones: { label: string; color: string }[]; testId?: string }) {
  return (
    <ul data-testid={testId} className="mb-3 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 self-start rounded-lg border border-[#E3E3E3] px-4 py-2 text-[14px] text-[#323232]">
      <li>Zones:</li>
      {zones.map((zone) => (
        <li key={zone.label} className="flex items-center gap-1.5">
          <span className="flex h-[0.9375rem] w-[0.9375rem] items-center justify-center rounded-full border-2" style={{ borderColor: zone.color }}>
            <span className="h-[0.375rem] w-[0.375rem] rounded-full" style={{ background: zone.color }} />
          </span>
          {zone.label}
        </li>
      ))}
    </ul>
  );
}

/** What is drawn for one floor: its picture, its zone outlines and its boxes. */
export interface FloorPlanDrawing {
  image: string;
  boxes: CalloutBox[];
  /** `outline`: the boundary is not in the picture, so it is drawn over it. */
  areas: ((typeof ZONE_AREAS)[number] & { outline?: boolean })[];
  name: string;
  /** The zones named over the plan; left out, the 5th floor's. */
  legend?: { label: string; color: string }[];
  /** The equipment that has a place on the plan: a marker with its name. */
  markers?: { id: string; label: string; short: string; color: string; x: number; y: number }[];
  /** Said in place of the zone names when the plan has no zone yet. */
  title?: string;
}
const FLOOR5_PLAN: FloorPlanDrawing = { image: "/dashboard/floorplan-base.svg", boxes: CALLOUTS, areas: ZONE_AREAS, name: "5th floor" };

/** Floor plan of a floor (the 5th unless another drawing is given) with a callout for every zone and room. */
export function FloorPlan({
  callouts,
  onZoneClick,
  plan = FLOOR5_PLAN,
  action,
}: {
  /** A button of the floor's own page, at the right of the zone names. */
  action?: ReactNode;
  callouts: DashboardData["callouts"];
  /** The drawing of another floor; left out, the 5th floor's. */
  plan?: FloorPlanDrawing;
  /** Called with the zone or room that was clicked: anywhere inside a zone's boundary, or on any box. */
  onZoneClick?: (id: CalloutId) => void;
}) {
  const legend = plan.legend && plan.legend.length === 0 && plan.title ? (
      <p data-testid="floor-plan-title" className="mb-3 min-w-0 self-start truncate rounded-lg border border-[#E3E3E3] px-4 py-2 text-[14px] font-semibold text-[#323232]">{plan.title}</p>
  ) : (
      <ZoneLegend zones={plan.legend ?? LEGEND} />
  );
  return (
    <Panel testId="floor-plan" className="flex-1 !p-5">
      {action ? (
        <div className="mb-3 flex shrink-0 flex-wrap items-start justify-between gap-3 [&>p]:mb-0 [&>ul]:mb-0 [&>ul]:min-w-0 [&>ul]:shrink">
          {legend}
          {action}
        </div>
      ) : (
        legend
      )}
      <div className="min-h-0 flex-1 max-lg:aspect-[1226/502] max-lg:flex-none">
        <svg
          viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
          preserveAspectRatio="xMidYMid meet"
          className="h-full w-full"
          role="img"
          aria-label="Floor plan with zone temperature and humidity"
        >
          <defs>
            <filter id="callout-shadow" x="-10%" y="-10%" width="120%" height="130%">
              <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodOpacity="0.18" />
            </filter>
          </defs>
          <image
            href={plan.image}
            x={VIEW.x}
            y={VIEW.y}
            width={VIEW.width}
            height={VIEW.height}
          />
          {plan.areas.map((area) => (area.outline ? <path key={`outline-${area.id}`} d={area.d} data-testid={`zone-outline-${area.id}`} fill={area.color} fillOpacity={0.12} stroke={area.color} strokeWidth={1.5} pointerEvents="none" /> : null))}
          {onZoneClick
            ? plan.areas.map((area) => (
                <path
                  key={area.id}
                  d={area.d}
                  data-testid={`zone-area-${area.id}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Open ${area.label} details`}
                  onClick={() => onZoneClick(area.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onZoneClick(area.id);
                    }
                  }}
                  // Invisible until pointed at: the drawing underneath already shows the zone.
                  fill={area.color}
                  className="cursor-pointer outline-none transition-[fill-opacity] [fill-opacity:0] hover:[fill-opacity:0.15] focus-visible:[fill-opacity:0.15]"
                />
              ))
            : null}
          {plan.boxes.map((box) => (
            <Callout
              key={box.id}
              box={box}
              data={callouts[box.id]}
              onClick={onZoneClick ? () => onZoneClick(box.id) : undefined}
            />
          ))}
          {(plan.markers ?? []).map((m) => (
            <g key={m.id} data-testid={`plan-marker-${m.id}`} data-x={m.x} data-y={m.y} pointerEvents="none">
              <title>{m.label}</title>
              <circle cx={m.x} cy={m.y} r={9} fill={m.color} stroke="white" strokeWidth={2.5} />
              <text x={m.x} y={m.y + 3.8} fontSize={10} fontWeight={700} fill="white" textAnchor="middle">{m.short}</text>
              <text x={m.x + 14} y={m.y + 4} fontSize={11.5} fontWeight={700} fill="#192839" stroke="white" strokeWidth={3} paintOrder="stroke">{m.label}</text>
            </g>
          ))}
        </svg>
      </div>
    </Panel>
  );
}
