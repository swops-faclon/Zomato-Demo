"use client";

import type { CSSProperties } from "react";
import { RunStatusBadge } from "@/components/dashboard/AhuCsuCard";
import { ElementPicture } from "@/components/dashboard/ElementPicture";
import { formatNumber } from "@/components/dashboard/format";
import { StatusSummary } from "@/components/dashboard/StatusSummary";
import { designUnitKind, isStatusUnit, itemName, type DesignItem, type DesignSection, type DesignUnitKind } from "@/services/dashboard/design";
import type { Floor4Mapping, Floor4Values } from "@/services/dashboard/floor4";
import { runState, upsState, type RunState } from "@/services/dashboard/runStatus";
import type { YogaLocation } from "@/services/dashboard/types";
import { along, boxAt, pinned, textTop, type Box, type Fit, type Place } from "./designFit";

/** A trend pop-up: its title and the elements it draws (id, name, unit). */
export type OpenTrend = (title: string, parts: [id: string, label: string, unit: string][]) => void;

/** The 5th floor's pop-ups, opened by the page: a name on the plan (zone), a tile of an energy card (meter), a unit. */
export interface DesignPopups {
  onArea: (id: string) => void;
  onMeter: (id: string) => void;
  /** Opens the unit's own pop-up; false when it has none, and its trend opens. */
  onUnit: (id: string, kind: DesignUnitKind) => boolean;
}

export type Shown = (id: string, unit?: string, digits?: number) => { text: string; tone: "empty" | "value" | "image"; title: string; /** Image mode: the image to show now (null: none). */ image?: string | null };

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

export function DesignedCard({ fit, section: s, shown, values, mapping, live, yoga, earlierLabel, onOpen, popups }: { fit: Fit; section: DesignSection; shown: Shown; values: Floor4Values; mapping: Floor4Mapping; live: boolean; yoga: Record<string, YogaLocation>; earlierLabel: string; onOpen: OpenTrend; popups: DesignPopups }) {
  const energy = s.kind === "energy";
  // A card that has its own totals among its tiles, or is one figure, has no sum in its header.
  const summed = energy && !s.noTotal;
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
      {s.wash ? (
        // eslint-disable-next-line @next/next/no-img-element -- the card's own colours as the design draws them (a small data: picture)
        <img src={s.wash} alt="" aria-hidden draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "fill" }} />
      ) : null}
      <CardDrawing fit={fit} section={s} />
      <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: along(fit.y, s.box.y + s.head.h) - along(fit.y, s.box.y), background: s.head.fill ?? undefined }}>
        <h3 style={{ ...pinned(fit, s.box, { left: s.head.titleX, top: textTop(s.head.titleY, s.head.text.size) }, s.head.text.size * 1.2), margin: 0, fontSize: s.head.text.size, lineHeight: 1.2, fontWeight: s.head.text.weight ?? 500, color: s.head.text.color, whiteSpace: "nowrap" }}>{s.title}</h3>
        {summed ? (
          <button
            type="button"
            data-testid={`design-total-${s.id}`}
            title={`${s.title}: the meters of the card added up, over the time range${compared(total, earlierTotal, earlierLabel)}`}
            data-previous={earlierTotal ?? ""}
            onClick={() => onOpen(`${s.title} · Total`, s.items.map((i): [string, string, string] => [i.id, itemName(i), "kWh"]))}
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
        const called = itemName(item);
        const trend = () => onOpen(s.kind === "fields" ? `${s.title} · ${called}` : called, [[item.id, called, unit]]);
        const v = values[item.id];
        let value: ReturnType<Shown> = shown(item.id, unit);
        // A Yoga location with pop-up settings shows its purifiers ON and OFF, as the 5th floor's Yoga card.
        const place = kind === "yoga" ? yoga[item.id] : undefined;
        if (place && live) {
          const whole = place.missing === 0 && place.on !== null && place.off !== null;
          value = { text: whole ? `${place.on} ON · ${place.off} OFF` : "N/A", tone: "value", title: whole ? `${called}: ${place.on} ON, ${place.off} OFF of ${place.purifiers.length}` : `${called}: ${place.missing} purifier(s) with no recent reading, so the counts are not shown` };
        } else if (energy && value.tone === "value") {
          value = { ...value, title: `${called}: ${value.text}${compared(v?.value ?? null, v?.previous, earlierLabel)}` };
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
  const called = itemName(item);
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
  const atRight = !whole && (item.value ? item.value.align === "right" : centred);
  const pictureBox: Box = atRight && item.bare ? { x: 4, y: box.h * 0.12, w: Math.max(8, (item.value?.x ?? box.w) - 4), h: box.h * 0.76 } : atRight ? { x: box.w * 0.5, y: box.h * 0.12, w: box.w * 0.5 - Math.max(10, item.labelX), h: box.h * 0.76 } : { x: whole ? s.head.titleX : item.labelX, y: under, w: box.w - 2 * (whole ? s.head.titleX : item.labelX), h: Math.max(8, box.h - under - 8) };
  const said = value.tone === "image" ? `${called}: ${value.title}` : state !== undefined ? `${called}: ${state ? state.toUpperCase() : "N/A"}` : value.title ? (item.bare ? `${called}: ${value.title}` : value.title) : `${called}: ${value.text}`;
  // A heading that names the unit ("EB (kWh)") says it for its column: the cells under it have the figure alone.
  const unitSaid = item.bare && value.tone === "value" ? /\(([^()]+)\)\s*$/.exec(item.label)?.[1].trim().toLowerCase() : undefined;
  const written = unitSaid && value.text.toLowerCase().endsWith(` ${unitSaid}`) ? value.text.slice(0, -unitSaid.length - 1) : value.text;
  const placed = item.value ? placeTexts(fit, tile, item, whole, state !== undefined ? 5 : written.length) : null;
  const look = item.look ?? s.tile;
  return (
    <button
      type="button"
      data-testid={`design-item-${item.id}`}
      data-label={called}
      data-mapped={value.tone !== "empty" || value.text === "…" || state !== undefined}
      data-status={state === undefined ? "" : (state ?? "unavailable")}
      data-previous={previous ?? ""}
      onClick={onOpen}
      title={said}
      aria-label={item.bare ? said : undefined}
      style={{ ...boxAt(fit, s.box.x, s.box.y, box), background: off ? "#FFFBEB" : whole ? "transparent" : (look.fill ?? "transparent"), boxShadow: off ? "inset 0 0 0 1px #FCD34D" : undefined, border: !whole && look.border ? `1px solid ${look.border}` : 0, borderRadius: look.radius * fit.k, padding: 0, cursor: "pointer", textAlign: "left" }}
    >
      {whole || item.bare ? null : <span style={{ ...(placed?.label ?? pinned(fit, tile, { left: item.labelX, top: textTop(item.labelY, text.size) }, text.size * 1.2)), fontSize: text.size, lineHeight: 1.2, fontWeight: text.weight, color: text.color, whiteSpace: "nowrap" }}>{item.label}</span>}
      <ElementPicture image={value.image} label={called} style={{ ...boxAt(fit, tile.x, tile.y, pictureBox), objectPosition: atRight ? "right center" : "left center" }}>
      <span data-testid={`design-value-${item.id}`} style={{ ...(placed?.value ?? pinned(fit, tile, whole ? { left: s.head.titleX, top: s.head.h + 4 } : at, (whole ? 24 : size) * 1.2)), fontSize: placed?.size ?? (whole ? 24 : size), lineHeight: 1.2, fontWeight: 600, color: value.tone === "value" ? "#2B2B2B" : "#A0A7B4", whiteSpace: "nowrap", ...(state !== undefined ? { display: "flex", alignItems: "center" } : {}) }}>{state !== undefined ? <RunStatusBadge status={state} /> : written}</span>
      </ElementPicture>
    </button>
  );
}

/** What a card of the design draws behind its tiles: the boxes and lines of a table, its headings and its other icons. */
function CardDrawing({ fit, section: s }: { fit: Fit; section: DesignSection }) {
  return (
    <div aria-hidden={!s.notes?.length} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {s.panels?.map((p, n) => (
        <div key={`p${n}`} data-testid="design-panel" style={{ ...boxAt(fit, s.box.x, s.box.y, p.box), background: p.fill ?? undefined, border: p.border ? `1px solid ${p.border}` : undefined, borderRadius: p.radius * fit.k }} />
      ))}
      {s.rules?.map((q, n) => {
        const at = boxAt(fit, s.box.x, s.box.y, q.box);
        // A thin line stays a whole pixel: it is not lost when the design is drawn smaller.
        const flat = q.box.w >= q.box.h;
        return <div key={`r${n}`} data-testid="design-rule" style={{ ...at, ...(flat ? { height: 1 } : { width: 1 }), background: q.color }} />;
      })}
      {s.notes?.map((n) => (
        <span key={n.id} data-testid="design-note" style={{ ...pinned(fit, s.box, { ...(n.align === "right" ? { right: s.box.w - n.x } : { left: n.x }), top: n.y - n.style.size * 0.6 }, n.style.size * 1.2), fontSize: n.style.size, lineHeight: 1.2, fontWeight: n.style.weight, color: n.style.color, whiteSpace: "nowrap" }}>{n.text}</span>
      ))}
      {s.icons?.map((i, n) => (
        // eslint-disable-next-line @next/next/no-img-element -- an icon of the card as the design draws it (a small data: picture)
        <img key={`i${n}`} src={i.src} alt="" aria-hidden draggable={false} style={{ ...pinned(fit, s.box, i.box.x + i.box.w / 2 > s.box.w / 2 ? { right: s.box.w - i.box.x - i.box.w, top: i.box.y } : { left: i.box.x, top: i.box.y }, i.box.h), width: i.box.w, height: i.box.h }} />
      ))}
    </div>
  );
}

/**
 * Where a tile writes its name and its value, when the design says it: the value under the name, or at the right of its
 * line. In a tile that the page draws too low for two lines, a value under its name goes to the right of it; a value too
 * long for its place is written smaller.
 */
function placeTexts(fit: Fit, tile: Box, item: DesignItem, whole: boolean, letters: number): { label?: CSSProperties; value: CSSProperties; size: number } {
  const value = item.value!;
  const { text } = item;
  const k = fit.k;
  const high = along(fit.y, tile.y + tile.h) - along(fit.y, tile.y);
  const wide = along(fit.x, tile.x + tile.w) - along(fit.x, tile.x);
  const X = (v: number) => along(fit.x, tile.x + v) - along(fit.x, tile.x);
  const Y = (v: number) => along(fit.y, tile.y + v) - along(fit.y, tile.y);
  const labelHigh = text.size * 1.2 * k;
  const labelWide = item.bare || whole ? 0 : item.label.length * text.size * 0.56 * k;
  let labelMid = Y(item.labelY + text.size * 0.43);
  let valueMid = Y(value.y);
  let right = value.align === "right";
  let labelStyle: CSSProperties | undefined;
  if (!right && !item.bare) {
    const need = (labelHigh + value.size * 1.2 * k) / 2;
    if (valueMid - labelMid < need && !whole) {
      if (high >= labelHigh + value.size * 1.2 * k + 6) {
        // Two lines still fit: they are shared out over the tile.
        const gap = (high - labelHigh - value.size * 1.2 * k) / 3;
        labelMid = gap + labelHigh / 2;
        valueMid = high - gap - (value.size * 1.2 * k) / 2;
      } else {
        labelMid = high / 2;
        valueMid = high / 2;
        right = true;
      }
      labelStyle = { position: "absolute", left: X(item.labelX), top: labelMid - labelHigh / 2, transform: `scale(${k})`, transformOrigin: "left top" };
    }
  }
  // The room of the value on its line.
  const side = value.align === "right" ? wide - X(value.x) : X(item.labelX);
  const room = right ? wide - side - (item.bare ? 4 : X(item.labelX) + labelWide + 8) : wide - X(value.x) - 6;
  const size = Math.max(9, Math.min(value.size, room / k / Math.max(1, letters * 0.58)));
  return { label: labelStyle, size, value: { position: "absolute", ...(right ? { right: side } : { left: X(value.x) }), top: valueMid - (size * 1.2 * k) / 2, transform: `scale(${k})`, transformOrigin: `${right ? "right" : "left"} top` } };
}
