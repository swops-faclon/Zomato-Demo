"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ElementPicture } from "@/components/dashboard/ElementPicture";
import { formatNumber } from "@/components/dashboard/format";
import { ICONS } from "@/components/dashboard/icons";
import { useMayHere } from "@/components/floors/useMayHere";
import { areaHumidityWidget, areaWidget, type DesignArea, type DesignReading, type DesignStatus, type FloorDesign } from "@/services/dashboard/design";
import type { Floor4Mapping, Floor4Values } from "@/services/dashboard/floor4";
import type { YogaLocation } from "@/services/dashboard/types";
import { temperatureStatus } from "@/services/dashboard/zone";
import { zoneAccent } from "@/services/dashboard/zoneColors";
import { DesignedCard, type DesignPopups, type OpenTrend, type Shown } from "./DesignedCard";
import { along, boxAt, even, fitTo, fitWhole, pinned, type Box, type Fit } from "./designFit";

const STATUS_COLOR: Record<DesignStatus, string> = { cold: "#2950DA", normal: "#00A251", hot: "#D92D20" };
const STATUS_NAME: Record<DesignStatus, string> = { cold: "Cool", normal: "Normal", hot: "Hot" };
const NOT_MAPPED = "#B8C0CC";
/** The icons of a reading box the page draws, as on the 5th floor's zone boxes. */
const READING_ICON = { temperature: { icon: ICONS.thermo, fill: "#D92D20" }, humidity: { icon: ICONS.droplet, fill: "#305EFF" } } as const;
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
  planTool,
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
  /** A button of the floor plan, shown in its card when the design draws one around it (at the right of the legend's row). */
  planTool?: ReactNode;
}) {
  const { edit: mayEdit } = useMayHere();
  const space = useRef<HTMLDivElement>(null);
  // How the design is laid on the page (fitTo); null until the space is measured.
  const [measured, setMeasured] = useState<Fit | null>(null);
  const { frame } = design;
  const plan = design.plan;
  const [planX, planY, planW, planH] = plan ? [plan.x, plan.y, plan.w, plan.h] : [0, 0, 0, 0];
  const hasPlan = !!plan;
  // A design whose plan has a card of its own is drawn whole, in its own proportions (fitWhole).
  const { planCard, legend } = design;
  useEffect(() => {
    const el = space.current;
    if (!el) return;
    const measure = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      const wide = window.matchMedia("(min-width: 1024px)").matches && height > 120;
      const next = (wide && planCard && plan ? fitWhole(width, height, frame, planCard.box, plan, legend?.box ?? null) : null) ?? fitTo(width, height, { w: frame.w, h: frame.h }, hasPlan ? { x: planX, y: planY, w: planW, h: planH } : null, wide) ?? { k: 1, x: even(1), y: even(1), w: frame.w, h: frame.h, left: 0 };
      setMeasured((now) => (now && JSON.stringify(now) === JSON.stringify(next) ? now : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [frame, hasPlan, plan, planCard, legend, planX, planY, planW, planH]);
  const fit: Fit = measured ?? { k: 1, x: even(1), y: even(1), w: frame.w, h: frame.h, left: 0 };
  useEffect(() => {
    if (!onPlanPlace) return;
    onPlanPlace(measured && plan ? { left: Math.round(measured.left + (measured.plan?.left ?? along(measured.x, plan.x))), width: Math.round(plan.w * (measured.plan?.k ?? measured.k)) } : null);
  }, [measured, plan, onPlanPlace]);
  // The plan, its zones, names and reading boxes are drawn as one at the drawing's scale, from the plan's place on the page.
  const planBox: Box = plan ?? { x: 0, y: 0, w: frame.w, h: frame.h };

  const colorOf = (status: DesignStatus) => design.legend?.items.find((i) => i.status === status)?.color ?? STATUS_COLOR[status];
  const reading = (id: string) => (mapping[id] ? values[id] : undefined);
  const shown: Shown = (id, unit = "", digits) => {
    // Image mode (EDIT): the element's image is shown in place of a value.
    const image = values[id]?.image;
    if (image !== undefined) return { text: "", tone: "image", image, title: image ? "Shows an image." : "No condition is met, so no image is shown." };
    if (!mapping[id]) return { text: "—", tone: "empty" as const, title: mayEdit ? "Not mapped yet: map it to a device and sensor with EDIT." : "Not mapped yet." };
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
        {planCard ? <div data-testid="design-plan-card" style={{ ...boxAt(fit, 0, 0, planCard.box), background: planCard.fill ?? undefined, border: planCard.border ? `1px solid ${planCard.border}` : undefined, borderRadius: planCard.radius * fit.k }} /> : null}
        <div data-testid="design-plan-layer" data-scale={fit.plan?.k ?? fit.k} style={{ position: "absolute", left: fit.plan?.left ?? along(fit.x, planBox.x), top: fit.plan?.top ?? along(fit.y, planBox.y), width: planBox.w, height: planBox.h, transform: `scale(${fit.plan?.k ?? fit.k})`, transformOrigin: "top left" }}>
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
                {planCard && a.slots ? null : <span aria-hidden style={{ position: "absolute", left: 2, top: 4 + line / 2 - 5, width: 10, height: 10, borderRadius: "50%", background: color, boxShadow: "0 0 0 2px #fff" }} />}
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
            <div style={{ ...pinned(fit, design.legend.box, { left: 0, top: 0 }, design.legend.box.h), height: design.legend.box.h, display: "flex", alignItems: "center", gap: 12, padding: "0 14px", fontSize: design.legend.text.size, fontWeight: design.legend.text.weight, color: design.legend.text.color, whiteSpace: "nowrap" }}>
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
        {planTool && planCard ? (
          // On the legend's row, at the right of the plan's card, as on the 5th floor.
          <div data-testid="design-plan-tool" style={{ position: "absolute", right: fit.w - along(fit.x, planCard.box.x + planCard.box.w) + 14, top: legend && legend.box.y < planBox.y ? along(fit.y, legend.box.y + legend.box.h / 2) : along(fit.y, planCard.box.y) + 24, transform: "translateY(-50%)" }}>{planTool}</div>
        ) : null}
        {design.sections.map((s) => (
          <DesignedCard key={s.id} fit={fit} section={s} shown={shown} values={values} mapping={mapping} live={live} yoga={yoga} earlierLabel={earlierLabel} onOpen={onOpen} popups={popups} />
        ))}
      </div>
    </div>
  );
}
