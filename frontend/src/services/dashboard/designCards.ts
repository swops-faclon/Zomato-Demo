import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { DESIGN_LABEL_MAX, type DesignLook, type DesignText, type DesignValue } from "./design";
import { at, distance, hex, modeColor, type Found, type PxBox, type Raster, type RGB } from "./designPixels";
import type { Mark, Rule } from "./designShapes";
import { fontSize, lineMiddle, type Line } from "./designWords";

/**
 * What is inside a card of an uploaded design (designReader.ts): its tiles, and for a tile that is a table or a list its
 * rows, its columns and what each place in it is called. Sizes are in the pixels of the drawn picture (`S` of them to a
 * unit of the design); the reader turns them into the design's units.
 */

const centreIn = (a: PxBox, b: PxBox) => (a.x0 + a.x1) / 2 >= b.x0 && (a.x0 + a.x1) / 2 <= b.x1 && (a.y0 + a.y1) / 2 >= b.y0 && (a.y0 + a.y1) / 2 <= b.y1;
export const clip = (text: string) => text.replace(/[\u0000-\u001F\u007F<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, DESIGN_LABEL_MAX);
/** A value written in the design as a sample ("0 kWh", "23.5 °C", "--"): not a name. */
export const sampleValue = (text: string) => /^[-–—\s]*$|^[\d.,:\s%°±+-]+\s*[\p{L}°%/³²]{0,5}$/u.test(text);

/** The colour a line is written in: its darkest pixels against what it stands on. */
export function inkOf(r: Raster, b: PxBox, under: RGB): string {
  const [x0, y0, x1, y1] = [Math.max(0, Math.floor(b.x0)), Math.max(0, Math.floor(b.y0)), Math.min(r.W, Math.ceil(b.x1)), Math.min(r.H, Math.ceil(b.y1))];
  let best = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) best = Math.max(best, distance(at(r, x, y), under));
  const sum = [0, 0, 0];
  let n = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const c = at(r, x, y);
      if (distance(c, under) < best * 0.8) continue;
      sum[0] += c[0];
      sum[1] += c[1];
      sum[2] += c[2];
      n++;
    }
  return n ? hex([sum[0] / n, sum[1] / n, sum[2] / n]) : "#2B2B2B";
}

/** How a line is written: its size, its colour and how bold it is. */
export const styleOf = (r: Raster, l: Line, under: RGB): DesignText => ({ size: fontSize(l, r.S), color: l.color ? hex(l.color) : inkOf(r, l, under), ...(l.weight ? { weight: l.weight } : {}) });

/** One place of a card for a value, before it has an id. */
export interface TileDraft {
  label: string;
  group?: string;
  bare?: true;
  box: PxBox;
  /** Where its label is written; none: it has none of its own. */
  line?: Line;
  under: RGB;
  look?: DesignLook;
  /** Where its value is written, from the box's top left, in pixels (size: in units). */
  value: DesignValue;
}
export interface NoteDraft {
  line: Line;
  under: RGB;
  align: "left" | "right";
}
export interface TileContent {
  items: TileDraft[];
  panels: { box: PxBox; look: DesignLook }[];
  rules: Rule[];
  notes: NoteDraft[];
}

const fillOf = (b: Found): RGB => (b.kind === "outlined" ? (b.inner as RGB) : b.color);
export const lookOf = (b: Found): DesignLook => ({ fill: hex(fillOf(b)), border: b.kind === "outlined" ? hex(b.color) : null, radius: b.radius });

/**
 * Where the value of a tile is written. A sample value drawn in it says it; else a name at the top has its value under
 * it, and a name in the middle has it at the other side of the tile.
 */
export function valuePlace(box: PxBox, line: Line | undefined, sample: Line | undefined, S: number, headline = false): DesignValue {
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const size = line ? fontSize(line, S) : 14;
  if (sample) {
    const right = box.x1 - sample.x1 < sample.x0 - box.x0 && sample.x0 - box.x0 > w * 0.35;
    return { x: right ? sample.x1 - box.x0 : sample.x0 - box.x0, y: lineMiddle(sample) - box.y0, size: fontSize(sample, S), align: right ? "right" : "left" };
  }
  if (!line) return { x: w - 10 * S, y: h / 2, size: 14, align: "right" };
  const middle = lineMiddle(line) - box.y0;
  const under = h - (line.y1 - box.y0);
  if (middle < h * 0.42 && under >= size * 1.7 * S) return { x: line.x0 - box.x0, y: h - under / 2, size: headline ? Math.min(30, Math.max(18, (under / S) * 0.32)) : Math.min(22, Math.max(size + 2, Math.min(size * 1.3, (under / S) * 0.5))), align: "left" };
  // At the right, as far from the side as a name at the left is; on the name's line.
  return { x: w - Math.min(16 * S, Math.max(8 * S, line.x0 - box.x0)), y: middle, size, align: "right" };
}

interface Inside {
  /** The boxes drawn in the tile. */
  kids: Found[];
  lines: Line[];
  rules: Rule[];
}

/**
 * The content of a tile that holds more than one name: rows divided by lines (or by their names), each row a place for
 * its value. A filled band over the rows with several names is the head of a table: each row then has a place in every
 * column. A band with one name is what the rows under it belong to; it has a value of its own when it leaves room for one.
 * Null: the tile holds one name, and is one place.
 */
export function tileContent(tile: Found, { kids, lines, rules }: Inside, S: number): TileContent | null {
  const w = tile.x1 - tile.x0;
  const names = lines.filter((l) => !sampleValue(l.text));
  const bands = kids.filter((k) => k.kind === "filled" && k.x1 - k.x0 >= w * 0.85 && lines.some((l) => centreIn(l, k)));
  const level = rules.filter((q) => q.x1 - q.x0 >= w * 0.8 && q.y1 - q.y0 <= 4 * S);
  const upright = rules.filter((q) => q.y1 - q.y0 >= (tile.y1 - tile.y0) * 0.7 && q.x1 - q.x0 <= 4 * S && q.x0 > tile.x0 + 8 * S && q.x1 < tile.x1 - 8 * S);
  const out: TileContent = { items: [], panels: [{ box: tile, look: lookOf(tile) }], rules: [...level, ...upright], notes: [] };

  // Lines from top to bottom: every part between them is a tile of its own.
  if (upright.length && !bands.length) {
    const edges = [tile.x0, ...upright.map((q) => (q.x0 + q.x1) / 2).sort((a, b) => a - b), tile.x1];
    edges.slice(1).forEach((x1, i) => {
      const part: Found = { ...tile, x0: edges[i], x1 };
      const here = { kids: kids.filter((k) => centreIn(k, part)), lines: lines.filter((l) => centreIn(l, part)), rules: rules.filter((q) => centreIn(q, part) && !upright.includes(q)) };
      const inner = tileContent(part, here, S);
      if (inner) {
        out.items.push(...inner.items);
        out.notes.push(...inner.notes);
        out.rules.push(...inner.rules);
        out.panels.push(...inner.panels.slice(1));
      } else if (here.lines.length) out.items.push(place(part, here.lines, fillOf(tile), S));
    });
    return out.items.length > 1 ? out : null;
  }
  const rowsOf = new Set(names.map((l) => Math.round(lineMiddle(l) / (10 * S)))).size;
  if (!bands.length && !level.length && rowsOf < 3) return null;

  // The edges of the rows: the lines, the bands, and with no line between two names the middle between them.
  const edges = [tile.y0, tile.y1, ...level.map((q) => (q.y0 + q.y1) / 2), ...bands.flatMap((b) => [b.y0, b.y1])].sort((a, b) => a - b);
  const rows: { y0: number; y1: number }[] = [];
  for (let i = 1; i < edges.length; i++) {
    if (edges[i] - edges[i - 1] < 9 * S) continue;
    const part = { x0: tile.x0, x1: tile.x1, y0: edges[i - 1], y1: edges[i] };
    const here = bands.some((b) => centreIn(part, b)) ? [] : names.filter((l) => centreIn(l, part)).sort((a, b) => lineMiddle(a) - lineMiddle(b));
    const cuts: number[] = [];
    for (let k = 1; k < here.length; k++) if (here[k].y0 - here[k - 1].y1 > 0 && lineMiddle(here[k]) - lineMiddle(here[k - 1]) >= (here[k].y1 - here[k].y0) * 1.7) cuts.push((here[k].y0 + here[k - 1].y1) / 2);
    // Only a list of names, not a name with a remark under it.
    const at0 = here.length - 1 === cuts.length && cuts.length >= (level.length || bands.length ? 1 : 2) ? cuts : [];
    [part.y0, ...at0].forEach((y0, k) => rows.push({ y0, y1: at0[k] ?? part.y1 }));
  }
  let columns: Line[] = [];
  let group = "";
  for (const row of rows) {
    const box: PxBox = { x0: tile.x0, x1: tile.x1, y0: row.y0, y1: row.y1 };
    const band = bands.find((b) => centreIn(box, b));
    const all = lines.filter((l) => centreIn(l, box)).sort((a, b) => a.x0 - b.x0);
    const said = all.filter((l) => !sampleValue(l.text));
    const under = band ? fillOf(band) : fillOf(tile);
    if (band) {
      out.panels.push({ box: band, look: lookOf(band) });
      columns = [];
      group = "";
      if (said.length >= 2) {
        columns = said;
        said.forEach((l, i) => out.notes.push({ line: l, under, align: i > 0 && rightColumns(said, tile, S) ? "right" : "left" }));
      } else if (said.length === 1) {
        const value = valuePlace(band, said[0], all.find((l) => l !== said[0]), S);
        group = clip(said[0].text);
        // Room left under the name, or a value drawn: the band shows a value of its own.
        if (value.align === "left" || all.length > 1) out.items.push({ label: group, box: band, line: said[0], under, value, look: { fill: null, border: null, radius: 0 } });
        else out.notes.push({ line: said[0], under, align: "left" });
      }
      continue;
    }
    if (!said.length) continue;
    const plain: DesignLook = { fill: null, border: null, radius: 0 };
    if (columns.length >= 2) {
      const [first] = said;
      out.notes.push({ line: first, under, align: "left" });
      const right = rightColumns(columns, tile, S);
      columns.slice(1).forEach((head, i) => {
        const x0 = (columns[i].x1 + head.x0) / 2;
        const x1 = columns[i + 2] ? (head.x1 + columns[i + 2].x0) / 2 : tile.x1;
        const cell: PxBox = { x0, x1, y0: box.y0, y1: box.y1 };
        out.items.push({ label: clip(head.text), group: clip(first.text), bare: true, box: cell, under, look: plain, value: { x: (right ? head.x1 : head.x0) - x0, y: lineMiddle(first) - box.y0, size: fontSize(first, S), align: right ? "right" : "left" } });
      });
      continue;
    }
    const [first] = said;
    const sample = all.find((l) => l !== first && l.x0 > first.x1 && sampleValue(l.text)) ?? all.find((l) => l !== first && sampleValue(l.text));
    out.items.push({ ...place(box, [first, ...(sample ? [sample] : [])], under, S), look: plain, ...(group && group !== clip(first.text) ? { group } : {}) });
  }
  // One name in all of it: one place, with its box as it is.
  return out.items.length + out.notes.length > 1 && out.items.length ? out : null;
}

/** Whether the columns of a table are written from the right: its last name ends close to the table's side. */
const rightColumns = (heads: Line[], tile: PxBox, S: number) => tile.x1 - heads[heads.length - 1].x1 <= Math.max(26 * S, (heads[0].x0 - tile.x0) * 2.2);

/** A tile with one name as one place. */
export function place(box: PxBox, lines: Line[], under: RGB, S: number): TileDraft {
  const sorted = [...lines].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const line = sorted.find((l) => !sampleValue(l.text));
  return { label: line ? clip(line.text) : "", box, line, under, value: valuePlace(box, line, sorted.find((l) => l !== line && sampleValue(l.text) && /\d/.test(l.text)), S) };
}

/* ---------- colours that run into each other ---------- */

const WASH = { w: 48, h: 24 };
/**
 * The colours of a card when they run into each other (a gradient), as a small picture that is drawn over the whole card.
 * What is written or drawn on the card is left out. Null: one colour.
 */
export async function washOf(r: Raster, box: PxBox, skip: PxBox[]): Promise<string | null> {
  const inset = 2 * r.S;
  const [x0, y0, x1, y1] = [box.x0 + inset, box.y0 + inset, box.x1 - inset, box.y1 - inset];
  const { w, h } = WASH;
  const cells: (RGB | null)[] = [];
  const pad = 2 * r.S;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const c = { x0: Math.round(x0 + ((x1 - x0) * i) / w), x1: Math.round(x0 + ((x1 - x0) * (i + 1)) / w), y0: Math.round(y0 + ((y1 - y0) * j) / h), y1: Math.round(y0 + ((y1 - y0) * (j + 1)) / h) };
      if (skip.some((s) => c.x0 < s.x1 + pad && s.x0 - pad < c.x1 && c.y0 < s.y1 + pad && s.y0 - pad < c.y1)) {
        cells.push(null);
        continue;
      }
      cells.push(modeColor(r, c.x0, c.y0, Math.max(c.x0 + 1, c.x1), Math.max(c.y0 + 1, c.y1)));
    }
  const known = cells.filter((c): c is RGB => !!c);
  if (known.length < (w * h) / 3) return null;
  const span = [0, 1, 2].map((k) => Math.max(...known.map((c) => c[k])) - Math.min(...known.map((c) => c[k])));
  if (Math.max(...span) < 10) return null;
  // Not a wash: what changes from cell to cell by leaps is a drawing.
  let leaps = 0;
  for (let i = 0; i < cells.length; i++) if (i % w && cells[i] && cells[i - 1] && distance(cells[i] as RGB, cells[i - 1] as RGB) > 40) leaps++;
  if (leaps > cells.length * 0.02) return null;
  // The places left out take the colours around them.
  for (let round = 0; cells.some((c) => !c) && round < w; round++) {
    const next = [...cells];
    cells.forEach((c, i) => {
      if (c) return;
      const around = [i % w ? cells[i - 1] : null, i % w < w - 1 ? cells[i + 1] : null, cells[i - w], cells[i + w]].filter((v): v is RGB => !!v);
      if (around.length) next[i] = [0, 1, 2].map((k) => around.reduce((n, v) => n + v[k], 0) / around.length) as RGB;
    });
    next.forEach((c, i) => (cells[i] = c));
  }
  const png = await sharp(Buffer.from(cells.flatMap((c) => (c ?? [255, 255, 255]).map(Math.round))), { raw: { width: w, height: h, channels: 3 } }).png({ compressionLevel: 9 }).toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

/* ---------- icons ---------- */

/** Small drawings that touch or overlap are one icon, when together they have an icon's size. */
export function iconsOf(marks: Mark[], S: number): { box: PxBox; marks: Mark[] }[] {
  const groups: { box: PxBox; marks: Mark[] }[] = [];
  for (const m of marks) {
    const touching = groups.filter((g) => m.x0 <= g.box.x1 + 2 * S && g.box.x0 <= m.x1 + 2 * S && m.y0 <= g.box.y1 + 2 * S && g.box.y0 <= m.y1 + 2 * S);
    const all = { box: { x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1 }, marks: [m] as Mark[] };
    for (const g of touching) {
      all.box = { x0: Math.min(all.box.x0, g.box.x0), y0: Math.min(all.box.y0, g.box.y0), x1: Math.max(all.box.x1, g.box.x1), y1: Math.max(all.box.y1, g.box.y1) };
      all.marks = [...g.marks, ...all.marks];
      groups.splice(groups.indexOf(g), 1);
    }
    groups.push(all);
  }
  return groups.filter(({ box }) => {
    const [w, h] = [(box.x1 - box.x0) / S, (box.y1 - box.y0) / S];
    return w >= 6 && h >= 6 && w <= 96 && h <= 96;
  });
}

/** An icon drawn alone on nothing, as a small picture (data: address); null when its shapes are not known. */
export async function drawIcon(icon: { box: PxBox; marks: Mark[] }, S: number): Promise<string | null> {
  if (icon.marks.some((m) => !m.markup)) return null;
  const [x, y, w, h] = [icon.box.x0 / S, icon.box.y0 / S, (icon.box.x1 - icon.box.x0) / S, (icon.box.y1 - icon.box.y0) / S];
  const k = Math.min(4, 160 / Math.max(w, h));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(w * k)}" height="${Math.ceil(h * k)}" viewBox="${x} ${y} ${w} ${h}">${icon.marks.map((m) => m.markup).join("")}</svg>`;
  try {
    const png = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
    return png.length <= 60_000 ? `data:image/png;base64,${png.toString("base64")}` : null;
  } catch {
    return null;
  }
}

export const newNoteId = () => `dn${randomBytes(5).toString("hex")}`;
