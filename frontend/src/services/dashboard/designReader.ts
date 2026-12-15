import { randomBytes } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { createWorker, OEM, PSM } from "tesseract.js";
import { DESIGN_AREA_MAX, DESIGN_ITEM_MAX, DESIGN_LABEL_MAX, DESIGN_OUTLINE_MAX, DESIGN_SECTION_MAX, statusOfWord, type DesignArea, type DesignBox, type DesignItem, type DesignKind, type DesignLegend, type DesignReading, type DesignSection, type DesignSlot, type FloorDesign } from "./design";
import { distanceToOutline, findPlanZones, insideOutline } from "./planZones";
import { zoneAccent } from "./zoneColors";

/**
 * Reads an uploaded picture of a floor's dashboard design (PNG, JPG or SVG) on this server, with no
 * outside service: the picture is drawn into pixels, its boxes, coloured header bands and floor-plan
 * drawing are found in the pixels, and its words are read with OCR (Tesseract, English). From these it
 * makes the floor's design (design.ts): every card with its title, colours, icon and tiles in their
 * places, the floor plan, the plan's legend and the names written on the plan. A picture of a floor plan
 * alone gives the plan and its names, with no card. Layout information only: no device is read or mapped.
 */

/* ---------- pixels ---------- */

type RGB = [number, number, number];
interface Raster {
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

async function rasterize(bytes: Buffer, svg: boolean): Promise<Raster> {
  const meta = await sharp(bytes, svg ? { density: 72 } : {}).metadata();
  const dw = meta.width ?? 0;
  const dh = meta.height ?? 0;
  if (!dw || !dh) throw new DesignReadError("The picture has no size that could be read.");
  // About twice the design's size (OCR reads small words better), within a pixel budget.
  const S = Math.max(0.5, Math.min(2, Math.max(1, 3600 / dw), Math.sqrt(MAX_PIXELS / (dw * dh))));
  const image = svg ? sharp(bytes, { density: 72 * S, limitInputPixels: 80_000_000 }) : sharp(bytes, { limitInputPixels: 80_000_000 }).resize(Math.round(dw * S), Math.round(dh * S), { kernel: "lanczos3" });
  const { data, info } = await image.flatten({ background: "#ffffff" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { rgb: data, W: info.width, H: info.height, S: info.width / dw, dw, dh };
}

const at = (r: Raster, x: number, y: number): RGB => {
  const i = (y * r.W + x) * 3;
  return [r.rgb[i], r.rgb[i + 1], r.rgb[i + 2]];
};
const distance = (a: RGB, b: RGB) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
/** A colour as #RRGGBB; one a step from white is white (the edges of a drawing make the paper a little grey). */
const hex = (c: RGB) => (Math.min(...c) >= 251 ? "#FFFFFF" : `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase()}`);
const saturation = (c: RGB) => Math.max(...c) - Math.min(...c);

/** The most common colour of a part of the raster (colours grouped finely), with an optional filter. */
function modeColor(r: Raster, x0: number, y0: number, x1: number, y1: number, keep: (c: RGB) => boolean = () => true): RGB {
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

interface PxBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
interface Found extends PxBox {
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

const INK = 12;

/**
 * The connected parts of a region that differ from its background, each with its box, how much of the
 * box it fills and how much of the box's edge it covers. Parts too small to be a card are left out.
 */
function parts(r: Raster, region: PxBox, bg: RGB, minW: number, minH: number) {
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
      if (Math.max(Math.abs(r.rgb[i] - bg[0]), Math.abs(r.rgb[i + 1] - bg[1]), Math.abs(r.rgb[i + 2] - bg[2])) <= INK) continue;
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
function cornerRadius(r: Raster, b: PxBox, bg: RGB): number {
  const y = b.y0;
  for (let x = b.x0; x < Math.min(b.x1, b.x0 + 40 * r.S); x++) if (distance(at(r, x, y), bg) > INK * 2) return Math.round(((x - b.x0) / r.S) * 2) / 2;
  return 0;
}

/** Every card-sized box of the picture: filled boxes and outlined boxes (and what is in them), and large drawings. */
/**
 * A large box painted in two or more light tints, each over a good part of it: a floor plan whose zones are
 * coloured, not a card (a card and its band are one colour).
 */
function tintedPlan(r: Raster, b: PxBox, /** The least part of the box each tint covers. */ share = 0.08): boolean {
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
function walledPlan(r: Raster, b: PxBox): boolean {
  const part = ((b.x1 - b.x0) * (b.y1 - b.y0)) / (r.W * r.H);
  return part >= 0.15 && part <= 0.75 && tintedPlan(r, b, 0.15);
}

function findBoxes(r: Raster, page: RGB): Found[] {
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
        const border = modeColor(r, b.x0, b.y0 + Math.round((b.y1 - b.y0) / 2) - 2, b.x0 + line, b.y0 + Math.round((b.y1 - b.y0) / 2) + 2, (c) => distance(c, bg) > INK && distance(c, inner) > INK);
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

/* ---------- words ---------- */

interface Word {
  text: string;
  conf: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
interface Line extends PxBox {
  text: string;
  words: Word[];
  conf: number;
}

/** The English words of Tesseract, installed with the app (@tesseract.js-data/eng): nothing is downloaded. */
const LANG_PATH = path.join(/* turbopackIgnore: true */ process.cwd(), "node_modules", "@tesseract.js-data", "eng", "4.0.0_best_int");

/** One reading at a time on this server: OCR uses the processor fully. */
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

async function readWords(r: Raster): Promise<Word[]> {
  const raw = sharp(r.rgb, { raw: { width: r.W, height: r.H, channels: 3 } });
  const png = await raw.clone().png({ compressionLevel: 1 }).toBuffer();
  // The same in grey, with light tints made white: OCR finds one threshold for the whole picture, and a plan painted
  // in large light tints (its zones) can hide the words written on them.
  const whitened = await raw.clone().greyscale().linear(255 / 230, 0).png({ compressionLevel: 1 }).toBuffer();
  const worker = await createWorker("eng", OEM.LSTM_ONLY, { langPath: LANG_PATH, gzip: true, cacheMethod: "none", logger: () => undefined, errorHandler: () => undefined });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, preserve_interword_spaces: "1" });
    const recognize = async (image: Buffer) => {
      const { data } = await worker.recognize(image, {}, { blocks: true, text: false });
      const words: Word[] = [];
      for (const block of data.blocks ?? [])
        for (const paragraph of block.paragraphs)
          for (const line of paragraph.lines)
            for (const w of line.words) {
              const text = w.text.trim();
              if (text) words.push({ text, conf: w.confidence, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 });
            }
      return words;
    };
    const words = await recognize(png);
    // The second reading adds the words the first did not find: where the first has a word that is read well
    // enough to be used, it stays; one read too poorly is replaced.
    const meets = (a: Word, b: Word) => Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0) && Math.min(a.y1, b.y1) > Math.max(a.y0, b.y0);
    for (const w of await recognize(whitened)) {
      const under = words.filter((o) => meets(o, w));
      if (under.some((o) => o.conf >= 60) || w.conf < 60) {
        if (under.length) continue;
      }
      for (const o of under) words.splice(words.indexOf(o), 1);
      words.push(w);
    }
    return words;
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}

/** A word that is a word: letters or digits, read with confidence; the marks around it are left out. */
function cleanWord(w: Word, strict: boolean): Word | null {
  const text = w.text.replace(/^[^\p{L}\p{N}(-]+/u, "").replace(/^-+(?![\p{L}\p{N}])/u, "").replace(/[^\p{L}\p{N})%°.:]+$/u, "");
  if (!text || !/[\p{L}\p{N}]/u.test(text)) return null;
  if (w.conf < (strict ? 80 : 60)) return null;
  // A lone letter or mark (an icon read as a letter) is not a word, except a number.
  if (text.length === 1 && !/\d/.test(text) && w.conf < 90) return null;
  return { ...w, text };
}

/** Words in lines: on one row and close together. A wide gap starts another line (two labels on one row). */
function lines(words: Word[]): Line[] {
  const sorted = [...words].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const rows: Word[][] = [];
  for (const w of sorted) {
    const mid = (w.y0 + w.y1) / 2;
    const row = rows.find((ws) => {
      const last = ws[ws.length - 1];
      const h = Math.max(last.y1 - last.y0, w.y1 - w.y0);
      return Math.abs((last.y0 + last.y1) / 2 - mid) < h * 0.45;
    });
    if (row) row.push(w);
    else rows.push([w]);
  }
  const out: Line[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x0 - b.x0);
    let current: Word[] = [];
    const flush = () => {
      if (!current.length) return;
      out.push({ x0: Math.min(...current.map((w) => w.x0)), y0: Math.min(...current.map((w) => w.y0)), x1: Math.max(...current.map((w) => w.x1)), y1: Math.max(...current.map((w) => w.y1)), text: current.map((w) => w.text).join(" "), words: current, conf: current.reduce((s, w) => s + w.conf, 0) / current.length });
      current = [];
    };
    for (const w of row) {
      const last = current[current.length - 1];
      const h = Math.max(...row.map((x) => x.y1 - x.y0));
      if (last && w.x0 - last.x1 > h * 1.6) flush();
      current.push(w);
    }
    flush();
  }
  return out;
}

/* ---------- the design ---------- */

export class DesignReadError extends Error {}

const inside = (a: PxBox, b: PxBox, slack = 0) => a.x0 >= b.x0 - slack && a.y0 >= b.y0 - slack && a.x1 <= b.x1 + slack && a.y1 <= b.y1 + slack;
const centreIn = (a: PxBox, b: PxBox) => (a.x0 + a.x1) / 2 >= b.x0 && (a.x0 + a.x1) / 2 <= b.x1 && (a.y0 + a.y1) / 2 >= b.y0 && (a.y0 + a.y1) / 2 <= b.y1;
const area = (b: PxBox) => (b.x1 - b.x0) * (b.y1 - b.y0);
const union = (list: PxBox[]): PxBox => ({ x0: Math.min(...list.map((b) => b.x0)), y0: Math.min(...list.map((b) => b.y0)), x1: Math.max(...list.map((b) => b.x1)), y1: Math.max(...list.map((b) => b.y1)) });
const overlaps = (a: PxBox, b: PxBox) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const newId = (prefix: string) => `${prefix}${randomBytes(5).toString("hex")}`;
const clip = (text: string) => text.replace(/[\u0000-\u001F\u007F<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, DESIGN_LABEL_MAX);
/** A value written in the design as a sample ("0 kWh", "23.5 °C", "--"): not a name. */
const sampleValue = (text: string) => /^[-–—\s]*$|^[\d.,:\s%°±+-]+\s*[\p{L}°%/³²]{0,5}$/u.test(text);
/** Names of readings: a card whose tiles are these is one piece of equipment and its readings. */
const READING = /^(flow( rate)?|totali[sz]er|total|temperature|temp|humidity|rh|pressure|voltage|current|power|active power|energy|kwh|kw|kva|status|run status|state|set ?point|frequency|level|co2|co₂|pm ?2\.?5|pm ?10|tvoc|aqi|speed|load|power factor|pf|consumption|today|yesterday|runtime|run hours|battery|charge|input|output|supply|return|dew point|vibration|alarm)\b/i;
const COMPASS = /^(north|south|east|west)$/i;

/** The size of a written line's letters, from the height its letters take. */
function fontSize(line: Line, S: number): number {
  // The words of two letters or more give the height (a lone character's box is often taller than its letter).
  const long = line.words.filter((w) => w.text.length >= 2).map((w) => w.y1 - w.y0).sort((a, b) => a - b);
  const h = (long.length ? long[Math.floor(long.length / 2)] : line.y1 - line.y0) / S;
  const t = (line.words.filter((w) => w.text.length >= 2).map((w) => w.text).join(" ")) || line.text;
  const up = /[A-Z0-9bdfhklt(){}[\]|/\\']/.test(t);
  const down = /[gjpqy,;()[\]{}]/.test(t);
  const em = up && down ? h / 0.98 : up ? h / 0.74 : down ? h / 0.76 : h / 0.54;
  return Math.round(Math.min(40, Math.max(9, em)) * 2) / 2;
}

/** The colour a line is written in: its darkest pixels against what it stands on. */
function inkOf(r: Raster, b: PxBox, under: RGB): string {
  let best = 0;
  for (let y = b.y0; y < b.y1; y += 1) for (let x = b.x0; x < b.x1; x += 1) best = Math.max(best, distance(at(r, x, y), under));
  const sum = [0, 0, 0];
  let n = 0;
  for (let y = b.y0; y < b.y1; y++)
    for (let x = b.x0; x < b.x1; x++) {
      const c = at(r, x, y);
      if (distance(c, under) < best * 0.8) continue;
      sum[0] += c[0];
      sum[1] += c[1];
      sum[2] += c[2];
      n++;
    }
  return n ? hex([sum[0] / n, sum[1] / n, sum[2] / n]) : "#2B2B2B";
}

/** The saturated colour (a legend's dot) in a part of the raster, if there is one. */
function dotColor(r: Raster, b: PxBox): RGB | null {
  const sum = [0, 0, 0];
  let n = 0;
  for (let y = Math.max(0, b.y0); y < Math.min(r.H, b.y1); y++)
    for (let x = Math.max(0, b.x0); x < Math.min(r.W, b.x1); x++) {
      const c = at(r, x, y);
      if (saturation(c) < 120) continue;
      sum[0] += c[0];
      sum[1] += c[1];
      sum[2] += c[2];
      n++;
    }
  return n >= 4 * r.S * r.S ? [sum[0] / n, sum[1] / n, sum[2] / n] : null;
}

/** A small picture (data: address) of a part of the raster. */
async function crop(r: Raster, b: PxBox): Promise<string> {
  const x0 = Math.max(0, Math.floor(b.x0));
  const y0 = Math.max(0, Math.floor(b.y0));
  const width = Math.min(r.W, Math.ceil(b.x1)) - x0;
  const height = Math.min(r.H, Math.ceil(b.y1)) - y0;
  const png = await sharp(r.rgb, { raw: { width: r.W, height: r.H, channels: 3 } }).extract({ left: x0, top: y0, width, height }).png({ palette: true, colours: 64 }).toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

/** The icon in a header: what is drawn right of the title (not a word), when it is icon-sized. */
async function headerIcon(r: Raster, head: PxBox, title: Line | undefined, fill: RGB, words: Line[]): Promise<{ box: PxBox; src: string } | null> {
  const from = title ? title.x1 + 8 * r.S : head.x0 + (head.x1 - head.x0) / 2;
  let box: PxBox | null = null;
  for (let y = head.y0 + 1; y < head.y1 - 1; y++)
    for (let x = Math.ceil(from); x < head.x1 - 1; x++) {
      if (words.some((l) => x >= l.x0 && x < l.x1 && y >= l.y0 && y < l.y1)) continue;
      if (distance(at(r, x, y), fill) <= 40) continue;
      box = box ? { x0: Math.min(box.x0, x), y0: Math.min(box.y0, y), x1: Math.max(box.x1, x + 1), y1: Math.max(box.y1, y + 1) } : { x0: x, y0: y, x1: x + 1, y1: y + 1 };
    }
  if (!box) return null;
  const w = (box.x1 - box.x0) / r.S;
  const h = (box.y1 - box.y0) / r.S;
  if (w < 6 || h < 6 || w > 64 || h > 64) return null;
  const pad = 2 * r.S;
  const padded = { x0: box.x0 - pad, y0: box.y0 - pad, x1: box.x1 + pad, y1: box.y1 + pad };
  return { box: padded, src: await crop(r, padded) };
}

export interface DesignRead {
  design: FloorDesign;
  /** The floor plan of the design as a PNG (the floor's picture); null when the design has none, or when the whole picture is the plan. */
  plan: Buffer | null;
  /** Where the design's frame starts on the picture, and the picture's size, in the design's units: a box of the design is at origin + box on the picture. */
  origin?: { x: number; y: number };
  size?: { w: number; h: number };
}

/**
 * Reads a picture. `previous` is the floor's design before: a card, tile or name that is there again
 * keeps its id, and so its mapping.
 */
export function readDesign(bytes: Buffer, svg: boolean, previous: FloorDesign | null = null): Promise<DesignRead> {
  return oneAtATime(() => read(bytes, svg, previous));
}

async function read(bytes: Buffer, svg: boolean, previous: FloorDesign | null): Promise<DesignRead> {
  let r: Raster;
  try {
    r = await rasterize(bytes, svg);
  } catch (e) {
    if (e instanceof DesignReadError) throw e;
    throw new DesignReadError("The picture could not be read as an image.");
  }
  const S = r.S;
  const page = modeColor(r, 0, 0, r.W, r.H);
  const boxes = findBoxes(r, page);
  const raw = await readWords(r);
  const cleaned = raw.flatMap((w) => cleanWord(w, false) ?? []);
  const allLines = lines(cleaned);
  const notes: string[] = [];

  /* The floor plan: the largest drawing, with what is close around it; in the card that holds it, when one does. */
  const drawings = boxes.filter((b) => b.kind === "graphic").sort((a, b) => area(b) - area(a));
  const seed = drawings[0] && area(drawings[0]) >= 0.06 * r.W * r.H ? drawings[0] : null;
  let planBox: PxBox | null = null;
  if (seed) {
    const near = 0.03 * Math.max(r.W, r.H);
    const grown = { x0: seed.x0 - near, y0: seed.y0 - near, x1: seed.x1 + near, y1: seed.y1 + near };
    planBox = union([seed, ...drawings.filter((d) => d !== seed && d.depth === seed.depth && inside(d, grown))]);
    const holder = boxes.filter((b) => b.kind !== "graphic" && inside(planBox as PxBox, b, 2) && area(b) <= area(planBox as PxBox) * 2.2).sort((a, b) => area(a) - area(b))[0];
    if (holder) planBox = { x0: holder.x0, y0: holder.y0, x1: holder.x1, y1: holder.y1 };
  }

  /* The legend: "<title>: <item> <item> …" on one row, with a coloured dot before each item. */
  let legend: (DesignLegend & { px: PxBox }) | null = null;
  for (const colon of cleaned.filter((w) => w.text.endsWith(":"))) {
    const h = colon.y1 - colon.y0;
    const mid = (colon.y0 + colon.y1) / 2;
    const row = cleaned.filter((w) => Math.abs((w.y0 + w.y1) / 2 - mid) < h * 0.5).sort((a, b) => a.x0 - b.x0);
    const after: Word[] = [];
    for (const w of row.filter((w) => w.x0 > colon.x1)) {
      const last = after[after.length - 1] ?? colon;
      if (w.x0 - last.x1 > h * 6) break;
      after.push(w);
    }
    const titleWords: Word[] = [colon];
    for (const w of row.filter((w) => w.x1 < colon.x0).reverse()) {
      if (titleWords[0].x0 - w.x1 > h * 1.6) break;
      titleWords.unshift(w);
    }
    const items: { words: Word[]; color: RGB }[] = [];
    for (const w of after) {
      const wh = w.y1 - w.y0;
      const dot = dotColor(r, { x0: Math.round(w.x0 - wh * 1.8), y0: w.y0 - Math.round(wh * 0.3), x1: w.x0 - 1, y1: w.y1 + Math.round(wh * 0.3) });
      if (dot) items.push({ words: [w], color: dot });
      else if (items.length) items[items.length - 1].words.push(w);
    }
    if (items.length < 2) continue;
    const line: Line = { ...union([...titleWords, ...after]), text: [...titleWords, ...after].map((w) => w.text).join(" "), words: [...titleWords, ...after], conf: 100 };
    const holder = boxes.filter((b) => b.kind !== "graphic" && inside(line, b, 1) && area(b) < area(line) * 6).sort((a, b) => area(a) - area(b))[0];
    const px = holder ?? { x0: line.x0 - 10 * S, y0: line.y0 - 8 * S, x1: line.x1 + 10 * S, y1: line.y1 + 8 * S };
    const under = holder ? (holder.kind === "outlined" ? (holder.inner as RGB) : holder.color) : page;
    const titleLine: Line = { ...union(titleWords), text: titleWords.map((w) => w.text).join(" "), words: titleWords, conf: 100 };
    legend = {
      title: clip(titleLine.text.replace(/:$/, "")),
      box: toBox(px, S),
      text: { size: fontSize(titleLine, S), color: inkOf(r, titleLine, under) },
      fill: hex(under),
      border: holder?.kind === "outlined" ? hex(holder.color) : null,
      radius: holder?.radius ?? 6,
      items: items.map((i) => ({ label: clip(i.words.map((w) => w.text).join(" ")), color: hex(i.color), status: statusOfWord(i.words.map((w) => w.text).join(" ")) })),
      px,
    };
    break;
  }
  const words = allLines.filter((l) => !(legend && centreIn(l, legend.px)));

  /* Cards and tiles: every filled or outlined box out of the plan and the legend. */
  const cardBoxes = boxes.filter((b) => b.kind !== "graphic" && !(planBox && overlaps(b, planBox) && area(b) <= area(planBox)) && !(legend && inside(b, legend.px, 2)) && !(planBox && inside(planBox, b, 2)));
  const parentOf = (b: Found) => cardBoxes.filter((o) => o !== b && inside(b, o, 1) && area(o) > area(b)).sort((a, c) => area(a) - area(c))[0] ?? null;
  const textIn = (b: PxBox) => words.filter((l) => centreIn(l, b));
  const childrenOf = (b: Found) => cardBoxes.filter((o) => parentOf(o) === b);

  interface Draft {
    card: Found | null;
    band: Found | null;
    tiles: Found[];
    title: Line | undefined;
    px: PxBox;
  }
  const drafts: Draft[] = [];
  const used = new Set<Found>();
  const top = cardBoxes.filter((b) => !parentOf(b));
  // A design exported at twice its size has bands twice as high.
  const bandMax = Math.max(140, (r.H / S) * 0.1);
  const isBand = (b: Found) => b.kind === "filled" && distance(b.color, b.under) > INK && (b.y1 - b.y0) / S <= bandMax && (b.x1 - b.x0) / S >= 100 && textIn(b).length > 0 && childrenOf(b).filter((c) => textIn(c).length).length === 0;

  // A card that holds tiles: its header band (a coloured box across its top), its title and its tiles.
  for (const card of top) {
    const kids = childrenOf(card);
    if (!kids.length || isBand(card)) continue;
    const band = kids.find((k) => k.kind === "filled" && (k.x1 - k.x0) >= (card.x1 - card.x0) * 0.9 && k.y0 - card.y0 <= 4 * S && textIn(k).length) ?? null;
    const tiles = kids.filter((k) => k !== band && (textIn(k).length || k.kind === "outlined"));
    const head = band ?? { x0: card.x0, y0: card.y0, x1: card.x1, y1: tiles.length ? Math.min(...tiles.map((t) => t.y0)) : card.y1 };
    const title = words.filter((l) => centreIn(l, head) && !tiles.some((t) => centreIn(l, t))).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)[0];
    // Boxes in a box with no word in them (a frame drawn round the page, a filled outline) are not a card.
    if (!title && !tiles.some((t) => textIn(t).length)) continue;
    drafts.push({ card, band, tiles, title, px: card });
    used.add(card);
    kids.forEach((k) => used.add(k));
  }
  // A header band on its own: the tiles below it, within its width, up to the next band, make its card.
  const bands = top.filter((b) => !used.has(b) && isBand(b)).sort((a, b) => a.y0 - b.y0);
  for (const band of bands) {
    const below = bands.filter((o) => o !== band && o.y0 >= band.y1 - 2 && o.x0 < band.x1 && band.x0 < o.x1).map((o) => o.y0);
    const limit = below.length ? Math.min(...below) : r.H;
    const tiles = top.filter((t) => !used.has(t) && t !== band && !bands.includes(t) && t.y0 >= band.y1 - 2 && t.y1 <= limit && t.x0 >= band.x0 - 2 * S && t.x1 <= band.x1 + 2 * S);
    const title = textIn(band).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)[0];
    const inset = tiles.length ? Math.max(0, Math.min(...tiles.map((t) => t.x0)) - band.x0) : 12 * S;
    const px = tiles.length ? { x0: band.x0, y0: band.y0, x1: band.x1, y1: Math.max(...tiles.map((t) => t.y1)) + inset } : band;
    drafts.push({ card: null, band, tiles, title, px });
    used.add(band);
    tiles.forEach((t) => used.add(t));
  }
  // Tiles under a title written on the page (no band, no card around them).
  const loose = top.filter((b) => !used.has(b) && (textIn(b).length || b.kind === "outlined"));
  const looseTitles = words.filter((l) => !cardBoxes.some((b) => centreIn(l, b)) && !(planBox && centreIn(l, planBox)));
  for (const title of looseTitles.sort((a, b) => a.y0 - b.y0)) {
    const h = title.y1 - title.y0;
    const first = loose.filter((t) => !used.has(t) && t.y0 >= title.y1 && t.y0 - title.y1 <= h * 4 && Math.abs(t.x0 - title.x0) <= 24 * S)[0];
    if (!first) continue;
    const row = loose.filter((t) => !used.has(t) && t.y0 >= title.y1 && t.x0 >= title.x0 - 24 * S);
    const tiles = row.filter((t) => t.y0 - first.y0 < (first.y1 - first.y0) * 6 && !looseTitles.some((o) => o !== title && o.y0 > title.y1 && o.y1 <= t.y0 && o.x0 <= t.x1 && t.x0 <= o.x1));
    if (!tiles.length) continue;
    drafts.push({ card: null, band: null, tiles, title, px: union([title, ...tiles]) });
    tiles.forEach((t) => used.add(t));
  }
  // A box with words that is in no card: a card of its own (a headline card).
  for (const b of loose.filter((t) => !used.has(t) && textIn(t).length)) {
    drafts.push({ card: b, band: null, tiles: [], title: textIn(b).sort((a, c) => a.y0 - c.y0 || a.x0 - c.x0)[0], px: b });
    used.add(b);
  }

  /* The cards, as the page draws them. */
  const before = new Map((previous?.sections ?? []).map((s) => [s.title.toLowerCase(), s]));
  const sections: DesignSection[] = [];
  // In reading order: cards whose tops are on one row, left to right.
  for (const d of drafts.sort((a, b) => (Math.abs(a.px.y0 - b.px.y0) > 8 * S ? a.px.y0 - b.px.y0 : a.px.x0 - b.px.x0)).slice(0, DESIGN_SECTION_MAX)) {
    const cardFill: RGB = d.card ? (d.card.kind === "outlined" ? (d.card.inner as RGB) : d.card.color) : page;
    const title = d.title ? clip(d.title.text) : "";
    if (!title) notes.push(`A card at ${Math.round(d.px.x0 / S)}, ${Math.round(d.px.y0 / S)} has no title that could be read; it is named “Card”.`);
    const headPx = d.band ?? { x0: d.px.x0, y0: d.px.y0, x1: d.px.x1, y1: d.tiles.length ? Math.min(...d.tiles.map((t) => t.y0)) - 4 * S : d.title ? d.title.y1 + 6 * S : d.px.y0 + 40 * S };
    const headFill: RGB = d.band ? d.band.color : cardFill;
    const icon = await headerIcon(r, headPx, d.title, headFill, words);
    const old = before.get((title || "Card").toLowerCase());
    const oldItems = new Map((old?.items ?? []).map((i) => [i.label.toLowerCase(), i.id]));
    // The tiles in reading order: by rows, then left to right.
    const tiles = [...d.tiles].sort((a, b) => (Math.abs(a.y0 - b.y0) > 6 * S ? a.y0 - b.y0 : a.x0 - b.x0)).slice(0, DESIGN_ITEM_MAX);
    const items: DesignItem[] = [];
    // A card with no tiles is one tile itself (a headline card): its value is shown under the title.
    const sources = tiles.length ? tiles : [d.px as Found];
    sources.forEach((t, n) => {
      const inTile = textIn(t).filter((l) => !(tiles.length === 0 && d.title && l === d.title) && !sampleValue(l.text)).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
      const labelLine = tiles.length ? inTile[0] : d.title;
      const label = labelLine ? clip(labelLine.text) : `${title || "Card"} ${n + 1}`;
      const tileUnder: RGB = t.kind === "outlined" ? (t.inner as RGB) : t.kind === "filled" ? t.color : cardFill;
      items.push({
        id: oldItems.get(label.toLowerCase()) ?? newId("di"),
        label,
        box: rel(toBox(t, S), d.px, S),
        labelX: labelLine ? round((labelLine.x0 - t.x0) / S) : 12,
        labelY: labelLine ? round((labelLine.y0 - t.y0) / S) : 12,
        text: labelLine ? { size: fontSize(labelLine, S), color: inkOf(r, labelLine, tileUnder) } : { size: 14, color: "#646465" },
      });
      if (!labelLine && tiles.length) notes.push(`${title || "A card"}: a tile has no name that could be read; it is named “${label}”.`);
    });
    const readings = items.filter((i) => READING.test(i.label)).length;
    const kind: DesignKind = tiles.length && readings >= Math.ceil(items.length / 2) ? "fields" : /consumption|energy|kwh|meters?\b/i.test(title) ? "energy" : "units";
    const tileStyle = tiles[0];
    sections.push({
      id: old?.id ?? newId("ds"),
      title: title || "Card",
      kind: old?.kind ?? kind,
      box: toBox(d.px, S),
      fill: hex(cardFill),
      border: d.card?.kind === "outlined" ? hex(d.card.color) : null,
      radius: d.card?.radius ?? d.band?.radius ?? 4,
      head: {
        h: round((headPx.y1 - d.px.y0) / S),
        fill: d.band ? hex(d.band.color) : null,
        text: d.title ? { size: fontSize(d.title, S), color: inkOf(r, d.title, headFill) } : { size: 16, color: "#2B2B2B" },
        titleX: d.title ? round((d.title.x0 - d.px.x0) / S) : 12,
        titleY: d.title ? round((d.title.y0 - d.px.y0) / S) : 12,
        icon: icon ? { box: rel(toBox(icon.box, S), d.px, S), src: icon.src } : null,
      },
      tile: tileStyle ? { fill: hex(tileStyle.kind === "outlined" ? (tileStyle.inner as RGB) : tileStyle.color), border: tileStyle.kind === "outlined" ? hex(tileStyle.color) : null, radius: tileStyle.radius } : { fill: hex(cardFill), border: null, radius: 0 },
      items,
    });
  }
  if (drafts.length > DESIGN_SECTION_MAX) notes.push(`Only the first ${DESIGN_SECTION_MAX} cards are kept.`);

  /* No card at all: the picture is a floor plan; all of it is the plan. */
  if (!sections.length) planBox = { x0: 0, y0: 0, x1: r.W, y1: r.H };
  else if (planBox) {
    // The plan keeps a margin of the design around its drawing (the compass names, the paper), up to the cards next to it.
    const m = Math.max(12 * S, 0.025 * Math.max(planBox.x1 - planBox.x0, planBox.y1 - planBox.y0));
    const grown = { x0: Math.max(0, planBox.x0 - m), y0: Math.max(0, planBox.y0 - m), x1: Math.min(r.W, planBox.x1 + m), y1: Math.min(r.H, planBox.y1 + m) };
    for (const s of sections.map((c) => fromBox(c.box, S))) {
      if (!overlaps(grown, s)) continue;
      const p = planBox;
      if (s.x0 >= p.x1) grown.x1 = Math.min(grown.x1, s.x0 - 4 * S);
      else if (s.x1 <= p.x0) grown.x0 = Math.max(grown.x0, s.x1 + 4 * S);
      else if (s.y0 >= p.y1) grown.y1 = Math.min(grown.y1, s.y0 - 4 * S);
      else if (s.y1 <= p.y0) grown.y0 = Math.max(grown.y0, s.y1 + 4 * S);
    }
    planBox = { x0: Math.min(grown.x0, planBox.x0), y0: Math.min(grown.y0, planBox.y0), x1: Math.max(grown.x1, planBox.x1), y1: Math.max(grown.y1, planBox.y1) };
  }

  /* The names written on the plan, and the zones and reading boxes it draws. */
  const areas = planBox ? await planAreas(r, planBox, allLines, raw, legend?.px ?? null, previous?.areas ?? [], notes, (x, y) => [x / S, y / S], S) : [];

  /* The dashboard's own frame: everything that was found, from its top left corner (a page header above it, such as a logo, is left out). */
  const extents = [...sections.map((s) => fromBox(s.box, S)), ...(planBox ? [planBox] : []), ...(legend ? [legend.px] : [])];
  const frame = extents.length ? union(extents) : { x0: 0, y0: 0, x1: r.W, y1: r.H };
  const shift = (b: DesignBox): DesignBox => ({ x: round(b.x - frame.x0 / S), y: round(b.y - frame.y0 / S), w: b.w, h: b.h });

  // A picture with cards gives its plan as a picture of its own; a floor plan alone stays the picture that was uploaded.
  let planPng: Buffer | null = null;
  if (planBox && sections.length) {
    const x0 = Math.max(0, Math.floor(planBox.x0));
    const y0 = Math.max(0, Math.floor(planBox.y0));
    const width = Math.min(r.W, Math.ceil(planBox.x1)) - x0;
    const height = Math.min(r.H, Math.ceil(planBox.y1)) - y0;
    let image = sharp(r.rgb, { raw: { width: r.W, height: r.H, channels: 3 } }).extract({ left: x0, top: y0, width, height });
    // The legend is drawn by the page (it shows the live statuses): the design's own is taken out of the picture.
    if (legend && overlaps(legend.px, planBox)) {
      const lx = Math.max(0, Math.floor(legend.px.x0) - x0);
      const ly = Math.max(0, Math.floor(legend.px.y0) - y0);
      const lw = Math.min(width - lx, Math.ceil(legend.px.x1 - legend.px.x0) + 2);
      const lh = Math.min(height - ly, Math.ceil(legend.px.y1 - legend.px.y0) + 2);
      if (lw > 0 && lh > 0) {
        const bg = hex(modeColor(r, x0, y0, x0 + width, y0 + height));
        const patch = await sharp({ create: { width: lw, height: lh, channels: 3, background: bg } }).png().toBuffer();
        image = sharp(await image.png().toBuffer()).composite([{ input: patch, left: lx, top: ly }]);
      }
    }
    planPng = await image.png({ palette: true, colours: 256, compressionLevel: 9 }).toBuffer();
  }

  const design: FloorDesign = {
    v: 1,
    at: Date.now(),
    frame: { w: round((frame.x1 - frame.x0) / S), h: round((frame.y1 - frame.y0) / S), fill: hex(page) },
    plan: planBox ? shift(toBox(planBox, S)) : null,
    legend: legend ? { title: legend.title, box: shift(legend.box), text: legend.text, fill: legend.fill, border: legend.border, radius: legend.radius, items: legend.items } : null,
    areas: areas.map((a) => moveArea(a, -frame.x0 / S, -frame.y0 / S)),
    sections: sections.map((s) => ({ ...s, box: shift(s.box) })),
    notes,
  };
  if (!design.sections.length && !design.areas.length) design.notes.push("No card and no name could be read in the picture: it is shown as the floor plan.");
  return { design, plan: planPng, origin: { x: round(frame.x0 / S), y: round(frame.y0 / S) }, size: { w: round(r.dw), h: round(r.dh) } };
}

const round = (n: number) => Math.round(n * 10) / 10;
const toBox = (b: PxBox, S: number): DesignBox => ({ x: round(b.x0 / S), y: round(b.y0 / S), w: round((b.x1 - b.x0) / S), h: round((b.y1 - b.y0) / S) });
const fromBox = (b: DesignBox, S: number): PxBox => ({ x0: b.x * S, y0: b.y * S, x1: (b.x + b.w) * S, y1: (b.y + b.h) * S });
/** A box from its card's top left corner. */
const rel = (b: DesignBox, card: PxBox, S: number): DesignBox => ({ x: round(b.x - card.x0 / S), y: round(b.y - card.y0 / S), w: b.w, h: b.h });


/* ---------- the zones of the plan ---------- */

/** The hue of a colour in degrees; null for a grey. */
function hueOf(c: RGB): number | null {
  const [r, g, b] = c.map((v) => v / 255);
  const mx = Math.max(r, g, b);
  const d = mx - Math.min(r, g, b);
  if (d < 0.02) return null;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
const rgbOf = (hexColor: string): RGB => [1, 3, 5].map((i) => parseInt(hexColor.slice(i, i + 2), 16)) as RGB;
/** The letters a short label keeps of a name: "ZF" of "Zone F", "OO" of "Open Office". */
const initials = (name: string) => name.split(/[\s_-]+/).filter(Boolean).map((w) => w[0]).join("").toUpperCase();
const compact = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "").toUpperCase();

/** Words that name a kind of place: a name of one of them alone ("Zone") is missing its letter or number. */
const PLACE_WORD = /^(zone|area|room|block|wing|bay|hall|section|cabin|suite|pod|cluster|tower|unit|lab|office)$/i;

/**
 * The names on the plan, read strictly (a drawing has many marks that look like letters); a name on two lines is
 * one. A letter or number right after a word such as "Zone" is kept even when it was read with less confidence
 * ("Zone F"): OCR is often unsure of a lone letter.
 */
function planNames(allLines: Line[], plan: PxBox, legend: PxBox | null, raw: Word[]): Line[] {
  const named = lines(allLines.flatMap((l) => l.words).flatMap((w) => cleanWord(w, true) ?? []))
    .filter((l) => centreIn(l, plan) && !(legend && centreIn(l, legend)) && !COMPASS.test(l.text) && l.text.replace(/[^\p{L}\p{N}]/gu, "").length >= 2 && l.conf >= 85)
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const joined: Line[] = [];
  for (const l of named) {
    const h = l.y1 - l.y0;
    const above = joined.find((j) => l.y0 - j.y1 >= -h * 0.3 && l.y0 - j.y1 <= h * 0.9 && Math.min(j.x1, l.x1) - Math.max(j.x0, l.x0) > Math.min(j.x1 - j.x0, l.x1 - l.x0) * 0.4);
    if (above) Object.assign(above, { text: `${above.text} ${l.text}`, x0: Math.min(above.x0, l.x0), x1: Math.max(above.x1, l.x1), y1: l.y1, words: [...above.words, ...l.words] });
    else joined.push({ ...l });
  }
  for (const l of joined) {
    const last = l.words[l.words.length - 1];
    if (!PLACE_WORD.test(last.text)) continue;
    const h = last.y1 - last.y0;
    const next = raw
      .filter((w) => w.x0 >= last.x1 - h * 0.2 && w.x0 - last.x1 <= h * 1.5 && Math.min(w.y1, last.y1) - Math.max(w.y0, last.y0) >= h * 0.5 && w.conf >= 30)
      .sort((a, b) => a.x0 - b.x0)[0];
    const text = next?.text.replace(/[^\p{L}\p{N}]/gu, "") ?? "";
    if (!next || !/^[\p{L}\p{N}]{1,3}$/u.test(text)) continue;
    Object.assign(l, { text: `${l.text} ${text}`, x1: Math.max(l.x1, next.x1), y0: Math.min(l.y0, next.y0), y1: Math.max(l.y1, next.y1), words: [...l.words, { ...next, text }] });
  }
  return joined;
}

/**
 * The areas of the plan: each zone the plan draws in a colour (its boundary, its colour, the boxes drawn for its
 * temperature and humidity, and its name: the coloured name written next to it, else a name written in it), then
 * every other name on the plan. A short name in a zone that stands for the zone's name ("ZF" in Zone F) is not an
 * area of its own. `place` turns pixels of the raster into the design's units; `S` is pixels per unit.
 */
/** The words of a part of the picture, read on their own, in the picture's pixels. */
async function readPart(r: Raster, b: PxBox): Promise<Word[]> {
  const x0 = Math.max(0, Math.floor(b.x0));
  const y0 = Math.max(0, Math.floor(b.y0));
  const x1 = Math.min(r.W, Math.ceil(b.x1));
  const y1 = Math.min(r.H, Math.ceil(b.y1));
  const W = x1 - x0;
  const H = y1 - y0;
  if (W < 16 || H < 16) return [];
  const rgb = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) r.rgb.copy(rgb, y * W * 3, ((y0 + y) * r.W + x0) * 3, ((y0 + y) * r.W + x1) * 3);
  const words = await readWords({ ...r, rgb, W, H });
  return words.map((w) => ({ ...w, x0: w.x0 + x0, x1: w.x1 + x0, y0: w.y0 + y0, y1: w.y1 + y0 }));
}

/**
 * The names of a legend drawn on the plan: a row that starts with a word and a colon ("Zones: Zone A, Zone B…"), with
 * at least one zone's own name in it. They name zones that are drawn elsewhere, and are no places of their own.
 */
function legendRow(names: Line[], isZone: (l: Line) => boolean): Set<Line> {
  const out = new Set<Line>();
  for (const title of names.filter((l) => /^[\p{L} ]{3,20}:/u.test(l.text))) {
    const row = names.filter((l) => l.x0 >= title.x0 && Math.abs((l.y0 + l.y1 - title.y0 - title.y1) / 2) <= title.y1 - title.y0);
    if (row.length >= 2 && row.some(isZone)) for (const l of row) out.add(l);
  }
  return out;
}

/** The most zones whose part of the picture is read again for their name. */
const ZONE_REREAD_MAX = 12;

async function planAreas(r: Raster, plan: PxBox, allLines: Line[], raw: Word[], legend: PxBox | null, previous: DesignArea[], notes: string[], place: (x: number, y: number) => [number, number], S: number): Promise<DesignArea[]> {
  const names = planNames(allLines, plan, legend, raw);
  const words = raw.flatMap((w) => cleanWord(w, false) ?? []).filter((w) => centreIn(w, plan));
  const { zones, slots } = findPlanZones({ rgb: r.rgb, W: r.W, H: r.H, S }, plan, words);
  const inSlot = (l: PxBox) => slots.some((s) => centreIn(l, s.box));
  const candidates = names.filter((l) => !inSlot(l));
  const mid = (l: PxBox): [number, number] => [(l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2];
  const zoneOfLine = (l: PxBox) => zones.findIndex((z) => insideOutline(z.outline, ...mid(l)));
  const nameOf = new Map<number, Line>();
  const used = new Set<Line>();

  // A coloured name next to a zone (outside every zone) is that zone's: the nearest, in a colour like the zone's.
  const reach = 0.1 * Math.max(plan.x1 - plan.x0, plan.y1 - plan.y0);
  const pairs: { line: Line; zone: number; score: number }[] = [];
  for (const line of candidates.filter((l) => zoneOfLine(l) < 0)) {
    const ink = rgbOf(inkOf(r, { x0: Math.floor(line.x0), y0: Math.floor(line.y0), x1: Math.ceil(line.x1), y1: Math.ceil(line.y1) }, modeColor(r, line.x0, line.y0, line.x1, line.y1)));
    const inkHue = saturation(ink) >= 60 ? hueOf(ink) : null;
    zones.forEach((z, k) => {
      const d = distanceToOutline(z.outline, ...mid(line));
      if (d > reach) return;
      const zoneHue = hueOf(z.color);
      const gap = inkHue === null || zoneHue === null ? 0 : Math.min(Math.abs(inkHue - zoneHue), 360 - Math.abs(inkHue - zoneHue));
      pairs.push({ line, zone: k, score: d * (1 + gap / 60) });
    });
  }
  for (const p of pairs.sort((a, b) => a.score - b.score)) {
    if (nameOf.has(p.zone) || used.has(p.line)) continue;
    nameOf.set(p.zone, p.line);
    used.add(p.line);
  }
  // Else a name written in the zone: the longest.
  zones.forEach((_, k) => {
    if (nameOf.has(k)) return;
    const inner = candidates.filter((l) => !used.has(l) && zoneOfLine(l) === k).sort((a, b) => b.text.length - a.text.length)[0];
    if (inner) {
      nameOf.set(k, inner);
      used.add(inner);
    }
  });
  // Else the zone's own part of the picture is read on its own: the layout of a whole page can hide a name from OCR.
  let reread = 0;
  for (const [k, z] of zones.entries()) {
    if (nameOf.has(k) || reread >= ZONE_REREAD_MAX) continue;
    reread++;
    const xs = z.outline.map((p) => p[0]);
    const ys = z.outline.map((p) => p[1]);
    const part = await readPart(r, { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
    const found = planNames(lines(part.flatMap((w) => cleanWord(w, false) ?? [])), plan, legend, part)
      .filter((l) => zoneOfLine(l) === k && !inSlot(l))
      .sort((a, b) => b.text.length - a.text.length)[0];
    if (found) nameOf.set(k, found);
  }

  const oldAreas = [...previous];
  const idFor = (name: string) => {
    const again = oldAreas.findIndex((a) => a.name.toLowerCase() === name.toLowerCase());
    return again >= 0 ? oldAreas.splice(again, 1)[0].id : newId("da");
  };
  const unitBox = (b: PxBox): DesignBox => {
    const [x0, y0] = place(b.x0, b.y0);
    const [x1, y1] = place(b.x1, b.y1);
    return { x: round(x0), y: round(y0), w: round(x1 - x0), h: round(y1 - y0) };
  };
  const slotOf = (s: (typeof slots)[number]): DesignSlot => ({ box: unitBox(s.box), textX: round(s.textX / S) });

  const zoneAreas = zones.map((z, k) => {
    const line = nameOf.get(k);
    const name = line ? clip(line.text) : "";
    let box: DesignBox;
    if (line) box = unitBox(line);
    else {
      // No name could be read: the page writes one at the zone's first corner.
      const [x, y] = z.outline[0];
      box = unitBox({ x0: x + 8 * S, y0: y + 8 * S, x1: x + 70 * S, y1: y + 24 * S });
    }
    const own: Partial<Record<DesignReading, DesignSlot>> = {};
    for (const s of slots) if (s.zone === k && !own[s.kind]) own[s.kind] = slotOf(s);
    return { k, line, name, box, own, z };
  });
  // A name of a place word alone ("Zone") takes its letter from a short label written in the zone ("ZD": "Zone D").
  for (const a of zoneAreas) {
    if (!PLACE_WORD.test(a.name)) continue;
    const short = candidates.find((l) => !used.has(l) && zoneOfLine(l) === a.k && /^[\p{L}\p{N}]{2,3}$/u.test(compact(l.text)) && compact(l.text)[0] === a.name[0].toUpperCase());
    if (short) a.name = `${a.name} ${compact(short.text).slice(1)}`;
  }
  // Two zones of one name: the second is numbered.
  for (const a of zoneAreas) {
    const same = zoneAreas.filter((o) => o.name && o.name.toLowerCase() === a.name.toLowerCase());
    if (same.length > 1 && same[0] !== a) a.name = clip(`${a.name} ${same.indexOf(a) + 1}`);
  }
  // Zones with no name are numbered after the named ones.
  let n = 0;
  for (const a of zoneAreas) {
    if (a.name) continue;
    do n++;
    while (zoneAreas.some((o) => o.name.toLowerCase() === `zone ${n}`));
    a.name = `Zone ${n}`;
    notes.push(`A zone of the plan has no name that could be read; it is named “${a.name}”.`);
  }
  // A short name in a zone that stands for its name ("ZF" in Zone F) is not an area of its own.
  const shortFor = (l: Line) => {
    const k = zoneOfLine(l);
    const text = compact(l.text);
    return zoneAreas.some((a) => (a.k === k || k < 0) && text.length <= 4 && (text === initials(a.name) || text === compact(a.name)));
  };
  // Nor is a zone's name written a second time: on the card of its readings, beside the zone, or in the plan's own legend.
  const again = (l: Line) =>
    zoneAreas.some((a) => {
      if (compact(a.name) === compact(l.text)) return true;
      // A part of it ("ROOM" of "HUB ROOM"), read next to the zone.
      const words = a.name.toUpperCase().split(/\s+/);
      return words.length > 1 && l.text.toUpperCase().split(/\s+/).every((w) => words.includes(w)) && distanceToOutline(a.z.outline, ...mid(l)) <= reach;
    });
  const key = legendRow(candidates, again);
  const plain = candidates.filter((l) => !used.has(l) && !shortFor(l) && !again(l) && !key.has(l));

  const areas: DesignArea[] = [
    ...zoneAreas
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      .map(
        (a): DesignArea => ({
          id: idFor(a.name),
          name: a.name,
          box: a.box,
          zone: { color: zoneAccent(hex(a.z.color)), outline: simplified(a.z.outline.map(([x, y]) => place(x, y))) },
          ...(Object.keys(a.own).length ? { slots: a.own } : {}),
          ...(a.line ? {} : { showName: true }),
        }),
      ),
    ...plain.map((l): DesignArea => ({ id: idFor(clip(l.text)), name: clip(l.text), box: unitBox(l) })),
  ];
  // A reading box on no zone is the nearest name's, when that name has none of its kind.
  for (const s of slots.filter((x) => x.zone < 0)) {
    const [sx, sy] = mid(s.box);
    const near = areas
      .filter((a) => !a.zone && !a.slots?.[s.kind])
      .map((a) => ({ a, d: Math.hypot(sx - (a.box.x + a.box.w / 2) * S, sy - (a.box.y + a.box.h / 2) * S) }))
      .filter((x) => x.d <= reach)
      .sort((a, b) => a.d - b.d)[0];
    if (near) near.a.slots = { ...near.a.slots, [s.kind]: slotOf(s) };
  }
  if (areas.length > DESIGN_AREA_MAX) notes.push(`Only the first ${DESIGN_AREA_MAX} names on the plan are kept.`);
  return areas.slice(0, DESIGN_AREA_MAX);
}

/** A boundary in the design's units, rounded, with at most DESIGN_OUTLINE_MAX corners. */
function simplified(points: [number, number][]): [number, number][] {
  const out = points.map(([x, y]): [number, number] => [round(x), round(y)]);
  if (out.length <= DESIGN_OUTLINE_MAX) return out;
  const step = out.length / DESIGN_OUTLINE_MAX;
  return Array.from({ length: DESIGN_OUTLINE_MAX }, (_, i) => out[Math.floor(i * step)]);
}

/** An area moved by (dx, dy) design units: its name, boundary and reading boxes. */
function moveArea(a: DesignArea, dx: number, dy: number): DesignArea {
  const move = (b: DesignBox): DesignBox => ({ x: round(b.x + dx), y: round(b.y + dy), w: b.w, h: b.h });
  const slots = a.slots ? Object.fromEntries(Object.entries(a.slots).map(([k, s]) => [k, { box: move(s.box), textX: s.textX }])) : undefined;
  return {
    id: a.id,
    name: a.name,
    box: move(a.box),
    ...(a.zone ? { zone: { color: a.zone.color, outline: a.zone.outline.map(([x, y]): [number, number] => [round(x + dx), round(y + dy)]) } } : {}),
    ...(slots ? { slots } : {}),
    ...(a.showName ? { showName: true } : {}),
  };
}

/**
 * Reads the zones of a floor's plan picture again (EDIT FLOOR LAYOUT of a floor drawn from its design): the zones,
 * their reading boxes and the names on the plan, where the design draws the picture (`plan`, in the design's units).
 * A name that was there before keeps its id, and so its mapping. Nothing is saved here.
 */
export function readPlanZones(bytes: Buffer, svg: boolean, plan: DesignBox, previous: DesignArea[]): Promise<{ areas: DesignArea[]; notes: string[] }> {
  return oneAtATime(async () => {
    let r: Raster;
    try {
      r = await rasterize(bytes, svg);
    } catch (e) {
      if (e instanceof DesignReadError) throw e;
      throw new DesignReadError("The picture of the floor could not be read as an image.");
    }
    const raw = await readWords(r);
    const words = raw.flatMap((w) => cleanWord(w, false) ?? []);
    // From the raster to the design: the picture fills the plan's box.
    const kx = plan.w / r.W;
    const ky = plan.h / r.H;
    const notes: string[] = [];
    const areas = await planAreas(r, { x0: 0, y0: 0, x1: r.W, y1: r.H }, lines(words), raw, null, previous, notes, (x, y) => [plan.x + x * kx, plan.y + y * ky], 1 / kx);
    return { areas, notes };
  });
}

/**
 * The words written on a picture of a plan, each with its box as parts of the picture (0 to 1). Used by the 3D
 * model of the floor (planModel.ts) to name its rooms and to tell writing from walls.
 */
export function readPlanWords(bytes: Buffer, svg: boolean): Promise<{ text: string; x0: number; y0: number; x1: number; y1: number }[]> {
  return oneAtATime(async () => {
    const r = await rasterize(bytes, svg);
    return (await readWords(r)).flatMap((w) => cleanWord(w, false) ?? []).map((w) => ({ text: w.text, x0: w.x0 / r.W, y0: w.y0 / r.H, x1: w.x1 / r.W, y1: w.y1 / r.H }));
  });
}
