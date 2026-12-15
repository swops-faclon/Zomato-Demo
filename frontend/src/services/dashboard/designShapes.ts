import sharp from "sharp";
import { createWorker, OEM, PSM } from "tesseract.js";
import { at, distance, modeColor, saturation, type Found, type PxBox, type Raster, type RGB } from "./designPixels";
import { areaOf, readVector, type VShape } from "./designVector";
import { cleanWord, fontSize, LANG_PATH, type Line, type Word } from "./designWords";

/**
 * What an uploaded design made as SVG says of itself (designVector.ts), in the terms of the reader (designReader.ts):
 * its boxes, the lines that divide them, its texts, its small drawings (icons) and the zones painted on its plan. All in
 * the pixels of the drawn picture. A text drawn as shapes (as design tools export it) is read with OCR, each text on its
 * own, large and black on white, so it is read right.
 */

/** A thin line that divides a box (the rows of a table). */
export interface Rule extends PxBox {
  color: RGB;
}
/** A small drawing that is no text and no box: an icon, or a part of one. */
export interface Mark extends PxBox {
  /** SVG that draws it alone, in the design's units; null: only its pixels are known. */
  markup: string | null;
}
export interface ShapeZone {
  /** The strong colour of the zone: its boundary's, or its fill as it is painted. */
  color: RGB;
  outline: [number, number][];
}
export interface Shapes {
  boxes: Found[];
  rules: Rule[];
  lines: Line[];
  marks: Mark[];
  zones: ShapeZone[];
}

/** The sizes below are in the design's units. */
const BOX_MIN = { w: 36, h: 18 };
const TEXT_MAX = 90;
const RULE_MAX = 3;

const near = (a: PxBox, b: PxBox, slack: number) => Math.abs(a.x0 - b.x0) <= slack && Math.abs(a.y0 - b.y0) <= slack && Math.abs(a.x1 - b.x1) <= slack && Math.abs(a.y1 - b.y1) <= slack;
const holds = (a: PxBox, b: PxBox, slack = 1) => b.x0 >= a.x0 - slack && b.y0 >= a.y0 - slack && b.x1 <= a.x1 + slack && b.y1 <= a.y1 + slack;
const sizeOf = (b: PxBox) => (b.x1 - b.x0) * (b.y1 - b.y0);

/** The shapes of an SVG design; null when the file has none that can be used (a picture saved in an SVG file): its pixels are read instead. */
export async function shapesOf(svg: string, r: Raster, page: RGB): Promise<Shapes | null> {
  const picture = readVector(svg, r.dw, r.dh);
  if (!picture) return null;
  const S = r.S;
  const px = (b: PxBox): PxBox => ({ x0: b.x0 * S, y0: b.y0 * S, x1: b.x1 * S, y1: b.y1 * S });
  const w = (b: PxBox) => b.x1 - b.x0;
  const h = (b: PxBox) => b.y1 - b.y0;

  /* The boxes: a fill and a line around it are often two shapes of one place. */
  interface Draft {
    box: PxBox;
    fill: RGB | null;
    wash: boolean;
    line: RGB | null;
    radius: number;
  }
  const drafts: Draft[] = [];
  const rules: Rule[] = [];
  const rest: VShape[] = [];
  const zones: ShapeZone[] = [];
  for (const s of picture.shapes) {
    const { box } = s;
    if (s.tag === "image" || s.fill?.kind === "picture") continue;
    const solid = s.fill?.color ?? null;
    const line = s.stroke?.color ?? null;
    if ((h(box) <= RULE_MAX && w(box) >= BOX_MIN.w) || (w(box) <= RULE_MAX && h(box) >= BOX_MIN.w)) {
      const color = solid ?? line;
      if (color) rules.push({ ...px(box), color });
      continue;
    }
    // A light or see-through tint with straight sides, as large as a room, is a zone if it stands on a plan (the reader says).
    const tint = solid && s.outline && ((s.fill!.alpha < 0.6 && saturation(solid) >= 60) || (s.fill!.alpha >= 0.6 && Math.max(...solid) >= 200 && Math.min(...solid) >= 150 && saturation(solid) >= 8)) && w(box) >= 16 && h(box) >= 16;
    if (tint) zones.push({ color: line && saturation(line) >= 60 ? line : painted(r, s, S), outline: s.outline!.map(([x, y]) => [x * S, y * S]) });
    if (s.rectangle && w(box) >= BOX_MIN.w && h(box) >= BOX_MIN.h && (s.fill?.alpha ?? 1) >= 0.6) {
      const gradient = s.fill?.kind === "gradient";
      if (!solid && !gradient && !line) continue;
      const twin = drafts.find((d) => near(d.box, box, 1.5) && (d.line === null || line === null));
      if (twin) {
        if (solid) twin.fill = solid;
        if (gradient) twin.wash = true;
        if (line) twin.line = line;
        if (line) twin.box = box;
        twin.radius = Math.max(twin.radius, s.radius);
      } else drafts.push({ box, fill: solid, wash: gradient, line, radius: s.radius });
      continue;
    }
    if (!tint) rest.push(s);
  }
  // The page itself is no card.
  const cards = drafts.filter((d) => !(w(d.box) >= r.dw * 0.98 && h(d.box) >= r.dh * 0.98));
  const boxes: Found[] = [];
  // From the largest: what a box stands on is the box around it.
  for (const d of cards.sort((a, b) => sizeOf(b.box) - sizeOf(a.box))) {
    const b = px(d.box);
    const around = boxes.filter((o) => holds(o, b, S)).sort((a, c) => sizeOf(a) - sizeOf(c))[0];
    const under: RGB = around ? (around.kind === "outlined" ? (around.inner as RGB) : around.color) : page;
    const inner = d.wash ? modeColor(r, Math.round(b.x0 + 2 * S), Math.round(b.y0 + 2 * S), Math.round(b.x1 - 2 * S), Math.round(b.y1 - 2 * S)) : (d.fill ?? under);
    const depth = boxes.filter((o) => holds(o, b, S)).length;
    const at0 = { x0: Math.round(b.x0), y0: Math.round(b.y0), x1: Math.round(b.x1), y1: Math.round(b.y1) };
    if (d.line && distance(d.line, under) > 3) boxes.push({ ...at0, kind: "outlined", color: d.line, inner, under, radius: d.radius, density: 0, depth });
    else if (d.wash || distance(inner, under) > 3) boxes.push({ ...at0, kind: "filled", color: inner, under, radius: d.radius, density: 1, depth });
  }

  /* The texts: written as text, or drawn as shapes. */
  const lines: Line[] = [];
  for (const s of picture.shapes) if (s.tag === "text" && s.text) lines.push(written(r, s, S));
  const drawn = await drawnTexts(rest, S);
  lines.push(...drawn.lines);
  const marks = rest.flatMap((s): Mark[] => (s.tag === "text" || drawn.used.has(s) ? [] : [{ ...px(s.box), markup: s.markup }]));
  return boxes.length || lines.length ? { boxes, rules, lines, marks, zones: zones.filter((z) => areaOf(z.outline) > 0) } : null;
}

/** The colour a see-through shape has on the picture: the most common one in it. */
function painted(r: Raster, s: VShape, S: number): RGB {
  return modeColor(r, Math.round((s.box.x0 + 1) * S), Math.round((s.box.y0 + 1) * S), Math.round((s.box.x1 - 1) * S), Math.round((s.box.y1 - 1) * S), (c) => saturation(c) >= 8);
}

/** A text element as a line: its words are known; how far they reach is measured in the pixels. */
function written(r: Raster, s: VShape, S: number): Line {
  const ink = (s.fill?.color ?? [0, 0, 0]) as RGB;
  const size = s.size ?? 14;
  const box = { x0: s.box.x0 * S, y0: s.box.y0 * S, x1: s.box.x1 * S, y1: s.box.y1 * S };
  const y0 = Math.max(0, Math.floor(box.y0));
  const y1 = Math.min(r.H, Math.ceil(box.y1));
  const inked = (x: number) => {
    for (let y = y0; y < y1; y++) if (distance(at(r, x, y), ink) <= 60) return true;
    return false;
  };
  // From the middle of the line outwards, up to a gap wider than a space.
  const mid = Math.round((box.x0 + box.x1) / 2);
  const gap = Math.ceil(size * 0.75 * S);
  const reach = (step: 1 | -1) => {
    let end = mid;
    for (let x = mid; x >= 0 && x < r.W && Math.abs(x - end) <= gap; x += step) if (inked(x)) end = x;
    return end;
  };
  const [x0, x1] = [reach(-1), reach(1) + 1];
  if (x1 - x0 > 2 * S) Object.assign(box, { x0, x1 });
  return { ...lineOf(s.text as string, box, 100), color: ink, weight: Math.min(700, Math.max(500, s.weight ?? 500)) };
}

/** A line from its text and box: its words share its width by their letters. */
function lineOf(text: string, box: PxBox, conf: number): Line {
  const parts = text.split(/\s+/).filter(Boolean);
  const per = (box.x1 - box.x0) / Math.max(1, parts.join(" ").length);
  let x = box.x0;
  const words: Word[] = parts.map((p) => {
    const word = { text: p, conf, x0: x, y0: box.y0, x1: x + per * p.length, y1: box.y1 };
    x += per * (p.length + 1);
    return word;
  });
  return { ...box, text: parts.join(" "), words, conf };
}

/** Shapes that can be letters: filled, with no line around them, and of a text's height. */
const letters = (s: VShape) => s.tag === "path" && s.fill?.kind === "solid" && !!s.fill.color && s.fill.alpha >= 0.3 && !s.stroke && !!s.markup && s.box.y1 - s.box.y0 >= 4 && s.box.y1 - s.box.y0 <= TEXT_MAX && s.parts * 2 + s.curves >= 3;

/** The usual thickness of the upright strokes of a text drawn black on white, in its pixels. */
function stemOf(grey: Buffer, w: number, h: number, channels: number): number {
  const runs: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0, run = 0; x <= w; x++) {
      const ink = x < w ? 1 - grey[(y * w + x) * channels] / 255 : 0;
      if (ink > 0.05) run += ink;
      else if (run) {
        runs.push(run);
        run = 0;
      }
    }
  return runs.sort((a, b) => a - b)[Math.floor(runs.length / 2)] ?? 0;
}

/** The texts among drawn shapes. Letters in one shape, or in shapes side by side in one colour, are one text. */
async function drawnTexts(shapes: VShape[], S: number): Promise<{ lines: Line[]; used: Set<VShape> }> {
  const groups: { shapes: VShape[]; box: PxBox }[] = [];
  const can = shapes.filter((s) => letters(s) || (s.tag === "path" && s.fill?.kind === "solid" && !s.stroke && !!s.markup && s.box.y1 - s.box.y0 >= 4 && s.box.y1 - s.box.y0 <= 40 && s.box.x1 - s.box.x0 <= 40));
  for (const s of can.sort((a, b) => a.box.x0 - b.box.x0)) {
    const high = s.box.y1 - s.box.y0;
    const on = groups.find((g) => {
      const tall = g.box.y1 - g.box.y0;
      const shared = Math.min(g.box.y1, s.box.y1) - Math.max(g.box.y0, s.box.y0);
      const same = g.shapes[0].fill!.color!.every((v, i) => Math.abs(v - s.fill!.color![i]) <= 2);
      return same && shared >= 0.5 * Math.min(high, tall) && Math.max(high, tall) <= 2.2 * Math.min(high, tall) && s.box.x0 - g.box.x1 <= 0.5 * Math.max(high, tall) && s.box.x0 >= g.box.x0;
    });
    if (on) {
      on.shapes.push(s);
      on.box = { x0: Math.min(on.box.x0, s.box.x0), y0: Math.min(on.box.y0, s.box.y0), x1: Math.max(on.box.x1, s.box.x1), y1: Math.max(on.box.y1, s.box.y1) };
    } else groups.push({ shapes: [s], box: { ...s.box } });
  }
  // A text is wider than it is high (an icon is not), and drawn with many strokes.
  const texts = groups.filter((g) => g.box.x1 - g.box.x0 >= 1.25 * (g.box.y1 - g.box.y0) && g.shapes.reduce((n, s) => n + s.parts * 2 + s.curves, 0) >= 5).slice(0, 400);
  const used = new Set<VShape>();
  const out: Line[] = [];
  if (!texts.length) return { lines: out, used };
  const worker = await createWorker("eng", OEM.LSTM_ONLY, { langPath: LANG_PATH, gzip: true, cacheMethod: "none", logger: () => undefined, errorHandler: () => undefined });
  try {
    let mode: PSM | null = null;
    for (const g of texts) {
      const [bw, bh] = [g.box.x1 - g.box.x0, g.box.y1 - g.box.y0];
      const single = bh <= 30;
      let stem = 0;
      const read = async (psm: PSM, k: number) => {
        if (mode !== psm) await worker.setParameters({ tessedit_pageseg_mode: (mode = psm), preserve_interword_spaces: "1", user_defined_dpi: "150" });
        const pad = 14;
        const size = { w: Math.ceil(bw * k) + 2 * pad, h: Math.ceil(bh * k) + 2 * pad };
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size.w}" height="${size.h}"><rect width="100%" height="100%" fill="#fff"/><g transform="translate(${pad} ${pad}) scale(${k}) translate(${-g.box.x0} ${-g.box.y0})">${g.shapes.map((s) => s.markup!.replace(/ fill="[^"]*" fill-opacity="[^"]*"/, ' fill="#000"')).join("")}</g></svg>`;
        const { data: grey, info } = await sharp(Buffer.from(svg)).flatten({ background: "#ffffff" }).greyscale().raw().toBuffer({ resolveWithObject: true });
        stem = stemOf(grey, info.width, info.height, info.channels) / k;
        const { data } = await worker.recognize(await sharp(grey, { raw: { width: info.width, height: info.height, channels: info.channels } }).png({ compressionLevel: 1 }).toBuffer(), {}, { blocks: true, text: false });
        const back = (b: PxBox): PxBox => ({ x0: (g.box.x0 + (b.x0 - pad) / k) * S, y0: (g.box.y0 + (b.y0 - pad) / k) * S, x1: (g.box.x0 + (b.x1 - pad) / k) * S, y1: (g.box.y0 + (b.y1 - pad) / k) * S });
        return (data.blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).map((l) => l.words.flatMap((v): Word[] => {
          // Short words and lone letters are read with less confidence; here they are known to be parts of a text.
          const word = cleanWord({ text: v.text.trim().replace(/[\u2018\u2019]/g, "'"), conf: v.confidence >= 20 ? 100 : 0, ...back(v.bbox) }, false);
          return word ? [{ ...word, conf: v.confidence }] : [];
        })).filter((l) => l.length);
      };
      // Letters about 34 pixels high are read best.
      let rows = await read(single ? PSM.SINGLE_LINE : PSM.SINGLE_BLOCK, single ? Math.min(8, Math.max(2, 46 / bh)) : 4);
      const sure = (list: Word[][]) => (list.length ? Math.min(...list.flat().map((v) => v.conf)) : 0);
      const most = (list: Word[][]) => list.flat().reduce((n, v) => Math.max(n, v.conf), 0);
      if (single && sure(rows) < 80) {
        const again = await read(PSM.SINGLE_LINE, Math.min(10, Math.max(2, 70 / bh)));
        if (sure(again) > sure(rows)) rows = again;
      }
      // No word of it is read well: a drawing, not a text.
      if (most(rows) < 65 && rows.flat().reduce((n, v) => n + v.conf, 0) < 55 * rows.flat().length) continue;
      const said = rows.flat().map((v) => v.text).join("");
      if (said.replace(/[^\p{L}\p{N}]/gu, "").length < 2 && !/^\d$/.test(said)) continue;
      g.shapes.forEach((s) => used.add(s));
      for (const row of rows) {
        const box = { x0: Math.min(...row.map((v) => v.x0)), y0: Math.min(...row.map((v) => v.y0)), x1: Math.max(...row.map((v) => v.x1)), y1: Math.max(...row.map((v) => v.y1)) };
        // The shape says where a single line is, to a fraction of a pixel.
        if (rows.length === 1) Object.assign(box, { x0: g.box.x0 * S, y0: g.box.y0 * S, x1: g.box.x1 * S, y1: g.box.y1 * S });
        const line: Line = { ...box, text: row.map((v) => v.text).join(" "), words: row.map((v) => (rows.length === 1 ? { ...v, y0: box.y0, y1: box.y1, conf: 95 } : { ...v, conf: 95 })), conf: 95, color: g.shapes[0].fill!.color as RGB };
        // The thickness of its strokes against its size says how bold it is.
        const thick = stem / fontSize(line, S);
        line.weight = thick >= 0.142 ? 700 : thick >= 0.121 ? 600 : 500;
        out.push(line);
      }
    }
  } finally {
    await worker.terminate().catch(() => undefined);
  }
  return { lines: out, used };
}
