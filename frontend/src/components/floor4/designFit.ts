import type { CSSProperties } from "react";

/** Where a line of text starts: the design gives the top of its letters, the page the top of the line. */
export const textTop = (y: number, size: number) => y - size * 0.17;

/**
 * How the design is laid on the page along one direction (across or down): the floor plan's span keeps the drawing's
 * own scale, the spans before and after it (the cards beside, above or under the plan) take the rest of the room.
 */
export interface Axis {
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
export interface Fit {
  k: number;
  x: Axis;
  y: Axis;
  /** The size the design takes on the page, and where it starts across (in the middle when it cannot fill). */
  w: number;
  h: number;
  left: number;
  /** A plan in a card of its own: where it starts on the page and its own scale (none: it is drawn at `k`, at its place). */
  plan?: { k: number; left: number; top: number };
}
export const along = (ax: Axis, v: number) => (v <= ax.a ? v * ax.outside : v <= ax.b ? ax.a * ax.outside + (v - ax.a) * ax.inside : ax.a * ax.outside + (ax.b - ax.a) * ax.inside + (v - ax.b) * ax.outside);
export const even = (k: number): Axis => ({ a: 0, b: 0, inside: k, outside: k });
/** A part of the page that is not the plan is not stretched to fill when it is this small a share of the design: the design is centred instead. */
const SPARE_MIN = 0.1;

/**
 * The design fitted to a space of `width` × `height`. Wide screen: it fills the space, width and height; the plan keeps
 * its proportions at the largest scale that fits, and the cards beside it (across) or above and under it (down) are made
 * wider or taller to take the rest. Narrow screen: one scale, the width of the space, and the page scrolls.
 */
export function fitTo(width: number, height: number, frame: { w: number; h: number }, plan: { x: number; y: number; w: number; h: number } | null | undefined, wide: boolean): Fit | null {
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

export type Box = { x: number; y: number; w: number; h: number };
export type Place = { left?: number; right?: number; top?: number; bottom?: number };
/** A box of the design (from the top left of its parent, which starts at `ox`, `oy` in the design) on the page. */
export function boxAt(fit: Fit, ox: number, oy: number, b: Box): CSSProperties {
  const X = (v: number) => along(fit.x, v);
  const Y = (v: number) => along(fit.y, v);
  return { position: "absolute", left: X(ox + b.x) - X(ox), top: Y(oy + b.y) - Y(oy), width: X(ox + b.x + b.w) - X(ox + b.x), height: Y(oy + b.y + b.h) - Y(oy + b.y) };
}
/**
 * Something drawn at the drawing's own scale (a text, an icon, a badge) in a box of the design (`parent`, in the design):
 * placed from the side of the box it is placed from in the design, and, with its height `h`, kept in the same place down.
 * Its own sizes stay the design's; it is scaled as one, so it is never stretched.
 */
export function pinned(fit: Fit, parent: Box, p: Place, h?: number): CSSProperties {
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

/** Boxes are never flatter than this share of their height in the design: then the page scrolls. */
const FLAT_MAX = 0.42;

/**
 * The fit of a design whose plan has a card of its own (a whole dashboard): every card, tile and line keeps its share of
 * the page across and down, so the columns are as wide as in the design and the page is full. Texts and icons have one
 * scale of their own, and the plan has one too: the largest with which it fits its card under the legend. Nothing is
 * stretched: only boxes take other proportions.
 */
export function fitWhole(width: number, height: number, frame: { w: number; h: number }, card: Box, plan: Box, legend: Box | null): Fit | null {
  const sx = width / frame.w;
  const sy = Math.max(FLAT_MAX, height / frame.h);
  if (!(sx > 0 && Number.isFinite(sx) && Number.isFinite(sy))) return null;
  // On a low screen the texts are made less small than the boxes, so they stay readable.
  const k = Math.min(sx, sy * 1.6, Math.max(1, sy));
  // The room of the plan: its card, out of the legend (above or under it) and a margin.
  const margin = 10;
  let top = card.y * sy + margin;
  let bottom = (card.y + card.h) * sy - margin;
  let first = card.y;
  let last = card.y + card.h;
  if (legend && legend.x < card.x + card.w && legend.x + legend.w > card.x) {
    if (legend.y >= card.y && legend.y + legend.h <= plan.y + 2) {
      top = (legend.y + legend.h) * sy + 8;
      first = legend.y + legend.h;
    } else if (legend.y >= plan.y + plan.h - 2 && legend.y <= card.y + card.h) {
      bottom = legend.y * sy - 8;
      last = legend.y;
    }
  }
  const wideRoom = card.w * sx - 2 * margin;
  const highRoom = Math.max(40, bottom - top);
  const pk = Math.min(wideRoom / plan.w, highRoom / plan.h);
  // The room it leaves is shared out on its sides as in the design.
  const share = (before: number, after: number) => (before + after > 0 ? Math.max(0, before) / (Math.max(0, before) + Math.max(0, after)) : 0.5);
  const left = card.x * sx + margin + (wideRoom - plan.w * pk) * share(plan.x - card.x, card.x + card.w - plan.x - plan.w);
  const down = top + (highRoom - plan.h * pk) * share(plan.y - first, last - plan.y - plan.h);
  return { k, x: even(sx), y: even(sy), w: frame.w * sx, h: frame.h * sy, left: 0, plan: { k: pk, left, top: down } };
}
