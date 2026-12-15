import sharp from "sharp";

/** A picture that could not be read; its message is for the person who uploaded it. */
export class DesignReadError extends Error {}

/**
 * The pixels of an uploaded design (designReader.ts): the picture drawn at a size that is good to read, and the boxes,
 * lines, colours and drawings found in it.
 */

/* ---------- pixels ---------- */

export type RGB = [number, number, number];
export interface Raster {
  rgb: Buffer;
  W: number;
  H: number;
  /** Pixels of the raster per unit of the design. */
  S: number;
  /** The design's own size. */
  dw: number;
  dh: number;
}

const MAX_PIXELS = 12_000_000;

/**
 * The same SVG, quicker to draw: a mask that only shows what is in plain shapes (design tools write one for every line
 * drawn inside a box) is a clip path of the same shapes. Any other mask stays.
 */
export function quickSvg(svg: string): string {
  const plain = new Set<string>();
  const out = svg.replace(/<mask\b([^>]*)>([\s\S]{0,20000}?)<\/mask>/g, (all, at: string, inner: string) => {
    const id = /\bid="([^"]+)"/.exec(at)?.[1];
    const alpha = /mask-type:\s*alpha/.test(at);
    const white = (v: string) => /^(white|#fff|#ffffff)$/i.test(v);
    const fills = [...`${at}${inner}`.matchAll(/\bfill="([^"]*)"/g)].map((m) => m[1]);
    if (!id || /<(?!\/?(?:rect|path|circle|ellipse|polygon)\b)|stroke=|opacity=|transform=|filter=|mask=|style=/.test(inner) || !fills.length || !(alpha ? fills.every((f) => f[0] === "#" || white(f)) : fills.every(white))) return all;
    plain.add(id);
    return `<clipPath id="${id}">${inner}</clipPath>`;
  });
  return plain.size ? out.replace(/ mask="url\(#([^")]+)\)"/g, (all, id: string) => (plain.has(id) ? ` clip-path="url(#${id})"` : all)) : svg;
}

/** How large a picture is read: about twice the design's size (OCR reads small words better), within a pixel budget. */
export const scaleOf = (dw: number, dh: number, exact = false) => Math.max(0.5, Math.min(2, Math.max(1, (exact ? 1600 : 3600) / dw), Math.sqrt(MAX_PIXELS / (dw * dh))));

/** The picture in pixels. `exact`: an SVG whose shapes are known (designVector.ts): its pixels only say its colours, so they need not be large. */
export async function rasterize(bytes: Buffer, svg: boolean, exact = false): Promise<Raster> {
  const meta = await sharp(bytes, svg ? { density: 72 } : {}).metadata();
  const dw = meta.width ?? 0;
  const dh = meta.height ?? 0;
  if (!dw || !dh) throw new DesignReadError("The picture has no size that could be read.");
  const S = scaleOf(dw, dh, exact);
  const image = svg ? sharp(bytes, { density: 72 * S, limitInputPixels: 80_000_000 }) : sharp(bytes, { limitInputPixels: 80_000_000 }).resize(Math.round(dw * S), Math.round(dh * S), { kernel: "lanczos3" });
  const { data, info } = await image.flatten({ background: "#ffffff" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { rgb: data, W: info.width, H: info.height, S: info.width / dw, dw, dh };
}

/** A part of an SVG (in the units it is drawn in, `w` by `h`) as a picture of its own, `k` times as large. */
export async function drawPart(svg: string, w: number, h: number, part: { x: number; y: number; w: number; h: number }, k: number): Promise<Buffer> {
  // The file stays as it is, in a picture that shows the part: its own size and view box are kept.
  const open = /<svg\b[^>]*>/.exec(svg);
  if (!open) throw new DesignReadError("The picture could not be read as an image.");
  const at = open[0];
  const view = /\bviewBox="[^"]*"/.test(at) ? "" : ` viewBox="0 0 ${w} ${h}"`;
  const sized = at.replace(/\s(?:width|height|x|y)="[^"]*"/g, "").replace(/^<svg/, `<svg${view} x="0" y="0" width="${w}" height="${h}"`);
  const xlink = /xmlns:xlink/.test(at) ? "" : ' xmlns:xlink="http://www.w3.org/1999/xlink"';
  const whole = `<svg xmlns="http://www.w3.org/2000/svg"${xlink} width="${Math.round(part.w * k)}" height="${Math.round(part.h * k)}" viewBox="${part.x} ${part.y} ${part.w} ${part.h}" preserveAspectRatio="none">${sized}${svg.slice((open.index ?? 0) + at.length)}</svg>`;
  return sharp(Buffer.from(whole), { limitInputPixels: 80_000_000, unlimited: true }).flatten({ background: "#ffffff" }).png({ compressionLevel: 6 }).toBuffer();
}

export const at = (r: Raster, x: number, y: number): RGB => {
  const i = (y * r.W + x) * 3;
  return [r.rgb[i], r.rgb[i + 1], r.rgb[i + 2]];
};
export const distance = (a: RGB, b: RGB) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
/** A colour as #RRGGBB; one a step from white is white (the edges of a drawing make the paper a little grey). */
export const hex = (c: RGB) => (Math.min(...c) >= 251 ? "#FFFFFF" : `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase()}`);
export const saturation = (c: RGB) => Math.max(...c) - Math.min(...c);

/** The most common colour of a part of the raster (colours grouped finely), with an optional filter. */
export function modeColor(r: Raster, x0: number, y0: number, x1: number, y1: number, keep: (c: RGB) => boolean = () => true): RGB {
  const counts = new Map<number, { n: number; sum: [number, number, number] }>();
  const step = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 40_000)));
  for (let y = Math.max(0, y0); y < Math.min(r.H, y1); y += step)
    for (let x = Math.max(0, x0); x < Math.min(r.W, x1); x += step) {
      const c = at(r, x, y);
      if (!keep(c)) continue;
      const key = ((c[0] >> 3) << 10) | ((c[1] >> 3) << 5) | (c[2] >> 3);
      const bin = counts.get(key) ?? { n: 0, sum: [0, 0, 0] };
      bin.n++;
      bin.sum[0] += c[0];
      bin.sum[1] += c[1];
      bin.sum[2] += c[2];
      counts.set(key, bin);
    }
  let best: { n: number; sum: [number, number, number] } | null = null;
  for (const bin of counts.values()) if (!best || bin.n > best.n) best = bin;
  return best ? [best.sum[0] / best.n, best.sum[1] / best.n, best.sum[2] / best.n] : [255, 255, 255];
}

/* ---------- boxes in the pixels ---------- */

export interface PxBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface Found extends PxBox {
  kind: "filled" | "outlined" | "graphic";
  /** filled: its colour; outlined: its border's; graphic: its ink's. */
  color: RGB;
  /** outlined: the colour inside it. */
  inner?: RGB;
  /** What it stands on. */
  under: RGB;
  radius: number;
  density: number;
  depth: number;
}

export const INK = 12;

/**
 * The connected parts of a region that differ from its background, each with its box, how much of the
 * box it fills and how much of the box's edge it covers. Parts too small to be a card are left out. `ink`: how far
 * from the background a pixel must be to belong to a part.
 */
export function parts(r: Raster, region: PxBox, bg: RGB, minW: number, minH: number, ink = INK) {
  const w = region.x1 - region.x0;
  const h = region.y1 - region.y0;
  if (w <= 2 || h <= 2) return [];
  const label = new Int32Array(w * h).fill(-1);
  const parent: number[] = [];
  const find = (a: number): number => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = ((region.y0 + y) * r.W + region.x0 + x) * 3;
      if (Math.max(Math.abs(r.rgb[i] - bg[0]), Math.abs(r.rgb[i + 1] - bg[1]), Math.abs(r.rgb[i + 2] - bg[2])) <= ink) continue;
      const p = y * w + x;
      let l = -1;
      for (const q of [x > 0 ? p - 1 : -1, y > 0 && x > 0 ? p - w - 1 : -1, y > 0 ? p - w : -1, y > 0 && x < w - 1 ? p - w + 1 : -1]) {
        if (q < 0 || label[q] < 0) continue;
        if (l < 0) l = label[q];
        else union(l, label[q]);
      }
      if (l < 0) {
        l = parent.length;
        parent.push(l);
      }
      label[p] = l;
    }
  const boxes = new Map<number, { x0: number; y0: number; x1: number; y1: number; n: number }>();
  for (let p = 0; p < label.length; p++) {
    if (label[p] < 0) continue;
    const root = find(label[p]);
    label[p] = root;
    const x = p % w;
    const y = (p / w) | 0;
    const b = boxes.get(root);
    if (!b) boxes.set(root, { x0: x, y0: y, x1: x + 1, y1: y + 1, n: 1 });
    else {
      if (x < b.x0) b.x0 = x;
      if (y < b.y0) b.y0 = y;
      if (x + 1 > b.x1) b.x1 = x + 1;
      if (y + 1 > b.y1) b.y1 = y + 1;
      b.n++;
    }
  }
  const out: { box: PxBox; fill: number; edge: number; root: number }[] = [];
  for (const [root, b] of boxes) {
    const bw = b.x1 - b.x0;
    const bh = b.y1 - b.y0;
    if (bw < minW || bh < minH) continue;
    // How much of each side has the part on it (a border, or the edge of a filled box).
    const band = 3;
    let hits = 0;
    for (let x = b.x0; x < b.x1; x++) {
      let top = false;
      let bottom = false;
      for (let k = 0; k < band && !(top && bottom); k++) {
        if (!top && label[(b.y0 + k) * w + x] === root) top = true;
        if (!bottom && label[(b.y1 - 1 - k) * w + x] === root) bottom = true;
      }
      hits += +top + +bottom;
    }
    for (let y = b.y0; y < b.y1; y++) {
      let left = false;
      let right = false;
      for (let k = 0; k < band && !(left && right); k++) {
        if (!left && label[y * w + b.x0 + k] === root) left = true;
        if (!right && label[y * w + b.x1 - 1 - k] === root) right = true;
      }
      hits += +left + +right;
    }
    out.push({ box: { x0: region.x0 + b.x0, y0: region.y0 + b.y0, x1: region.x0 + b.x1, y1: region.y0 + b.y1 }, fill: b.n / (bw * bh), edge: hits / (2 * (bw + bh)), root });
  }
  return out;
}

/** The radius of a box's corners, from where its top edge starts. */
export function cornerRadius(r: Raster, b: PxBox, bg: RGB): number {
  const y = b.y0;
  for (let x = b.x0; x < Math.min(b.x1, b.x0 + 40 * r.S); x++) if (distance(at(r, x, y), bg) > INK * 2) return Math.round(((x - b.x0) / r.S) * 2) / 2;
  return 0;
}

/** Every card-sized box of the picture: filled boxes and outlined boxes (and what is in them), and large drawings. */
/**
 * A large box painted in two or more light tints, each over a good part of it: a floor plan whose zones are
 * coloured, not a card (a card and its band are one colour).
 */
export function tintedPlan(r: Raster, b: PxBox, /** The least part of the box each tint covers. */ share = 0.08): boolean {
  if ((b.x1 - b.x0) * (b.y1 - b.y0) < 0.04 * r.W * r.H) return false;
  const counts = new Map<number, number>();
  let all = 0;
  const step = Math.max(1, Math.floor(Math.sqrt(((b.x1 - b.x0) * (b.y1 - b.y0)) / 40_000)));
  for (let y = b.y0; y < b.y1; y += step)
    for (let x = b.x0; x < b.x1; x += step) {
      const c = at(r, x, y);
      all++;
      if (Math.max(...c) < 200 || Math.min(...c) < 150 || Math.max(...c) - Math.min(...c) < 8) continue;
      const key = ((c[0] >> 3) << 10) | ((c[1] >> 3) << 5) | (c[2] >> 3);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  return [...counts.values()].filter((n) => n >= all * share).length >= 2;
}
/** The plan of a building with straight outer walls: its outline alone looks like a card's, but it is far larger and painted in zones. Never the frame round a whole page. */
export function walledPlan(r: Raster, b: PxBox): boolean {
  const part = ((b.x1 - b.x0) * (b.y1 - b.y0)) / (r.W * r.H);
  return part >= 0.15 && part <= 0.75 && tintedPlan(r, b, 0.15);
}

/** The colour of a box's border, from its left and top side: at each place the pixel farthest from what is around it. */
export function borderColor(r: Raster, b: PxBox, line: number, bg: RGB, inner: RGB, ink = INK): RGB {
  const seen: RGB[] = [];
  const look = (pixels: RGB[]) => {
    const best = pixels.map((c) => ({ c, d: Math.min(distance(c, bg), distance(c, inner)) })).sort((p, q) => q.d - p.d)[0];
    if (best && best.d > ink) seen.push(best.c);
  };
  for (let i = 1; i < 24; i++) {
    const y = Math.round(b.y0 + ((b.y1 - b.y0) * i) / 24);
    const x = Math.round(b.x0 + ((b.x1 - b.x0) * i) / 24);
    look(Array.from({ length: line }, (_, k) => at(r, Math.min(r.W - 1, b.x0 + k), Math.min(r.H - 1, y))));
    look(Array.from({ length: line }, (_, k) => at(r, Math.min(r.W - 1, x), Math.min(r.H - 1, b.y0 + k))));
  }
  if (!seen.length) return modeColor(r, b.x0, b.y0, b.x0 + line, b.y1, (c) => distance(c, bg) > ink);
  const middle = (k: number) => seen.map((c) => c[k]).sort((p, q) => p - q)[seen.length >> 1];
  return [middle(0), middle(1), middle(2)];
}

export function findBoxes(r: Raster, page: RGB): Found[] {
  const found: Found[] = [];
  const minW = 36 * r.S;
  const minH = 18 * r.S;
  const walk = (region: PxBox, bg: RGB, depth: number) => {
    for (const p of parts(r, region, bg, minW, minH)) {
      const b = p.box;
      const radius = cornerRadius(r, b, bg);
      if (p.fill >= 0.85 && !tintedPlan(r, b)) {
        const color = modeColor(r, b.x0, b.y0, b.x1, b.y1);
        found.push({ ...b, kind: "filled", color, under: bg, radius, density: p.fill, depth });
        if (depth < 3) walk({ x0: b.x0 + Math.ceil(r.S), y0: b.y0 + Math.ceil(r.S), x1: b.x1 - Math.ceil(r.S), y1: b.y1 - Math.ceil(r.S) }, color, depth + 1);
      } else if (p.edge >= 0.9 && p.fill < 0.5 && !walledPlan(r, b)) {
        const line = Math.ceil(2 * r.S);
        const inside = { x0: b.x0 + line, y0: b.y0 + line, x1: b.x1 - line, y1: b.y1 - line };
        const inner = modeColor(r, inside.x0, inside.y0, inside.x1, inside.y1);
        const border = borderColor(r, b, line, bg, inner);
        found.push({ ...b, kind: "outlined", color: border, inner, under: bg, radius, density: p.fill, depth });
        if (depth < 3) walk(inside, inner, depth + 1);
      } else {
        found.push({ ...b, kind: "graphic", color: modeColor(r, b.x0, b.y0, b.x1, b.y1, (c) => distance(c, bg) > INK), under: bg, radius: 0, density: p.fill, depth });
      }
    }
  };
  walk({ x0: 0, y0: 0, x1: r.W, y1: r.H }, page, 0);
  return found;
}
