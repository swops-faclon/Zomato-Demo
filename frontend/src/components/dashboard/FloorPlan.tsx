import type { ReactNode } from "react";
import type { CalloutData, CalloutId, DashboardData } from "@/services/dashboard/types";
import { leakStatus } from "@/services/dashboard/zone";
import { formatWithUnit } from "./format";
import { ICONS, type IconName } from "./icons";
import { Panel } from "./Panel";

// The drawing area of the design, in the design file's own coordinates.
export const VIEW = { x: 10, y: 318, width: 1226, height: 502 };

const LEGEND = [
  { label: "Zone F", color: "#EC6701" },
  { label: "Zone E", color: "#E99C00" },
  { label: "Zone D", color: "#1A76F9" },
  { label: "Zone C", color: "#0CAA2F" },
  { label: "Zone B", color: "#8501EB" },
  { label: "Zone A", color: "#D92D20" },
];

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
  const rows: { icon: IconName; text: string }[] = [];
  if (data?.humidity) {
    rows.push({ icon: "droplet", text: formatWithUnit(data.humidity.value, data.humidity.unit || "%") });
  }
  if (data?.hydrogen) {
    rows.push({ icon: "hydrogen", text: formatWithUnit(data.hydrogen.value, data.hydrogen.unit, 2) });
  }
  if (data?.temperature) {
    rows.push({ icon: "thermo", text: formatWithUnit(data.temperature.value, data.temperature.unit || "°C") });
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
      {rows.map((row, i) => (
        <Row key={row.icon} icon={row.icon} text={row.text} x={left} y={box.y + 36 + i * 26.7} />
      ))}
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

/** What is drawn for one floor: its picture, its zone outlines and its boxes. */
export interface FloorPlanDrawing {
  image: string;
  boxes: CalloutBox[];
  /** `outline`: the boundary is not in the picture, so it is drawn over it. */
  areas: ((typeof ZONE_AREAS)[number] & { outline?: boolean })[];
  name: string;
  /** The zones named over the plan; left out, the 5th floor's. */
  legend?: { label: string; color: string }[];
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
  const legend = (
      <ul className="mb-3 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 self-start rounded-lg border border-[#E3E3E3] px-4 py-2 text-[14px] text-[#323232]">
          <li>Zones:</li>
          {(plan.legend ?? LEGEND).map((zone) => (
            <li key={zone.label} className="flex items-center gap-1.5">
              <span
                className="flex h-[0.9375rem] w-[0.9375rem] items-center justify-center rounded-full border-2"
                style={{ borderColor: zone.color }}
              >
                <span className="h-[0.375rem] w-[0.375rem] rounded-full" style={{ background: zone.color }} />
              </span>
              {zone.label}
            </li>
          ))}
        </ul>
  );
  return (
    <Panel testId="floor-plan" className="flex-1 !p-5">
      {action ? (
        <div className="mb-3 flex shrink-0 items-start justify-between gap-3 [&>ul]:mb-0">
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
        </svg>
      </div>
    </Panel>
  );
}
