import sharp from "sharp";
import { at, borderColor, distance, INK, modeColor, parts, saturation, type Found, type PxBox, type Raster, type RGB } from "./designPixels";
import type { Rule } from "./designShapes";
import { lines, type Line, type Word } from "./designWords";
import { fillHoles, morph, trace } from "./planZones";

/**
 * What the box finder (designPixels.ts) leaves out in a design that is a picture (PNG, JPG), found in its pixels: tiles
 * in a colour close to the card's own, the dividing lines of a table, the icon of a headline card, and the edges of a
 * zone that the box with its readings covers. An SVG says all of this itself (designShapes.ts).
 */

const width = (b: PxBox) => b.x1 - b.x0;
const height = (b: PxBox) => b.y1 - b.y0;
const same = (a: PxBox, b: PxBox, gap: number) => Math.abs(a.x0 - b.x0) <= gap && Math.abs(a.y0 - b.y0) <= gap && Math.abs(a.x1 - b.x1) <= gap && Math.abs(a.y1 - b.y1) <= gap;
const within = (a: PxBox, b: PxBox, gap: number) => a.x0 >= b.x0 - gap && a.y0 >= b.y0 - gap && a.x1 <= b.x1 + gap && a.y1 <= b.y1 + gap;
const ground = (b: Found): RGB => (b.kind === "outlined" ? (b.inner as RGB) : b.color);

/** One box for each box that is drawn: an outline and its filling are found as two, and the outlined one says both. */
export function onceEach(found: Found[], S: number): Found[] {
  const out: Found[] = [];
  for (const b of found) {
    const twin = out.findIndex((o) => (o.kind === "graphic") === (b.kind === "graphic") && same(o, b, 3.5 * S));
    if (twin < 0) out.push(b);
    else if (b.kind === "outlined" && out[twin].kind !== "outlined") out[twin] = b;
  }
  return out;
}

/** The outlined boxes in a card whose border is so pale that parts of it were not seen: they were taken for drawings. */
export function paleBoxes(r: Raster, boxes: Found[]): Found[] {
  const out: Found[] = [];
  const S = r.S;
  for (const b of boxes) {
    if (b.kind === "graphic" || width(b) * height(b) > 0.5 * r.W * r.H || !boxes.some((g) => g.kind === "graphic" && g.density < 0.2 && within(g, b, 0))) continue;
    const bg = ground(b);
    const line = Math.ceil(2.5 * S);
    for (const p of parts(r, { x0: Math.round(b.x0) + line, y0: Math.round(b.y0) + line, x1: Math.round(b.x1) - line, y1: Math.round(b.y1) - line }, bg, 36 * S, 18 * S, LIGHT)) {
      if (p.edge < 0.9 || p.fill >= 0.6 || [...boxes, ...out].some((o) => o.kind !== "graphic" && same(o, p.box, 3.5 * S))) continue;
      const m = Math.ceil(2 * S);
      const inner = modeColor(r, p.box.x0 + m, p.box.y0 + m, p.box.x1 - m, p.box.y1 - m);
      out.push({ ...p.box, kind: "outlined", color: borderColor(r, p.box, m, bg, inner, LIGHT), inner, under: bg, radius: 3, density: p.fill, depth: b.depth + 1 });
    }
  }
  return out;
}

/** The words in lines, box by box: two texts on one height in two cards are never one line. */
export function linesIn(words: Word[], boxes: Found[]): Line[] {
  const solid = boxes.filter((b) => b.kind !== "graphic").sort((a, b) => width(a) * height(a) - width(b) * height(b));
  const groups = new Map<Found | null, Word[]>();
  for (const w of words) {
    const [x, y] = [(w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2];
    const home = solid.find((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) ?? null;
    groups.set(home, [...(groups.get(home) ?? []), w]);
  }
  return [...groups.values()].flatMap(lines);
}

/** The strong colour that a box is outlined in, when it runs along most of its sides; `band`: how far in from the box's sides it is looked for. */
export function strongBorder(r: Raster, b: PxBox, band: number): RGB | null {
  const seen: RGB[] = [];
  let all = 0;
  const look = (pixel: (k: number) => RGB) => {
    all++;
    let best: RGB | null = null;
    for (let k = 0; k < band; k++) {
      const c = pixel(k);
      if (saturation(c) >= 60 && (!best || saturation(c) > saturation(best))) best = c;
    }
    if (best) seen.push(best);
  };
  const [x0, y0, x1, y1] = [Math.round(b.x0), Math.round(b.y0), Math.round(b.x1), Math.round(b.y1)];
  for (let i = 3; i < 30; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / 32);
    const y = Math.round(y0 + ((y1 - y0) * i) / 32);
    look((k) => at(r, x, y0 + k));
    look((k) => at(r, x, y1 - 1 - k));
    look((k) => at(r, x0 + k, y));
    look((k) => at(r, x1 - 1 - k, y));
  }
  if (seen.length < all * 0.75) return null;
  const middle = (k: number) => seen.map((c) => c[k]).sort((p, q) => p - q)[seen.length >> 1];
  return [middle(0), middle(1), middle(2)];
}

/** The coloured dots of a legend in its box, from left to right. */
export function dotsIn(r: Raster, b: PxBox): PxBox[] {
  const S = r.S;
  const out: PxBox[] = [];
  let run: PxBox | null = null;
  for (let x = Math.round(b.x0) + 2; x < Math.round(b.x1) - 2; x++) {
    let [top, foot] = [Infinity, -Infinity];
    for (let y = Math.round(b.y0) + 2; y < Math.round(b.y1) - 2; y++) if (saturation(at(r, x, y)) >= 80) [top, foot] = [Math.min(top, y), Math.max(foot, y)];
    if (foot < top) continue;
    if (run && x - run.x1 <= S) run = Object.assign(run, { x1: x + 1, y0: Math.min(run.y0, top), y1: Math.max(run.y1, foot + 1) });
    else out.push((run = { x0: x, x1: x + 1, y0: top, y1: foot + 1 }));
  }
  return out.filter((d) => width(d) >= 5 * S && width(d) <= 26 * S && height(d) >= 5 * S && width(d) / height(d) > 0.6 && width(d) / height(d) < 1.7);
}

/** How far a colour is from the card's own to be seen as another: a light grey tile on white. */
const LIGHT = 5;

/** The tiles and bands in the given boxes whose colour is close to what they stand on: even areas, box-shaped. */
export function lightBoxes(r: Raster, boxes: Found[]): Found[] {
  const out: Found[] = [];
  const S = r.S;
  // From the smallest box up: a band of a table is found in the table, not again in its card.
  for (const b of [...boxes].filter((x) => x.kind !== "graphic").sort((a, c) => width(a) * height(a) - width(c) * height(c))) {
    if (width(b) < 60 * S || height(b) < 30 * S || width(b) * height(b) > 0.5 * r.W * r.H) continue;
    const bg = ground(b);
    const line = Math.ceil(2.5 * S);
    const region = { x0: Math.round(b.x0) + line, y0: Math.round(b.y0) + line, x1: Math.round(b.x1) - line, y1: Math.round(b.y1) - line };
    for (const p of parts(r, region, bg, 36 * S, 18 * S, LIGHT - 1)) {
      if (p.fill < 0.85 || same(p.box, region, 2 * S)) continue;
      const color = modeColor(r, p.box.x0, p.box.y0, p.box.x1, p.box.y1);
      if (distance(color, bg) < LIGHT - 1 || distance(color, bg) > INK + 2) continue;
      // One even colour: the edge of a gradient is a part too, but its colours run.
      let even = 0;
      let all = 0;
      for (let y = p.box.y0; y < p.box.y1; y += 2) for (let x = p.box.x0; x < p.box.x1; x += 2) {
        all++;
        if (distance(at(r, x, y), color) <= 3) even++;
      }
      if (even < all * 0.7) continue;
      // A band that fills its tile from side to side ends at the tile's own sides.
      const box = { ...p.box };
      if (box.x0 - b.x0 <= line + S) box.x0 = b.x0;
      if (b.x1 - box.x1 <= line + S) box.x1 = b.x1;
      if (box.y0 - b.y0 <= line + S) box.y0 = b.y0;
      if (b.y1 - box.y1 <= line + S) box.y1 = b.y1;
      if ([...boxes, ...out].some((o) => same(o, box, 3.5 * S))) continue;
      out.push({ ...box, kind: "filled", color, under: bg, radius: Math.min(4, b.radius), density: p.fill, depth: b.depth + 1 });
    }
  }
  return out;
}

/** The dividing lines in the given boxes: thin, of one colour, from side to side (rows) or from top to bottom (columns). */
export function rulesIn(r: Raster, boxes: Found[]): Rule[] {
  const out: Rule[] = [];
  const S = r.S;
  const reach = Math.ceil(3 * S);
  for (const b of [...boxes].filter((x) => x.kind !== "graphic").sort((a, c) => width(a) * height(a) - width(c) * height(c))) {
    if (width(b) < 60 * S || height(b) < 40 * S || width(b) * height(b) > 0.5 * r.W * r.H) continue;
    const inset = Math.ceil(3 * S);
    const [x0, y0, x1, y1] = [Math.round(b.x0) + inset, Math.round(b.y0) + inset, Math.round(b.x1) - inset, Math.round(b.y1) - inset];
    const scan = (level: boolean) => {
      const [from, to, side0, side1] = level ? [y0, y1, x0, x1] : [x0, x1, y0, y1];
      const pixel = (a: number, s: number) => (level ? at(r, s, a) : at(r, a, s));
      let run: number[] = [];
      const flush = () => {
        if (run.length && run.length <= 4 * S) {
          const [a0, a1] = [run[0], run[run.length - 1] + 1];
          const box = level ? { x0: side0, x1: side1, y0: a0, y1: a1 } : { x0: a0, x1: a1, y0: side0, y1: side1 };
          if (!out.some((o) => within(o, b, 1) && (level ? Math.abs((o.y0 + o.y1) / 2 - (a0 + a1) / 2) <= 3 * S && width(o) > height(o) : Math.abs((o.x0 + o.x1) / 2 - (a0 + a1) / 2) <= 3 * S && height(o) > width(o)))) out.push({ ...box, color: modeColor(r, box.x0, box.y0, box.x1, box.y1) });
        }
        run = [];
      };
      for (let a = from + reach; a < to - reach; a++) {
        let hits = 0;
        let gap = 0;
        let worst = 0;
        for (let s = side0; s < side1; s++) {
          const c = pixel(a, s);
          if (distance(c, pixel(a - reach, s)) >= 7 && distance(c, pixel(a + reach, s)) >= 7) {
            hits++;
            gap = 0;
          } else worst = Math.max(worst, ++gap);
        }
        if (hits >= (side1 - side0) * 0.9 && worst <= 5 * S) run.push(a);
        else flush();
      }
      flush();
    };
    scan(true);
    scan(false);
  }
  return out;
}

/** The icon of a card with no tiles: the one small drawing on it that is no word, alone on nothing. */
export async function cardIcon(r: Raster, card: PxBox, words: PxBox[]): Promise<{ box: PxBox; src: string } | null> {
  const S = r.S;
  const line = Math.ceil(3 * S);
  const region = { x0: Math.round(card.x0) + line, y0: Math.round(card.y0) + line, x1: Math.round(card.x1) - line, y1: Math.round(card.y1) - line };
  const bg = modeColor(r, region.x0, region.y0, region.x1, region.y1);
  const meets = (a: PxBox, b: PxBox) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const marks = parts(r, region, bg, 4 * S, 4 * S, 90).map((p) => p.box).filter((b) => !words.some((w) => meets(b, w)));
  if (!marks.length) return null;
  const box = { x0: Math.min(...marks.map((m) => m.x0)), y0: Math.min(...marks.map((m) => m.y0)), x1: Math.max(...marks.map((m) => m.x1)), y1: Math.max(...marks.map((m) => m.y1)) };
  const [w, h] = [width(box) / S, height(box) / S];
  if (w < 8 || h < 8 || w > 90 || h > 90) return null;
  const pad = Math.ceil(S);
  const b = { x0: Math.max(0, box.x0 - pad), y0: Math.max(0, box.y0 - pad), x1: Math.min(r.W, box.x1 + pad), y1: Math.min(r.H, box.y1 + pad) };
  const [bw, bh] = [width(b), height(b)];
  // What is around it, from its sides up to its edge, is left out: the card shows there.
  const open = new Uint8Array(bw * bh);
  const queue: number[] = [];
  const visit = (x: number, y: number, from: RGB) => {
    if (x < 0 || y < 0 || x >= bw || y >= bh || open[y * bw + x]) return;
    const c = at(r, b.x0 + x, b.y0 + y);
    if (distance(c, from) > 26) return;
    open[y * bw + x] = 1;
    queue.push(y * bw + x);
  };
  for (let x = 0; x < bw; x++) for (const y of [0, bh - 1]) visit(x, y, at(r, b.x0 + x, b.y0 + y));
  for (let y = 0; y < bh; y++) for (const x of [0, bw - 1]) visit(x, y, at(r, b.x0 + x, b.y0 + y));
  while (queue.length) {
    const p = queue.pop() as number;
    const [x, y] = [p % bw, (p / bw) | 0];
    const c = at(r, b.x0 + x, b.y0 + y);
    visit(x + 1, y, c);
    visit(x - 1, y, c);
    visit(x, y + 1, c);
    visit(x, y - 1, c);
  }
  const rgba = Buffer.alloc(bw * bh * 4);
  for (let p = 0; p < bw * bh; p++) {
    const c = at(r, b.x0 + (p % bw), b.y0 + ((p / bw) | 0));
    rgba[p * 4] = c[0];
    rgba[p * 4 + 1] = c[1];
    rgba[p * 4 + 2] = c[2];
    rgba[p * 4 + 3] = open[p] ? 0 : 255;
  }
  const png = await sharp(rgba, { raw: { width: bw, height: bh, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer();
  return png.length <= 60_000 ? { box: b, src: `data:image/png;base64,${png.toString("base64")}` } : null;
}

type Pt = [number, number];

/**
 * A zone's boundary without the box that covers a part of it: where it follows the side of that box, the edges before
 * and after it are drawn on until they meet.
 */
export function uncovered(outline: Pt[], covers: PxBox[], S: number): Pt[] {
  let points = outline;
  const near = 8 * S;
  for (const c of covers) {
    const on = (p: Pt) => p[0] >= c.x0 - near && p[0] <= c.x1 + near && p[1] >= c.y0 - near && p[1] <= c.y1 + near;
    const flags = points.map(on);
    const first = flags.findIndex((f, i) => f && !flags[(i + flags.length - 1) % flags.length]);
    if (first < 0) continue;
    const turned = [...points.slice(first), ...points.slice(0, first)];
    const out: Pt[] = [];
    let i = 0;
    while (i < turned.length) {
      if (!on(turned[i])) {
        out.push(turned[i++]);
        continue;
      }
      let j = i;
      while (j + 1 < turned.length && on(turned[j + 1])) j++;
      // The edges that come to the box and leave it.
      const before = turned[(i + turned.length - 1) % turned.length];
      const enter = turned[i];
      const leave = turned[j];
      const after = turned[(j + 1) % turned.length];
      if (j > i && before !== after) {
        const upright = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) < Math.abs(a[1] - b[1]);
        const [u1, u2] = [upright(before, enter), upright(leave, after)];
        if (u1 !== u2) out.push(u1 ? [enter[0], leave[1]] : [leave[0], enter[1]]);
        else if (Math.abs(u1 ? enter[0] - leave[0] : enter[1] - leave[1]) > near) {
          // The zone ends behind the box: as far as it is still seen around it.
          const axis = u1 ? 1 : 0;
          const seen = turned.slice(i, j + 1).map((p) => p[axis]);
          const end = enter[axis] >= before[axis] ? Math.max(...seen) : Math.min(...seen);
          out.push(u1 ? [enter[0], end] : [end, enter[1]], u1 ? [leave[0], end] : [end, leave[1]]);
        }
      } else out.push(...turned.slice(i, j + 1));
      i = j + 1;
    }
    if (out.length >= 3) points = out;
  }
  return points;
}

/**
 * The part of the plan that a line of one colour closes: the zone drawn with it, also where the box with its readings
 * (drawn in the same colour) covers a corner of it. Only what is in `plan` (the part of it to look in) is seen; of more
 * closed parts, the one that has most of `near`. Null: the line closes nothing of a zone's size.
 */
export function closedBy(r: Raster, plan: PxBox, color: RGB, covers: PxBox[], near?: PxBox): Pt[] | null {
  const S = r.S;
  const step = Math.max(1, Math.round(S));
  const [x0, y0] = [Math.max(0, Math.floor(plan.x0)), Math.max(0, Math.floor(plan.y0))];
  const W = Math.floor((Math.min(r.W, plan.x1) - x0) / step);
  const H = Math.floor((Math.min(r.H, plan.y1) - y0) / step);
  if (W < 10 || H < 10) return null;
  const tone = toneOf(color);
  const line = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      for (let k = 0; k < step * step && !line[y * W + x]; k++) {
        const c = at(r, x0 + x * step + (k % step), y0 + y * step + ((k / step) | 0));
        if (saturation(c) < 45) continue;
        const gap = Math.abs(toneOf(c) - tone);
        if (Math.min(gap, 360 - gap) <= 16) line[y * W + x] = 1;
      }
  // What the outside reaches is out; what is left is closed by the line.
  const out = new Uint8Array(W * H);
  const queue: number[] = [];
  const reach = (i: number) => {
    if (out[i] || line[i]) return;
    out[i] = 1;
    queue.push(i);
  };
  for (let x = 0; x < W; x++) [x, (H - 1) * W + x].forEach(reach);
  for (let y = 0; y < H; y++) [y * W, y * W + W - 1].forEach(reach);
  while (queue.length) {
    const i = queue.pop() as number;
    const x = i % W;
    if (x > 0) reach(i - 1);
    if (x < W - 1) reach(i + 1);
    if (i >= W) reach(i - W);
    if (i < (H - 1) * W) reach(i + W);
  }
  let cells: Uint8Array = new Uint8Array(W * H);
  const covered = (x: number, y: number) => covers.some((c) => x0 + x * step >= c.x0 - S && x0 + x * step <= c.x1 + S && y0 + y * step >= c.y0 - S && y0 + y * step <= c.y1 + S);
  for (let i = 0; i < cells.length; i++) if (!out[i] && !covered(i % W, (i / W) | 0)) cells[i] = 1;
  // The line and what is drawn in its colour inside it belong to the zone; words and lines that close nothing do not.
  const thin = Math.max(1, Math.round((1.1 * S) / step));
  for (let k = 0; k < thin; k++) cells = morph(cells, W, H, false);
  let part: Uint8Array = partOn(cells, W, H, (x, y) => !near || (x0 + x * step >= near.x0 && x0 + x * step <= near.x1 && y0 + y * step >= near.y0 && y0 + y * step <= near.y1));
  for (let k = 0; k < thin; k++) part = morph(part, W, H, true);
  if (part.reduce((n, v) => n + v, 0) * step * step < 260 * S * S) return null;
  fillHoles(part, W, H);
  const outline = trace(part, W, H);
  return outline.length >= 4 ? outline.map(([x, y]): Pt => [x0 + x * step, y0 + y * step]) : null;
}
/** The connected part of the cells with the most cells where `counts` says so. */
function partOn(cells: Uint8Array, W: number, H: number, counts: (x: number, y: number) => boolean): Uint8Array {
  const label = new Int32Array(W * H);
  let best = 0;
  let most = 0;
  let next = 0;
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i] || label[i]) continue;
    label[i] = ++next;
    const queue = [i];
    let n = 0;
    while (queue.length) {
      const p = queue.pop() as number;
      const [x, y] = [p % W, (p / W) | 0];
      if (counts(x, y)) n++;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1])
        if (q >= 0 && cells[q] && !label[q]) {
          label[q] = next;
          queue.push(q);
        }
    }
    if (n > most) [most, best] = [n, next];
  }
  return label.map((l) => (best && l === best ? 1 : 0)) as unknown as Uint8Array;
}
const toneOf = ([a, b, c]: RGB): number => {
  const top = Math.max(a, b, c);
  const span = top - Math.min(a, b, c) || 1;
  return ((top === a ? (b - c) / span : top === b ? 2 + (c - a) / span : 4 + (a - b) / span) * 60 + 360) % 360;
};

/** The colour of the line drawn round a zone, when there is one: a strong colour along most of its boundary. */
export function lineOf(r: Raster, outline: Pt[]): RGB | null {
  const reach = Math.ceil(3 * r.S);
  const found: RGB[] = [];
  let all = 0;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let d = 4 * r.S; d < long - 4 * r.S; d += 3 * r.S) {
      const [x, y] = [p[0] + ((q[0] - p[0]) * d) / long, p[1] + ((q[1] - p[1]) * d) / long];
      const across: Pt = [-(q[1] - p[1]) / long, (q[0] - p[0]) / long];
      all++;
      let best: RGB | null = null;
      for (let k = -reach; k <= reach; k++) {
        const [sx, sy] = [Math.round(x + across[0] * k), Math.round(y + across[1] * k)];
        if (sx < 0 || sy < 0 || sx >= r.W || sy >= r.H) continue;
        const c = at(r, sx, sy);
        if (saturation(c) >= 90 && (!best || saturation(c) > saturation(best))) best = c;
      }
      if (best) found.push(best);
    }
  });
  if (!all || found.length < all * 0.55) return null;
  // A thin line is paler where it lies between two pixels: its own colour is that of its strongest part.
  const strong = found.sort((a, b) => saturation(b) - saturation(a)).slice(0, Math.max(1, found.length >> 2));
  const middle = (k: number) => strong.map((c) => c[k]).sort((a, b) => a - b)[strong.length >> 1];
  return [middle(0), middle(1), middle(2)];
}

/**
 * A boundary that follows the pixel grid, with straight sides: the small steps at its corners are taken out, and each
 * side is moved onto the line that is drawn along it. A side that runs at a slope (many small steps) stays as it is.
 */
export function straight(r: Raster, outline: Pt[]): Pt[] {
  const S = r.S;
  let points = outline.map((p): Pt => [...p]);
  const long = (i: number) => {
    const [a, b] = [points[i], points[(i + 1) % points.length]];
    return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  };
  const upright = (i: number) => Math.abs(points[i][0] - points[(i + 1) % points.length][0]) < 0.01;
  if (points.length < 4 || points.length % 2 || points.some((p, i) => Math.min(Math.abs(p[0] - points[(i + 1) % points.length][0]), Math.abs(p[1] - points[(i + 1) % points.length][1])) > 0.01)) return outline;
  const short = 7 * S;
  for (let round = 0; round < 60 && points.length > 4; round++) {
    const n = points.length;
    // A run of at most three short sides, or one that goes nowhere, is a corner or a small step; a longer one is a slope.
    let found = -1;
    for (let i = 0; i < n && found < 0; i++) {
      if (long(i) > short || long((i + n - 1) % n) <= short) continue;
      let run = 1;
      while (run < n && long((i + run) % n) <= short) run++;
      const [a, b] = [points[i], points[(i + run) % n]];
      if (run <= 3 || Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) <= short) found = i;
    }
    if (found < 0) break;
    // The sides before and after the short one are parallel: they become one, on the longer one's line.
    const [before, after] = [(found + n - 1) % n, (found + 1) % n];
    const keep = long(before) >= long(after) ? points[before] : points[after];
    const axis = upright(before) ? 0 : 1;
    const value = keep[axis];
    points[before][axis] = value;
    points[(after + 1) % n][axis] = value;
    points = points.filter((_, k) => k !== found && k !== after);
  }
  // Each side on its line: the place close to it where a strong colour runs along most of it.
  const reach = Math.ceil(6 * S);
  for (let i = 0; i < points.length; i++) {
    const [a, b] = [points[i], points[(i + 1) % points.length]];
    const axis = upright(i) ? 0 : 1;
    const [from, to] = [Math.min(a[1 - axis], b[1 - axis]), Math.max(a[1 - axis], b[1 - axis])];
    if (to - from < 12 * S) continue;
    let best = { share: 0.5, off: NaN };
    for (let off = -reach; off <= reach; off++) {
      const v = Math.round(a[axis] + off);
      let hits = 0;
      let all = 0;
      for (let s = from + 3 * S; s < to - 3 * S; s += 2) {
        const [x, y] = axis === 0 ? [v, Math.round(s)] : [Math.round(s), v];
        if (x < 0 || y < 0 || x >= r.W || y >= r.H) continue;
        all++;
        if (saturation(at(r, x, y)) >= 80) hits++;
      }
      const share = all ? hits / all : 0;
      if (share > best.share + 0.02 || (Math.abs(share - best.share) <= 0.02 && Math.abs(off) < Math.abs(best.off))) best = { share, off };
    }
    if (Number.isNaN(best.off)) continue;
    const value = Math.round(a[axis] + best.off) + 0.5;
    a[axis] = value;
    b[axis] = value;
  }
  return points;
}
