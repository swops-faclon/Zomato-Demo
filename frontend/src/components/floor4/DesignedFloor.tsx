"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { formatNumber } from "@/components/dashboard/format";
import { areaWidget, type DesignItem, type DesignSection, type DesignStatus, type FloorDesign } from "@/services/dashboard/design";
import type { Floor4Mapping, Floor4Values } from "@/services/dashboard/floor4";
import { temperatureStatus } from "@/services/dashboard/zone";

/** A trend pop-up: its title and the elements it draws (id, name, unit). */
export type OpenTrend = (title: string, parts: [id: string, label: string, unit: string][]) => void;

const STATUS_COLOR: Record<DesignStatus, string> = { cold: "#2950DA", normal: "#00A251", hot: "#D92D20" };
const STATUS_NAME: Record<DesignStatus, string> = { cold: "Cool", normal: "Normal", hot: "Hot" };
const NOT_MAPPED = "#B8C0CC";
/** Where a line of text starts: the design gives the top of its letters, the page the top of the line. */
const textTop = (y: number, size: number) => y - size * 0.17;

/**
 * A floor's page drawn from its uploaded design (design.ts): every card, tile, the plan, its legend and
 * the names on it in the design's own places and colours, scaled as one to the space of the page: on a wide
 * screen it fills that space, width and height, with no empty sides and no scrolling; on a narrow one it fits the
 * width in proportion and the page scrolls. A tile
 * or a name that is mapped (EDIT) shows the live value of its device and sensor; one that is not shows a
 * dash. A press on a tile, an energy card's total or a name opens its trend chart.
 */
export function DesignedFloor({ design, image, name, mapping, values, loading, onOpen }: { design: FloorDesign; image: string | null; name: string; mapping: Floor4Mapping; values: Floor4Values; loading: boolean; onOpen: OpenTrend }) {
  const space = useRef<HTMLDivElement>(null);
  // The scale across and down, and the size the design takes on the page.
  const [scale, setScale] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const { frame } = design;
  useEffect(() => {
    const el = space.current;
    if (!el) return;
    const fit = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      // Wide screen: the design is stretched to the space under the header, across and down each to its own scale,
      // so it fills the screen (its proportions change a little). Narrow screen: it fits the width in proportion.
      const fill = window.matchMedia("(min-width: 1024px)").matches && height > 120;
      const x = width / frame.w;
      const y = fill ? height / frame.h : x;
      setScale(x > 0 && y > 0 && Number.isFinite(x) && Number.isFinite(y) ? { x, y, w: width, h: fill ? height : frame.h * x } : { x: 1, y: 1, w: frame.w, h: frame.h });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [frame.w, frame.h]);

  const colorOf = (status: DesignStatus) => design.legend?.items.find((i) => i.status === status)?.color ?? STATUS_COLOR[status];
  const reading = (id: string) => (mapping[id] ? values[id] : undefined);
  const shown = (id: string, unit = "") => {
    if (!mapping[id]) return { text: "—", tone: "empty" as const, title: "Not mapped yet: map it to a device and sensor with EDIT." };
    const v = values[id];
    if (!v) return { text: loading ? "…" : "—", tone: "empty" as const, title: loading ? "Reading…" : "No reading" };
    if (v.value === null) return { text: "—", tone: "empty" as const, title: "No reading" };
    // A unit with no letter, digit or sign (IOsense keeps "." or "-" for a sensor with no unit) is not shown.
    const raw = v.unit || unit;
    const u = /[\p{L}\p{N}%°]/u.test(raw) ? raw : "";
    return { text: `${formatNumber(v.value, Math.abs(v.value) >= 1000 ? 0 : 2)}${u ? ` ${u}` : ""}`, tone: "value" as const, title: "" };
  };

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
          {design.areas.map((a) => {
            const id = areaWidget(a.id);
            const v = reading(id);
            const status = temperatureStatus(v?.value ?? null);
            const color = status ? colorOf(status) : NOT_MAPPED;
            const value = shown(id, "°C");
            const line = Math.min(a.box.h, 16);
            return (
              <button
                key={a.id}
                type="button"
                data-testid={`design-area-${a.id}`}
                data-name={a.name}
                data-status={status ?? ""}
                data-mapped={!!mapping[id]}
                title={`${a.name} · Temperature: ${value.tone === "value" ? `${value.text}${status ? ` (${STATUS_NAME[status]})` : ""}` : value.title}`}
                onClick={() => onOpen(`${a.name} · Temperature`, [[id, "Temperature", "°C"]])}
                style={{ position: "absolute", left: a.box.x - 18, top: a.box.y - 4, width: a.box.w + 22, height: a.box.h + 8, background: "transparent", border: 0, padding: 0, cursor: "pointer" }}
              >
                <span aria-hidden style={{ position: "absolute", left: 2, top: 4 + line / 2 - 5, width: 10, height: 10, borderRadius: "50%", background: color, boxShadow: "0 0 0 2px #fff" }} />
                {value.tone === "value" ? (
                  <span data-testid={`design-area-value-${a.id}`} style={{ position: "absolute", left: 18, top: a.box.h + 8, fontSize: 11.5, lineHeight: "15px", fontWeight: 600, whiteSpace: "nowrap", color: status ? color : "#40566D", background: "rgba(255,255,255,0.9)", padding: "0 4px", borderRadius: 3 }}>{value.text}</span>
                ) : null}
              </button>
            );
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
            <Card key={s.id} section={s} shown={shown} values={values} mapping={mapping} onOpen={onOpen} />
          ))}
        </div>
      </div>
    </div>
  );
}

type Shown = (id: string, unit?: string) => { text: string; tone: "empty" | "value"; title: string };

function Card({ section: s, shown, values, mapping, onOpen }: { section: DesignSection; shown: Shown; values: Floor4Values; mapping: Floor4Mapping; onOpen: OpenTrend }) {
  const energy = s.kind === "energy";
  const unit = energy ? "kWh" : "";
  // An energy card's header shows its meters added up.
  const known = s.items.flatMap((i) => (mapping[i.id] && typeof values[i.id]?.value === "number" ? [values[i.id].value as number] : []));
  const total = known.length ? known.reduce((a, b) => a + b, 0) : null;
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
            title={`${s.title}: the meters of the card added up, over the time range`}
            onClick={() => onOpen(`${s.title} · Total`, s.items.map((i): [string, string, string] => [i.id, i.label, "kWh"]))}
            style={{ position: "absolute", ...totalStyle, background: "transparent", border: 0, padding: 0, cursor: "pointer", fontSize: totalSize, lineHeight: 1.2, fontWeight: 600, color: total === null ? "#A0A7B4" : "#2B2B2B", whiteSpace: "nowrap" }}
          >
            {total === null ? "—" : `${formatNumber(total, total >= 1000 ? 0 : 2)} kWh`}
          </button>
        ) : null}
        {icon ? (
          // eslint-disable-next-line @next/next/no-img-element -- the card's icon as the design draws it (a small data: picture)
          <img src={icon.src} alt="" aria-hidden draggable={false} style={{ position: "absolute", left: icon.box.x, top: icon.box.y, width: icon.box.w, height: icon.box.h }} />
        ) : null}
      </div>
      {s.items.map((item) => (
        <Tile key={item.id} section={s} item={item} value={shown(item.id, unit)} onOpen={() => onOpen(s.kind === "fields" ? `${s.title} · ${item.label}` : item.label, [[item.id, item.label, unit]])} />
      ))}
    </section>
  );
}

function Tile({ section: s, item, value, onOpen }: { section: DesignSection; item: DesignItem; value: ReturnType<Shown>; onOpen: () => void }) {
  const { box, text } = item;
  // A name written in the middle of its tile has its value at the right; a name at the top has its value under it.
  const centred = Math.abs(item.labelY + text.size * 0.36 - box.h / 2) < box.h * 0.22;
  const size = centred ? Math.max(14, text.size) : Math.min(Math.max(text.size * 1.6, 18), box.h * 0.32);
  const at: CSSProperties = centred ? { right: Math.max(10, item.labelX), top: box.h / 2 - size * 0.6 } : { left: item.labelX, bottom: Math.max(8, Math.min(item.labelY, box.h * 0.2)) };
  const whole = s.box.w === box.w && s.box.h === box.h && box.x === 0 && box.y === 0;
  return (
    <button
      type="button"
      data-testid={`design-item-${item.id}`}
      data-label={item.label}
      data-mapped={value.tone === "value" || value.text === "…"}
      onClick={onOpen}
      title={value.title || `${item.label}: ${value.text}`}
      style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, background: whole ? "transparent" : s.tile.fill, border: !whole && s.tile.border ? `1px solid ${s.tile.border}` : 0, borderRadius: s.tile.radius, padding: 0, cursor: "pointer", textAlign: "left" }}
    >
      {whole ? null : <span style={{ position: "absolute", left: item.labelX, top: textTop(item.labelY, text.size), fontSize: text.size, lineHeight: 1.2, color: text.color, whiteSpace: "nowrap" }}>{item.label}</span>}
      <span data-testid={`design-value-${item.id}`} style={{ position: "absolute", ...(whole ? { left: s.head.titleX, top: s.head.h + 4 } : at), fontSize: whole ? 24 : size, lineHeight: 1.2, fontWeight: 600, color: value.tone === "value" ? "#2B2B2B" : "#A0A7B4", whiteSpace: "nowrap" }}>{value.text}</span>
    </button>
  );
}
