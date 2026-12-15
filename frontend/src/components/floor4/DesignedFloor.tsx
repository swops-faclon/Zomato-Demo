"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { RunStatusBadge } from "@/components/dashboard/AhuCsuCard";
import { ElementPicture } from "@/components/dashboard/ElementPicture";
import { formatNumber } from "@/components/dashboard/format";
import { ICONS } from "@/components/dashboard/icons";
import { StatusSummary } from "@/components/dashboard/StatusSummary";
import { areaHumidityWidget, areaWidget, designUnitKind, isStatusUnit, type DesignArea, type DesignItem, type DesignReading, type DesignSection, type DesignStatus, type DesignUnitKind, type FloorDesign } from "@/services/dashboard/design";
import type { Floor4Mapping, Floor4Values } from "@/services/dashboard/floor4";
import { runState, upsState, type RunState } from "@/services/dashboard/runStatus";
import type { YogaLocation } from "@/services/dashboard/types";
import { temperatureStatus } from "@/services/dashboard/zone";
import { zoneAccent } from "@/services/dashboard/zoneColors";

/** A trend pop-up: its title and the elements it draws (id, name, unit). */
export type OpenTrend = (title: string, parts: [id: string, label: string, unit: string][]) => void;

/** The 5th floor's pop-ups, opened by the page: a name on the plan (zone), a tile of an energy card (meter), a unit. */
export interface DesignPopups {
  onArea: (id: string) => void;
  onMeter: (id: string) => void;
  /** Opens the unit's own pop-up; false when it has none, and its trend opens. */
  onUnit: (id: string, kind: DesignUnitKind) => boolean;
}

const STATUS_COLOR: Record<DesignStatus, string> = { cold: "#2950DA", normal: "#00A251", hot: "#D92D20" };
const STATUS_NAME: Record<DesignStatus, string> = { cold: "Cool", normal: "Normal", hot: "Hot" };
const NOT_MAPPED = "#B8C0CC";
/** The icons of a reading box the page draws, as on the 5th floor's zone boxes. */
const READING_ICON = { temperature: { icon: ICONS.thermo, fill: "#D92D20" }, humidity: { icon: ICONS.droplet, fill: "#305EFF" } } as const;
/** Where a line of text starts: the design gives the top of its letters, the page the top of the line. */
const textTop = (y: number, size: number) => y - size * 0.17;

/**
 * How the design is laid on the page along one direction (across or down): the floor plan's span keeps the drawing's
 * own scale, the spans before and after it (the cards beside, above or under the plan) take the rest of the room.
 */
interface Axis {
  /** Where the plan starts and ends along this direction, in the design's pixels. */
  a: number;
  b: number;
  /** Page pixels per design pixel inside the plan's span, and outside it. */
  inside: number;
  outside: number;
}
/**
 * The design on the page: `k` is the drawing's scale, the same across and down (the plan, its zones, every text,
 * icon and badge are drawn at it, so nothing is stretched); the boxes (cards, tiles, the legend) are placed and sized
 * by `x` and `y`, which also share out the room the drawing does not take, so the design fills its space.
 */
interface Fit {
  k: number;
  x: Axis;
  y: Axis;
  /** The size the design takes on the page, and where it starts across (in the middle when it cannot fill). */
  w: number;
  h: number;
  left: number;
}
const along = (ax: Axis, v: number) => (v <= ax.a ? v * ax.outside : v <= ax.b ? ax.a * ax.outside + (v - ax.a) * ax.inside : ax.a * ax.outside + (ax.b - ax.a) * ax.inside + (v - ax.b) * ax.outside);
const even = (k: number): Axis => ({ a: 0, b: 0, inside: k, outside: k });
/** A part of the page that is not the plan is not stretched to fill when it is this small a share of the design: the design is centred instead. */
const SPARE_MIN = 0.1;

/**
 * The design fitted to a space of `width` × `height`. Wide screen: it fills the space, width and height; the plan keeps
 * its proportions at the largest scale that fits, and the cards beside it (across) or above and under it (down) are made
 * wider or taller to take the rest. Narrow screen: one scale, the width of the space, and the page scrolls.
 */
function fitTo(width: number, height: number, frame: { w: number; h: number }, plan: { x: number; y: number; w: number; h: number } | null | undefined, wide: boolean): Fit | null {
  const sx = width / frame.w;
  const sy = height / frame.h;
  if (!(sx > 0 && sy > 0 && Number.isFinite(sx) && Number.isFinite(sy))) return null;
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  const span = (lo: number, len: number, total: number) => ({ a: clamp(lo, total), b: clamp(lo + len, total) });
  let k = sx;
  let x = even(sx);
  let y = even(sx);
  if (wide && !plan) {
    // No plan: only boxes, which can take any proportions; their texts are drawn at one scale.
    k = Math.min(sx, sy);
    x = even(sx);
    y = even(sy);
  } else if (wide && plan) {
    const across = sx >= sy;
    k = Math.min(sx, sy);
    const s = across ? span(plan.x, plan.w, frame.w) : span(plan.y, plan.h, frame.h);
    const total = across ? frame.w : frame.h;
    const spare = total - (s.b - s.a);
    const outside = spare >= total * SPARE_MIN ? ((across ? width : height) - (s.b - s.a) * k) / spare : k;
    const fill = { ...s, inside: k, outside: Math.max(k, outside) };
    x = across ? fill : even(k);
    y = across ? even(k) : fill;
  }
  const w = along(x, frame.w);
  const h = along(y, frame.h);
  return { k, x, y, w, h, left: Math.max(0, (width - w) / 2) };
}

type Box = { x: number; y: number; w: number; h: number };
type Place = { left?: number; right?: number; top?: number; bottom?: number };
/** A box of the design (from the top left of its parent, which starts at `ox`, `oy` in the design) on the page. */
function boxAt(fit: Fit, ox: number, oy: number, b: Box): CSSProperties {
  const X = (v: number) => along(fit.x, v);
  const Y = (v: number) => along(fit.y, v);
  return { position: "absolute", left: X(ox + b.x) - X(ox), top: Y(oy + b.y) - Y(oy), width: X(ox + b.x + b.w) - X(ox + b.x), height: Y(oy + b.y + b.h) - Y(oy + b.y) };
}
/**
 * Something drawn at the drawing's own scale (a text, an icon, a badge) in a box of the design (`parent`, in the design):
 * placed from the side of the box it is placed from in the design, and, with its height `h`, kept in the same place down.
 * Its own sizes stay the design's; it is scaled as one, so it is never stretched.
 */
function pinned(fit: Fit, parent: Box, p: Place, h?: number): CSSProperties {
  const X = (v: number) => along(fit.x, v);
  const Y = (v: number) => along(fit.y, v);
  const across: CSSProperties = p.right !== undefined ? { right: X(parent.x + parent.w) - X(parent.x + parent.w - p.right) } : { left: X(parent.x + (p.left ?? 0)) - X(parent.x) };
  const down: CSSProperties =
    p.bottom !== undefined
      ? { bottom: Y(parent.y + parent.h) - Y(parent.y + parent.h - p.bottom) }
      : h !== undefined
        ? { top: Y(parent.y + (p.top ?? 0) + h / 2) - Y(parent.y) - (h * fit.k) / 2 }
        : { top: Y(parent.y + (p.top ?? 0)) - Y(parent.y) };
  return { position: "absolute", ...across, ...down, transform: `scale(${fit.k})`, transformOrigin: `${p.right !== undefined ? "right" : "left"} ${p.bottom !== undefined ? "bottom" : "top"}` };
}

/**
 * A floor's page drawn from its uploaded design (design.ts): every card, tile, the plan, its legend and
 * the names on it in the design's own places and colours. On a wide screen it fills the space of the page, width and
 * height, with no scrolling, and nothing is stretched: the plan, its zones and every text and icon keep their
 * proportions, and the cards beside, above or under the plan take the rest of the room (`fitTo`). On a narrow screen it
 * fits the width and the page scrolls. A tile
 * or a name that is mapped (EDIT) shows the live value of its device and sensor; one that is not shows a
 * dash. As on the 5th floor: a name on the plan opens its zone pop-up (Temperature and Humidity), a meter of an
 * energy card its energy pop-up, an AHU, CSU, VRV unit or Yoga location with pop-up settings its pop-up; an AHU,
 * CSU or UPS shows ON / OFF (an OFF one lit amber) and its card counts the ON ones; a Yoga location with settings
 * shows its ON and OFF purifiers. Anything else, and an energy card's total, opens its trend chart.
 */
export function DesignedFloor({
  design,
  image,
  name,
  mapping,
  values,
  loading,
  live,
  yoga,
  earlierLabel,
  onOpen,
  popups,
  onPlanPlace,
}: {
  design: FloorDesign;
  image: string | null;
  name: string;
  mapping: Floor4Mapping;
  values: Floor4Values;
  loading: boolean;
  /** Signed in and reading: the ON / OFF counts and colours are shown. */
  live: boolean;
  /** The Yoga locations that have pop-up settings, by the tile's id. */
  yoga: Record<string, YogaLocation>;
  /** What the earlier period of the comparison is called (an energy meter is compared with it). */
  earlierLabel: string;
  onOpen: OpenTrend;
  popups: DesignPopups;
  /** Where the floor plan is across the page (from the left of this drawing, and its width, in pixels): the zones' row above it lines up with it. */
  onPlanPlace?: (place: { left: number; width: number } | null) => void;
}) {
  const space = useRef<HTMLDivElement>(null);
  // How the design is laid on the page (fitTo); null until the space is measured.
  const [measured, setMeasured] = useState<Fit | null>(null);
  const { frame } = design;
  const plan = design.plan;
  const [planX, planY, planW, planH] = plan ? [plan.x, plan.y, plan.w, plan.h] : [0, 0, 0, 0];
  const hasPlan = !!plan;
  useEffect(() => {
    const el = space.current;
    if (!el) return;
    const measure = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      const wide = window.matchMedia("(min-width: 1024px)").matches && height > 120;
      const next = fitTo(width, height, { w: frame.w, h: frame.h }, hasPlan ? { x: planX, y: planY, w: planW, h: planH } : null, wide) ?? { k: 1, x: even(1), y: even(1), w: frame.w, h: frame.h, left: 0 };
      setMeasured((now) => (now && JSON.stringify(now) === JSON.stringify(next) ? now : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [frame.w, frame.h, hasPlan, planX, planY, planW, planH]);
  const fit: Fit = measured ?? { k: 1, x: even(1), y: even(1), w: frame.w, h: frame.h, left: 0 };
  useEffect(() => {
    if (!onPlanPlace) return;
    onPlanPlace(measured && plan ? { left: Math.round(measured.left + along(measured.x, plan.x)), width: Math.round(plan.w * measured.k) } : null);
  }, [measured, plan, onPlanPlace]);
  // The plan, its zones, names and reading boxes are drawn as one at the drawing's scale, from the plan's place on the page.
  const planBox: Box = plan ?? { x: 0, y: 0, w: frame.w, h: frame.h };

  const colorOf = (status: DesignStatus) => design.legend?.items.find((i) => i.status === status)?.color ?? STATUS_COLOR[status];
  const reading = (id: string) => (mapping[id] ? values[id] : undefined);
  const shown: Shown = (id, unit = "", digits) => {
    // Image mode (EDIT): the element's image is shown in place of a value.
    const image = values[id]?.image;
    if (image !== undefined) return { text: "", tone: "image", image, title: image ? "Shows an image." : "No condition is met, so no image is shown." };
    if (!mapping[id]) return { text: "—", tone: "empty" as const, title: "Not mapped yet: map it to a device and sensor with EDIT." };
    const v = values[id];
    if (!v) return { text: loading ? "…" : "—", tone: "empty" as const, title: loading ? "Reading…" : "No reading" };
    if (v.value === null) return { text: "—", tone: "empty" as const, title: v.note || "No reading" };
    // A unit with no letter, digit or sign (IOsense keeps "." or "-" for a sensor with no unit) is not shown.
    const raw = v.unit || unit;
    const u = /[\p{L}\p{N}%°]/u.test(raw) ? raw : "";
    return { text: `${formatNumber(v.value, digits ?? (Math.abs(v.value) >= 1000 ? 0 : 2))}${u ? ` ${u}` : ""}`, tone: "value" as const, title: "" };
  };
  // What an area shows: its temperature (and status) and its humidity, and the tooltip that names them.
  const areaOf = (a: DesignArea) => {
    const id = areaWidget(a.id);
    const humidityId = areaHumidityWidget(a.id);
    const status = temperatureStatus(reading(id)?.value ?? null);
    const value = shown(id, "°C");
    // Humidity is optional: shown when it is mapped, or when the plan has a box for it.
    const humidity = mapping[humidityId] || values[humidityId]?.image || a.slots?.humidity ? shown(humidityId, "%") : null;
    const title = `${a.name} · Temperature: ${value.tone === "value" ? `${value.text}${status ? ` (${STATUS_NAME[status]})` : ""}` : value.title}${humidity ? ` · Humidity: ${humidity.tone === "value" ? humidity.text : humidity.title}` : ""}`;
    return { id, humidityId, status, color: status ? colorOf(status) : NOT_MAPPED, value, humidity, title };
  };
  // The zone under the pointer: its boundary is drawn.
  const [hover, setHover] = useState<string | null>(null);
  const zones = design.areas.filter((a) => a.zone);

  return (
    <div ref={space} data-testid="design-space" className="flex min-h-[240px] min-w-0 flex-1 justify-center overflow-auto lg:min-h-0">
      <div
        data-testid="designed-floor"
        data-cards={design.sections.length}
        data-areas={design.areas.length}
        data-scale={measured?.k ?? ""}
        style={{ position: "relative", width: fit.w, height: fit.h, background: frame.fill, visibility: measured === null ? "hidden" : "visible" }}
        className="shrink-0 overflow-hidden"
      >
        <div data-testid="design-plan-layer" style={{ position: "absolute", left: along(fit.x, planBox.x), top: along(fit.y, planBox.y), width: planBox.w, height: planBox.h, transform: `scale(${fit.k})`, transformOrigin: "top left" }}>
          {/* The design's own coordinates, from its top left; it takes no room, so it is never in the way of the cards. */}
          <div style={{ position: "absolute", left: -planBox.x, top: -planBox.y, width: 0, height: 0 }}>
          {design.plan ? (
            <div data-testid="design-plan" style={{ position: "absolute", left: design.plan.x, top: design.plan.y, width: design.plan.w, height: design.plan.h }}>
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element -- the floor's own picture, served by this app's API
                <img src={image} alt={`Floor plan of ${name}`} draggable={false} style={{ width: "100%", height: "100%", display: "block", userSelect: "none" }} />
              ) : null}
            </div>
          ) : null}
          {zones.length ? (
            // The zones of the plan, as on the 5th floor: a press anywhere in one opens its pop-up, and under the
            // pointer (or on its name or boxes) it takes its colour.
            <svg data-testid="design-zones" width={frame.w} height={frame.h} viewBox={`0 0 ${frame.w} ${frame.h}`} style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}>
              {zones.map((a) => (
                <polygon
                  key={a.id}
                  data-testid={`design-zone-${a.id}`}
                  data-name={a.name}
                  data-hover={hover === a.id}
                  points={a.zone!.outline.map(([x, y]) => `${x},${y}`).join(" ")}
                  role="button"
                  tabIndex={0}
                  aria-label={`Open ${a.name} details`}
                  fill={zoneAccent(a.zone!.color)}
                  className="cursor-pointer outline-none transition-[fill-opacity] [fill-opacity:0] hover:[fill-opacity:0.15] focus-visible:[fill-opacity:0.15]"
                  style={{ pointerEvents: "fill", fillOpacity: hover === a.id ? 0.15 : undefined }}
                  onMouseEnter={() => setHover(a.id)}
                  onMouseLeave={() => setHover((h) => (h === a.id ? null : h))}
                  onClick={() => popups.onArea(a.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      popups.onArea(a.id);
                    }
                  }}
                >
                  <title>{areaOf(a).title}</title>
                </polygon>
              ))}
            </svg>
          ) : null}
          {design.areas.map((a) => {
            const { id, humidityId, status, color, value, humidity, title } = areaOf(a);
            // A reading with a box on the plan is written in its box; the others under the name.
            const label = [a.slots?.temperature ? null : value, a.slots?.humidity ? null : humidity].flatMap((r) => (r?.tone === "value" ? [r.text] : [])).join(" · ");
            // An image of a reading that has no box on the plan is shown under the name too.
            const pictures = [a.slots?.temperature ? null : value, a.slots?.humidity ? null : humidity].flatMap((r) => (r?.image ? [r.image] : []));
            const line = Math.min(a.box.h, 16);
            return (
              <button
                key={a.id}
                type="button"
                data-testid={`design-area-${a.id}`}
                data-name={a.name}
                data-status={status ?? ""}
                data-mapped={!!mapping[id]}
                data-humidity-mapped={!!mapping[humidityId]}
                data-zone={!!a.zone}
                aria-haspopup="dialog"
                title={title}
                onClick={() => popups.onArea(a.id)}
                onMouseEnter={a.zone ? () => setHover(a.id) : undefined}
                onMouseLeave={a.zone ? () => setHover((h) => (h === a.id ? null : h)) : undefined}
                style={{ position: "absolute", left: a.box.x - 18, top: a.box.y - 4, width: a.box.w + 22, height: a.box.h + 8, background: "transparent", border: 0, padding: 0, cursor: "pointer" }}
              >
                <span aria-hidden style={{ position: "absolute", left: 2, top: 4 + line / 2 - 5, width: 10, height: 10, borderRadius: "50%", background: color, boxShadow: "0 0 0 2px #fff" }} />
                {a.showName ? (
                  // A zone whose name is not on the picture: the page writes it.
                  <span data-testid={`design-area-name-${a.id}`} style={{ position: "absolute", left: 18, top: 4, height: a.box.h, display: "flex", alignItems: "center", fontSize: Math.max(10, Math.min(16, a.box.h * 0.85)), fontWeight: 700, whiteSpace: "nowrap", color: a.zone ? zoneAccent(a.zone.color) : "#344054" }}>{a.name}</span>
                ) : null}
                {label ? (
                  <span data-testid={`design-area-value-${a.id}`} style={{ position: "absolute", left: 18, top: a.box.h + 8, fontSize: 11.5, lineHeight: "15px", fontWeight: 600, whiteSpace: "nowrap", color: status ? color : "#40566D", background: "rgba(255,255,255,0.9)", padding: "0 4px", borderRadius: 3 }}>{label}</span>
                ) : null}
                {pictures.length ? (
                  <span style={{ position: "absolute", left: 18, top: a.box.h + 8 + (label ? 16 : 0), height: 26, display: "flex", gap: 4 }}>
                    {pictures.map((src) => <ElementPicture key={src} image={src} label={a.name} style={{ height: 26, maxWidth: 90 }}>{null}</ElementPicture>)}
                  </span>
                ) : null}
              </button>
            );
          })}
          {design.areas.flatMap((a) => {
            if (!a.slots) return [];
            const info = areaOf(a);
            return (Object.keys(a.slots) as DesignReading[]).flatMap((kind) => {
              const slot = a.slots![kind];
              if (!slot) return [];
              const temperature = kind === "temperature";
              const r = temperature ? info.value : info.humidity ?? shown(info.humidityId, "%");
              // One decimal fits the boxes of a plan; the figure is made smaller when the box is narrow.
              const text = r.tone === "value" ? shown(temperature ? info.id : info.humidityId, temperature ? "°C" : "%", 1).text : r.text;
              const room = Math.max(10, slot.box.w - slot.textX - 6);
              const size = Math.max(8, Math.min(18, slot.box.h * 0.46, room / Math.max(3, text.length * 0.6)));
              return [
                <button
                  key={`${a.id}-${kind}`}
                  type="button"
                  data-testid={`design-slot-${a.id}-${kind}`}
                  data-mapped={!!mapping[temperature ? info.id : info.humidityId]}
                  data-value={r.tone === "value" ? text : ""}
                  aria-haspopup="dialog"
                  title={`${a.name} · ${temperature ? "Temperature" : "Humidity"}: ${r.tone === "value" ? `${text}${temperature && info.status ? ` (${STATUS_NAME[info.status]})` : ""}` : r.title}`}
                  onClick={() => popups.onArea(a.id)}
                  onMouseEnter={a.zone ? () => setHover(a.id) : undefined}
                  onMouseLeave={a.zone ? () => setHover((h) => (h === a.id ? null : h)) : undefined}
                  data-drawn={!!slot.drawn}
                  style={{ position: "absolute", left: slot.box.x, top: slot.box.y, width: slot.box.w, height: slot.box.h, padding: 0, cursor: "pointer", ...(slot.drawn ? { background: "#FFFFFF", border: `1px solid ${a.zone ? zoneAccent(a.zone.color) : "#D2D2D2"}`, borderRadius: 4, boxShadow: "0 1px 3px rgba(16,24,40,0.18)" } : { background: "transparent", border: 0 }) }}
                >
                  {r.image !== undefined ? (
                    <ElementPicture image={r.image} label={`${a.name} · ${temperature ? "Temperature" : "Humidity"}`} style={{ position: "absolute", left: slot.drawn ? 3 : slot.textX, top: 3, width: slot.box.w - (slot.drawn ? 8 : slot.textX + 4), height: slot.box.h - 8 }}>{null}</ElementPicture>
                  ) : slot.drawn ? (
                    // A box placed by hand: its icon is drawn by the page, as in the 5th floor's zone boxes.
                    <svg aria-hidden width={Math.min(18, slot.box.h * 0.62)} height={Math.min(18, slot.box.h * 0.62)} viewBox={`${READING_ICON[kind].icon.origin[0]} ${READING_ICON[kind].icon.origin[1]} ${READING_ICON[kind].icon.size} ${READING_ICON[kind].icon.size}`} style={{ position: "absolute", left: Math.min(8, slot.box.w * 0.08), top: "50%", transform: "translateY(-50%)" }}>
                      <path d={READING_ICON[kind].icon.d} fill={READING_ICON[kind].fill} />
                    </svg>
                  ) : null}
                  <span style={{ position: "absolute", left: slot.textX, right: 4, top: 0, bottom: 0, display: "flex", alignItems: "center", fontSize: size, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", fontVariantNumeric: "tabular-nums", color: r.tone !== "value" ? NOT_MAPPED : temperature && info.status ? info.color : "#1D2939" }}>{text}</span>
                </button>,
              ];
            });
          })}
          </div>
        </div>
        {design.legend ? (
          <div data-testid="design-legend" style={{ ...boxAt(fit, 0, 0, design.legend.box), background: design.legend.fill, border: design.legend.border ? `1px solid ${design.legend.border}` : undefined, borderRadius: design.legend.radius * fit.k, overflow: "hidden" }}>
            <div style={{ ...pinned(fit, design.legend.box, { left: 0, top: 0 }, design.legend.box.h), height: design.legend.box.h, display: "flex", alignItems: "center", gap: 12, padding: "0 14px", fontSize: design.legend.text.size, color: design.legend.text.color, whiteSpace: "nowrap" }}>
              <span>{design.legend.title}:</span>
              {design.legend.items.map((i) => (
                <span key={i.label} data-testid="design-legend-item" data-status={i.status ?? ""} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span aria-hidden style={{ width: 13, height: 13, borderRadius: "50%", border: `2px solid ${i.color}`, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                    <span style={{ width: 5, height: 5, borderRadius: "50%", background: i.color }} />
                  </span>
                  {i.label}
                </span>
              ))}
            </div>
          </div>
        ) : null}
        {design.sections.map((s) => (
          <Card key={s.id} fit={fit} section={s} shown={shown} values={values} mapping={mapping} live={live} yoga={yoga} earlierLabel={earlierLabel} onOpen={onOpen} popups={popups} />
        ))}
      </div>
    </div>
  );
}

type Shown = (id: string, unit?: string, digits?: number) => { text: string; tone: "empty" | "value" | "image"; title: string; /** Image mode: the image to show now (null: none). */ image?: string | null };

/** A figure in a tooltip, the way the tiles write it. */
const figure = (n: number) => formatNumber(n, Math.abs(n) >= 1000 ? 0 : 2);
/** An energy figure compared with the earlier period, as the 5th floor's cards compare theirs: the earlier figure and the change. */
function compared(now: number | null, before: number | null | undefined, earlierLabel: string): string {
  if (now === null || before === null || before === undefined) return "";
  const change = before === 0 ? "" : ` (${now >= before ? "▲" : "▼"} ${formatNumber((Math.abs(now - before) / Math.abs(before)) * 100, 1)}%)`;
  return ` · ${earlierLabel}: ${figure(before)} kWh${change}`;
}

/**
 * The ON / OFF state of a unit's tile, by the 5th floor's rules: an AHU or a CSU is ON at 1 and OFF at 0 (else N/A),
 * a UPS is ON from 1 up and OFF otherwise. undefined: the tile has no state to show (not such a unit, not mapped, not read yet).
 */
function stateOf(kind: DesignUnitKind | null, id: string, mapping: Floor4Mapping, values: Floor4Values): RunState | null | undefined {
  if (!isStatusUnit(kind) || !mapping[id] || !values[id] || values[id].image !== undefined) return undefined;
  return kind === "ups" ? upsState(values[id].value) : runState(values[id].value);
}

function Card({ fit, section: s, shown, values, mapping, live, yoga, earlierLabel, onOpen, popups }: { fit: Fit; section: DesignSection; shown: Shown; values: Floor4Values; mapping: Floor4Mapping; live: boolean; yoga: Record<string, YogaLocation>; earlierLabel: string; onOpen: OpenTrend; popups: DesignPopups }) {
  const energy = s.kind === "energy";
  const unit = energy ? "kWh" : "";
  // An energy card's header shows its meters added up, and the earlier period's when every one of them has it.
  const counted = s.items.filter((i) => mapping[i.id] && typeof values[i.id]?.value === "number");
  const total = counted.length ? counted.reduce((a, i) => a + (values[i.id].value as number), 0) : null;
  const earlierTotal = counted.length && counted.every((i) => typeof values[i.id].previous === "number") ? counted.reduce((a, i) => a + (values[i.id].previous as number), 0) : null;
  const kinds = s.items.map((i) => designUnitKind(s, i));
  const states = s.items.map((i, n) => stateOf(kinds[n], i.id, mapping, values));
  // The header counts the AHUs, CSUs and UPSs that are mapped and read, as the 5th floor's status cards do.
  const counts = states.filter((st): st is RunState | null => st !== undefined);
  const icon = s.head.icon;
  const tall = s.head.h >= s.head.titleY + s.head.text.size * 2.8;
  const totalSize = tall ? Math.min(26, Math.max(18, s.head.h * 0.28)) : Math.max(14, s.head.text.size);
  const totalPlace: Place = tall
    ? { left: s.head.titleX, top: s.head.titleY + s.head.text.size * 1.55 }
    : { right: icon ? s.box.w - icon.box.x + 10 : 14, top: s.head.h / 2 - totalSize * 0.6 };
  // The card's icon stays at the side of the header it is drawn at.
  const iconPlace: Place | null = icon ? { ...(icon.box.x + icon.box.w / 2 > s.box.w / 2 ? { right: s.box.w - icon.box.x - icon.box.w } : { left: icon.box.x }), top: icon.box.y } : null;
  return (
    <section data-testid={`design-card-${s.id}`} data-title={s.title} data-kind={s.kind} data-items={s.items.length} aria-label={s.title} style={{ ...boxAt(fit, 0, 0, s.box), background: s.fill, border: s.border ? `1px solid ${s.border}` : undefined, borderRadius: s.radius * fit.k, overflow: "hidden" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: along(fit.y, s.box.y + s.head.h) - along(fit.y, s.box.y), background: s.head.fill ?? undefined }}>
        <h3 style={{ ...pinned(fit, s.box, { left: s.head.titleX, top: textTop(s.head.titleY, s.head.text.size) }, s.head.text.size * 1.2), margin: 0, fontSize: s.head.text.size, lineHeight: 1.2, fontWeight: 500, color: s.head.text.color, whiteSpace: "nowrap" }}>{s.title}</h3>
        {energy ? (
          <button
            type="button"
            data-testid={`design-total-${s.id}`}
            title={`${s.title}: the meters of the card added up, over the time range${compared(total, earlierTotal, earlierLabel)}`}
            data-previous={earlierTotal ?? ""}
            onClick={() => onOpen(`${s.title} · Total`, s.items.map((i): [string, string, string] => [i.id, i.label, "kWh"]))}
            style={{ ...pinned(fit, s.box, totalPlace, totalSize * 1.2), background: "transparent", border: 0, padding: 0, cursor: "pointer", fontSize: totalSize, lineHeight: 1.2, fontWeight: 600, color: total === null ? "#A0A7B4" : "#2B2B2B", whiteSpace: "nowrap" }}
          >
            {total === null ? "—" : `${formatNumber(total, total >= 1000 ? 0 : 2)} kWh`}
          </button>
        ) : null}
        {live && counts.length ? (
          <span style={{ ...pinned(fit, s.box, { right: icon ? s.box.w - icon.box.x + 10 : 14, top: textTop(s.head.titleY, s.head.text.size) + s.head.text.size * 0.6 - 10 }, 20), display: "flex" }}>
            <StatusSummary testId={`design-summary-${s.id}`} states={counts} />
          </span>
        ) : null}
        {icon && iconPlace ? (
          // eslint-disable-next-line @next/next/no-img-element -- the card's icon as the design draws it (a small data: picture)
          <img src={icon.src} alt="" aria-hidden draggable={false} style={{ ...pinned(fit, s.box, iconPlace, icon.box.h), width: icon.box.w, height: icon.box.h }} />
        ) : null}
      </div>
      {s.items.map((item, n) => {
        const kind = kinds[n];
        const trend = () => onOpen(s.kind === "fields" ? `${s.title} · ${item.label}` : item.label, [[item.id, item.label, unit]]);
        const v = values[item.id];
        let value: ReturnType<Shown> = shown(item.id, unit);
        // A Yoga location with pop-up settings shows its purifiers ON and OFF, as the 5th floor's Yoga card.
        const place = kind === "yoga" ? yoga[item.id] : undefined;
        if (place && live) {
          const whole = place.missing === 0 && place.on !== null && place.off !== null;
          value = { text: whole ? `${place.on} ON · ${place.off} OFF` : "N/A", tone: "value", title: whole ? `${item.label}: ${place.on} ON, ${place.off} OFF of ${place.purifiers.length}` : `${item.label}: ${place.missing} purifier(s) with no recent reading, so the counts are not shown` };
        } else if (energy && value.tone === "value") {
          value = { ...value, title: `${item.label}: ${value.text}${compared(v?.value ?? null, v?.previous, earlierLabel)}` };
        }
        // A unit with its own pop-up opens it; one without opens its trend.
        const open = energy ? () => popups.onMeter(item.id) : kind ? () => { if (!popups.onUnit(item.id, kind)) trend(); } : trend;
        return <Tile key={item.id} fit={fit} section={s} item={item} value={value} state={states[n]} live={live} previous={energy ? v?.previous : undefined} onOpen={open} />;
      })}
    </section>
  );
}

function Tile({ fit, section: s, item, value, state, live, previous, onOpen }: { fit: Fit; section: DesignSection; item: DesignItem; value: ReturnType<Shown>; /** An AHU's, CSU's or UPS's ON / OFF (null: N/A); undefined: the tile shows its reading. */ state: RunState | null | undefined; live: boolean; /** An energy meter's figure for the earlier period. */ previous: number | null | undefined; onOpen: () => void }) {
  const { box, text } = item;
  // A name written in the middle of its tile has its value at the right; a name at the top has its value under it.
  const centred = Math.abs(item.labelY + text.size * 0.36 - box.h / 2) < box.h * 0.22;
  const size = centred ? Math.max(14, text.size) : Math.min(Math.max(text.size * 1.6, 18), box.h * 0.32);
  const at: Place = centred ? { right: Math.max(10, item.labelX), top: box.h / 2 - size * 0.6 } : { left: item.labelX, bottom: Math.max(8, Math.min(item.labelY, box.h * 0.2)) };
  const whole = s.box.w === box.w && s.box.h === box.h && box.x === 0 && box.y === 0;
  // The tile in the design, from its top left.
  const tile: Box = { x: s.box.x + box.x, y: s.box.y + box.y, w: box.w, h: box.h };
  // A unit that is OFF is lit amber with an outline, as on the 5th floor.
  const off = live && state === "off";
  // Image mode: the image takes the part of the tile its value has (at the right of a name in the middle, else under the name).
  const under = whole ? s.head.h + 4 : item.labelY + text.size * 1.35;
  const pictureBox: Box = centred && !whole ? { x: box.w * 0.5, y: box.h * 0.12, w: box.w * 0.5 - Math.max(10, item.labelX), h: box.h * 0.76 } : { x: whole ? s.head.titleX : item.labelX, y: under, w: box.w - 2 * (whole ? s.head.titleX : item.labelX), h: Math.max(8, box.h - under - 8) };
  return (
    <button
      type="button"
      data-testid={`design-item-${item.id}`}
      data-label={item.label}
      data-mapped={value.tone !== "empty" || value.text === "…" || state !== undefined}
      data-status={state === undefined ? "" : (state ?? "unavailable")}
      data-previous={previous ?? ""}
      onClick={onOpen}
      title={value.tone === "image" ? `${item.label}: ${value.title}` : state !== undefined ? `${item.label}: ${state ? state.toUpperCase() : "N/A"}` : value.title || `${item.label}: ${value.text}`}
      style={{ ...boxAt(fit, s.box.x, s.box.y, box), background: off ? "#FFFBEB" : whole ? "transparent" : s.tile.fill, boxShadow: off ? "inset 0 0 0 1px #FCD34D" : undefined, border: !whole && s.tile.border ? `1px solid ${s.tile.border}` : 0, borderRadius: s.tile.radius * fit.k, padding: 0, cursor: "pointer", textAlign: "left" }}
    >
      {whole ? null : <span style={{ ...pinned(fit, tile, { left: item.labelX, top: textTop(item.labelY, text.size) }, text.size * 1.2), fontSize: text.size, lineHeight: 1.2, color: text.color, whiteSpace: "nowrap" }}>{item.label}</span>}
      <ElementPicture image={value.image} label={item.label} style={{ ...boxAt(fit, tile.x, tile.y, pictureBox), objectPosition: centred && !whole ? "right center" : "left center" }}>
      <span data-testid={`design-value-${item.id}`} style={{ ...pinned(fit, tile, whole ? { left: s.head.titleX, top: s.head.h + 4 } : at, (whole ? 24 : size) * 1.2), fontSize: whole ? 24 : size, lineHeight: 1.2, fontWeight: 600, color: value.tone === "value" ? "#2B2B2B" : "#A0A7B4", whiteSpace: "nowrap", ...(state !== undefined ? { display: "flex", alignItems: "center" } : {}) }}>{state !== undefined ? <RunStatusBadge status={state} /> : value.text}</span>
      </ElementPicture>
    </button>
  );
}
