"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { RunStatusBadge } from "@/components/dashboard/AhuCsuCard";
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
 * A floor's page drawn from its uploaded design (design.ts): every card, tile, the plan, its legend and
 * the names on it in the design's own places and colours, scaled as one to the space of the page and never
 * stretched (its proportions are the picture's): on a wide screen it is as large as fits that space, with no
 * scrolling, in the middle across; on a narrow one it fits the width and the page scrolls. A tile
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
  // The scale (the same across and down), the size the design takes on the page, and where it starts across.
  const [scale, setScale] = useState<{ x: number; y: number; w: number; h: number; left: number } | null>(null);
  const { frame } = design;
  useEffect(() => {
    const el = space.current;
    if (!el) return;
    const fit = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      // Wide screen: as large as the space under the header holds, width and height, in its own proportions (a
      // plan is never stretched), in the middle across. Narrow screen: it fits the width and the page scrolls.
      const wide = window.matchMedia("(min-width: 1024px)").matches && height > 120;
      const k = wide ? Math.min(width / frame.w, height / frame.h) : width / frame.w;
      if (!(k > 0 && Number.isFinite(k))) return setScale({ x: 1, y: 1, w: frame.w, h: frame.h, left: 0 });
      const w = frame.w * k;
      setScale({ x: k, y: k, w, h: frame.h * k, left: Math.max(0, (width - w) / 2) });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [frame.w, frame.h]);
  const plan = design.plan;
  useEffect(() => {
    if (!onPlanPlace) return;
    onPlanPlace(scale && plan ? { left: Math.round(scale.left + plan.x * scale.x), width: Math.round(plan.w * scale.x) } : null);
  }, [scale, plan, onPlanPlace]);

  const colorOf = (status: DesignStatus) => design.legend?.items.find((i) => i.status === status)?.color ?? STATUS_COLOR[status];
  const reading = (id: string) => (mapping[id] ? values[id] : undefined);
  const shown = (id: string, unit = "", digits?: number) => {
    if (!mapping[id]) return { text: "—", tone: "empty" as const, title: "Not mapped yet: map it to a device and sensor with EDIT." };
    const v = values[id];
    if (!v) return { text: loading ? "…" : "—", tone: "empty" as const, title: loading ? "Reading…" : "No reading" };
    if (v.value === null) return { text: "—", tone: "empty" as const, title: "No reading" };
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
    const humidity = mapping[humidityId] || a.slots?.humidity ? shown(humidityId, "%") : null;
    const title = `${a.name} · Temperature: ${value.tone === "value" ? `${value.text}${status ? ` (${STATUS_NAME[status]})` : ""}` : value.title}${humidity ? ` · Humidity: ${humidity.tone === "value" ? humidity.text : humidity.title}` : ""}`;
    return { id, humidityId, status, color: status ? colorOf(status) : NOT_MAPPED, value, humidity, title };
  };
  // The zone under the pointer: its boundary is drawn.
  const [hover, setHover] = useState<string | null>(null);
  const zones = design.areas.filter((a) => a.zone);

  return (
    <div ref={space} data-testid="design-space" className="flex min-h-[240px] min-w-0 flex-1 justify-center overflow-auto lg:min-h-0">
      <div style={{ width: scale?.w ?? frame.w, height: scale?.h ?? frame.h, visibility: scale === null ? "hidden" : "visible" }} className="shrink-0 overflow-hidden">
        <div data-testid="designed-floor" data-cards={design.sections.length} data-areas={design.areas.length} data-scale={scale?.x ?? ""} data-scale-y={scale?.y ?? ""} style={{ position: "relative", width: frame.w, height: frame.h, background: frame.fill, transform: `scale(${scale?.x ?? 1}, ${scale?.y ?? 1})`, transformOrigin: "top left" }}>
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
                  {slot.drawn ? (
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
          {design.legend ? (
            <div data-testid="design-legend" style={{ position: "absolute", left: design.legend.box.x, top: design.legend.box.y, width: design.legend.box.w, height: design.legend.box.h, display: "flex", alignItems: "center", gap: 12, padding: "0 14px", background: design.legend.fill, border: design.legend.border ? `1px solid ${design.legend.border}` : undefined, borderRadius: design.legend.radius, fontSize: design.legend.text.size, color: design.legend.text.color, whiteSpace: "nowrap", overflow: "hidden" }}>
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
          ) : null}
          {design.sections.map((s) => (
            <Card key={s.id} section={s} shown={shown} values={values} mapping={mapping} live={live} yoga={yoga} earlierLabel={earlierLabel} onOpen={onOpen} popups={popups} />
          ))}
        </div>
      </div>
    </div>
  );
}

type Shown = (id: string, unit?: string, digits?: number) => { text: string; tone: "empty" | "value"; title: string };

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
  if (!isStatusUnit(kind) || !mapping[id] || !values[id]) return undefined;
  return kind === "ups" ? upsState(values[id].value) : runState(values[id].value);
}

function Card({ section: s, shown, values, mapping, live, yoga, earlierLabel, onOpen, popups }: { section: DesignSection; shown: Shown; values: Floor4Values; mapping: Floor4Mapping; live: boolean; yoga: Record<string, YogaLocation>; earlierLabel: string; onOpen: OpenTrend; popups: DesignPopups }) {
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
  const totalStyle: CSSProperties = tall
    ? { left: s.head.titleX, top: s.head.titleY + s.head.text.size * 1.55 }
    : { right: icon ? s.box.w - icon.box.x + 10 : 14, top: s.head.h / 2 - totalSize * 0.6 };
  return (
    <section data-testid={`design-card-${s.id}`} data-title={s.title} data-kind={s.kind} data-items={s.items.length} aria-label={s.title} style={{ position: "absolute", left: s.box.x, top: s.box.y, width: s.box.w, height: s.box.h, background: s.fill, border: s.border ? `1px solid ${s.border}` : undefined, borderRadius: s.radius, overflow: "hidden" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: s.head.h, background: s.head.fill ?? undefined }}>
        <h3 style={{ position: "absolute", left: s.head.titleX, top: textTop(s.head.titleY, s.head.text.size), margin: 0, fontSize: s.head.text.size, lineHeight: 1.2, fontWeight: 500, color: s.head.text.color, whiteSpace: "nowrap" }}>{s.title}</h3>
        {energy ? (
          <button
            type="button"
            data-testid={`design-total-${s.id}`}
            title={`${s.title}: the meters of the card added up, over the time range${compared(total, earlierTotal, earlierLabel)}`}
            data-previous={earlierTotal ?? ""}
            onClick={() => onOpen(`${s.title} · Total`, s.items.map((i): [string, string, string] => [i.id, i.label, "kWh"]))}
            style={{ position: "absolute", ...totalStyle, background: "transparent", border: 0, padding: 0, cursor: "pointer", fontSize: totalSize, lineHeight: 1.2, fontWeight: 600, color: total === null ? "#A0A7B4" : "#2B2B2B", whiteSpace: "nowrap" }}
          >
            {total === null ? "—" : `${formatNumber(total, total >= 1000 ? 0 : 2)} kWh`}
          </button>
        ) : null}
        {live && counts.length ? (
          <span style={{ position: "absolute", right: icon ? s.box.w - icon.box.x + 10 : 14, top: textTop(s.head.titleY, s.head.text.size) + s.head.text.size * 0.6 - 10, display: "flex" }}>
            <StatusSummary testId={`design-summary-${s.id}`} states={counts} />
          </span>
        ) : null}
        {icon ? (
          // eslint-disable-next-line @next/next/no-img-element -- the card's icon as the design draws it (a small data: picture)
          <img src={icon.src} alt="" aria-hidden draggable={false} style={{ position: "absolute", left: icon.box.x, top: icon.box.y, width: icon.box.w, height: icon.box.h }} />
        ) : null}
      </div>
      {s.items.map((item, n) => {
        const kind = kinds[n];
        const trend = () => onOpen(s.kind === "fields" ? `${s.title} · ${item.label}` : item.label, [[item.id, item.label, unit]]);
        const v = values[item.id];
        let value = shown(item.id, unit);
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
        return <Tile key={item.id} section={s} item={item} value={value} state={states[n]} live={live} previous={energy ? v?.previous : undefined} onOpen={open} />;
      })}
    </section>
  );
}

function Tile({ section: s, item, value, state, live, previous, onOpen }: { section: DesignSection; item: DesignItem; value: ReturnType<Shown>; /** An AHU's, CSU's or UPS's ON / OFF (null: N/A); undefined: the tile shows its reading. */ state: RunState | null | undefined; live: boolean; /** An energy meter's figure for the earlier period. */ previous: number | null | undefined; onOpen: () => void }) {
  const { box, text } = item;
  // A name written in the middle of its tile has its value at the right; a name at the top has its value under it.
  const centred = Math.abs(item.labelY + text.size * 0.36 - box.h / 2) < box.h * 0.22;
  const size = centred ? Math.max(14, text.size) : Math.min(Math.max(text.size * 1.6, 18), box.h * 0.32);
  const at: CSSProperties = centred ? { right: Math.max(10, item.labelX), top: box.h / 2 - size * 0.6 } : { left: item.labelX, bottom: Math.max(8, Math.min(item.labelY, box.h * 0.2)) };
  const whole = s.box.w === box.w && s.box.h === box.h && box.x === 0 && box.y === 0;
  // A unit that is OFF is lit amber with an outline, as on the 5th floor.
  const off = live && state === "off";
  return (
    <button
      type="button"
      data-testid={`design-item-${item.id}`}
      data-label={item.label}
      data-mapped={value.tone === "value" || value.text === "…" || state !== undefined}
      data-status={state === undefined ? "" : (state ?? "unavailable")}
      data-previous={previous ?? ""}
      onClick={onOpen}
      title={state !== undefined ? `${item.label}: ${state ? state.toUpperCase() : "N/A"}` : value.title || `${item.label}: ${value.text}`}
      style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, background: off ? "#FFFBEB" : whole ? "transparent" : s.tile.fill, boxShadow: off ? "inset 0 0 0 1px #FCD34D" : undefined, border: !whole && s.tile.border ? `1px solid ${s.tile.border}` : 0, borderRadius: s.tile.radius, padding: 0, cursor: "pointer", textAlign: "left" }}
    >
      {whole ? null : <span style={{ position: "absolute", left: item.labelX, top: textTop(item.labelY, text.size), fontSize: text.size, lineHeight: 1.2, color: text.color, whiteSpace: "nowrap" }}>{item.label}</span>}
      <span data-testid={`design-value-${item.id}`} style={{ position: "absolute", ...(whole ? { left: s.head.titleX, top: s.head.h + 4 } : at), fontSize: whole ? 24 : size, lineHeight: 1.2, fontWeight: 600, color: value.tone === "value" ? "#2B2B2B" : "#A0A7B4", whiteSpace: "nowrap", ...(state !== undefined ? { display: "flex", alignItems: "center" } : {}) }}>{state !== undefined ? <RunStatusBadge status={state} /> : value.text}</span>
    </button>
  );
}
