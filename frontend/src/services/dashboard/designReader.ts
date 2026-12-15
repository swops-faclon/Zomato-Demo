import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { DESIGN_AREA_MAX, DESIGN_ITEM_MAX, DESIGN_OUTLINE_MAX, DESIGN_SECTION_MAX, itemName, statusOfWord, type DesignArea, type DesignBox, type DesignIcon, type DesignItem, type DesignKind, type DesignLegend, type DesignLook, type DesignReading, type DesignSection, type DesignSlot, type FloorDesign } from "./design";
import { clip, drawIcon, iconsOf, inkOf, lookOf, newNoteId, place, sampleValue, styleOf, tileContent, valuePlace, washOf, type TileContent, type TileDraft } from "./designCards";
import { at, DesignReadError, distance, drawPart, findBoxes, hex, INK, modeColor, quickSvg, rasterize, saturation, scaleOf, type Found, type PxBox, type Raster, type RGB } from "./designPixels";
import { shapesOf, type Mark, type Rule, type ShapeZone } from "./designShapes";
import { cleanWord, lineMiddle, lines, oneAtATime, readWords, type Line, type Word } from "./designWords";
import { cardIcon, closedBy, dotsIn, lightBoxes, lineOf, linesIn, onceEach, paleBoxes, rulesIn, straight, strongBorder, uncovered } from "./designTiles";
import { areaOf } from "./designVector";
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

/* ---------- the design ---------- */

export { DesignReadError };

const inside = (a: PxBox, b: PxBox, slack = 0) => a.x0 >= b.x0 - slack && a.y0 >= b.y0 - slack && a.x1 <= b.x1 + slack && a.y1 <= b.y1 + slack;
const centreIn = (a: PxBox, b: PxBox) => (a.x0 + a.x1) / 2 >= b.x0 && (a.x0 + a.x1) / 2 <= b.x1 && (a.y0 + a.y1) / 2 >= b.y0 && (a.y0 + a.y1) / 2 <= b.y1;
const area = (b: PxBox) => (b.x1 - b.x0) * (b.y1 - b.y0);
const union = (list: PxBox[]): PxBox => ({ x0: Math.min(...list.map((b) => b.x0)), y0: Math.min(...list.map((b) => b.y0)), x1: Math.max(...list.map((b) => b.x1)), y1: Math.max(...list.map((b) => b.y1)) });
const overlaps = (a: PxBox, b: PxBox) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const newId = (prefix: string) => `${prefix}${randomBytes(5).toString("hex")}`;
/** Names of readings: a card whose tiles are these is one piece of equipment and its readings. */
const READING = /^(flow( rate)?|totali[sz]er|total|temperature|temp|humidity|rh|pressure|voltage|current|power|active power|energy|kwh|kw|kva|status|run status|state|set ?point|frequency|level|co2|co₂|pm ?2\.?5|pm ?10|tvoc|aqi|speed|load|power factor|pf|consumption|today|yesterday|runtime|run hours|battery|charge|input|output|supply|return|dew point|vibration|alarm)\b/i;
const COMPASS = /^(north|south|east|west)$/i;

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

/** What the reader works from: the design's boxes, dividing lines, texts and small drawings, whichever way they were found. */
interface Scene {
  boxes: Found[];
  rules: Rule[];
  lines: Line[];
  /** Every word, also those read with little confidence (a lone letter of a zone's name). */
  raw: Word[];
  marks: Mark[];
  /** The zones its plan paints, when the file says them; null: they are found in the pixels. */
  zones: ShapeZone[] | null;
}

async function read(bytes: Buffer, svg: boolean, previous: FloorDesign | null): Promise<DesignRead> {
  let r: Raster;
  let scene: Scene | null = null;
  const source = svg ? quickSvg(bytes.toString("utf8")) : null;
  try {
    r = await rasterize(source ? Buffer.from(source) : bytes, svg, svg);
  } catch (e) {
    if (e instanceof DesignReadError) throw e;
    throw new DesignReadError("The picture could not be read as an image.");
  }
  let page = modeColor(r, 0, 0, r.W, r.H);
  if (source) {
    const shapes = await shapesOf(source, r, page).catch(() => null);
    if (shapes) scene = { ...shapes, raw: shapes.lines.flatMap((l) => l.words) };
    // A picture saved in an SVG file: it is read from its pixels, drawn large.
    if (!scene || scene.lines.length < 2) {
      scene = null;
      r = await rasterize(Buffer.from(source), true);
      page = modeColor(r, 0, 0, r.W, r.H);
    }
  }
  const S = r.S;
  const drawn = findBoxes(r, page);
  if (!scene) {
    const raw = await readWords(r);
    const once = onceEach(drawn, S);
    const pale = paleBoxes(r, once);
    // What was taken for a drawing is the border of a tile.
    const seen = [...once.filter((b) => b.kind !== "graphic" || !pale.some((p) => inside(b, p, 4 * S) && area(b) >= 0.5 * area(p))), ...pale];
    const tiles = [...seen, ...lightBoxes(r, seen)];
    scene = { boxes: tiles, rules: rulesIn(r, tiles), lines: linesIn(raw.flatMap((w) => cleanWord(w, false) ?? []), tiles), raw, marks: [], zones: null };
  }
  if (!scene.zones) await readBlanks(r, scene);
  const { boxes, rules, marks } = scene;
  const allLines = scene.lines;
  const cleaned = allLines.flatMap((l) => l.words);
  const notes: string[] = [];

  /* The floor plan: the largest drawing, with what is close around it; in the card that holds it, when one does. */
  const drawings = drawn.filter((b) => b.kind === "graphic").sort((a, b) => area(b) - area(a));
  const seed = drawings[0] && area(drawings[0]) >= 0.06 * r.W * r.H ? drawings[0] : null;
  let planBox: PxBox | null = null;
  let planHolder: Found | null = null;
  if (seed) {
    const near = 0.03 * Math.max(r.W, r.H);
    const grown = { x0: seed.x0 - near, y0: seed.y0 - near, x1: seed.x1 + near, y1: seed.y1 + near };
    const drawing = union([seed, ...drawings.filter((d) => d !== seed && d.depth === seed.depth && inside(d, grown))]);
    planBox = drawing;
    // The card around it: the smallest box that holds it, unless that holds other cards too (a frame round the page).
    const around = boxes.filter((b) => b.kind !== "graphic" && inside(drawing, b, 2)).sort((a, b) => area(a) - area(b));
    const othersIn = (h: Found) => boxes.filter((b) => b.kind !== "graphic" && b !== h && inside(b, h, 1) && !overlaps(b, drawing) && area(b) >= 0.04 * area(h));
    // The outer walls can be a box too: then the card is the largest box around them that holds nothing else.
    const holder = around.filter((h) => area(h) <= area(drawing) * 4 && !othersIn(h).length).pop() ?? around[0];
    if (holder && (area(holder) <= area(drawing) * 2.2 || (area(holder) <= area(drawing) * 4 && !othersIn(holder).length))) {
      planBox = { x0: holder.x0, y0: holder.y0, x1: holder.x1, y1: holder.y1 };
      planHolder = holder;
    }
  }

  /* The legend: "<title>: <item> <item> …" on one row, with a coloured dot before each item. */
  let legend: (DesignLegend & { px: PxBox }) | null = null;
  for (const colon of cleaned.filter((w) => w.text.endsWith(":"))) {
    const h = colon.y1 - colon.y0;
    const mid = (colon.y0 + colon.y1) / 2;
    const row = cleaned.filter((w) => Math.abs((w.y0 + w.y1) / 2 - mid) < h * 0.5).sort((a, b) => a.x0 - b.x0);
    const dotOf = (w: Word) => {
      const wh = w.y1 - w.y0;
      return dotColor(r, { x0: Math.round(w.x0 - wh * 1.8), y0: Math.round(w.y0 - wh * 0.3), x1: Math.round(w.x0 - 1), y1: Math.round(w.y1 + wh * 0.3) });
    };
    const after: Word[] = [];
    for (const w of row.filter((w) => w.x0 > colon.x1)) {
      const last = after[after.length - 1] ?? colon;
      // Names written in even columns stand far apart after a short one; their dots show that they belong together.
      if (w.x0 - last.x1 > h * (dotOf(w) ? 14 : 6)) break;
      after.push(w);
    }
    const titleWords: Word[] = [colon];
    for (const w of row.filter((w) => w.x1 < colon.x0).reverse()) {
      if (titleWords[0].x0 - w.x1 > h * 1.6) break;
      titleWords.unshift(w);
    }
    const items: { words: Word[]; color: RGB }[] = [];
    for (const w of after) {
      const dot = dotOf(w);
      if (dot) items.push({ words: [w], color: dot });
      else if (items.length) items[items.length - 1].words.push(w);
    }
    if (items.length < 2) continue;
    const line: Line = { ...union([...titleWords, ...after]), text: [...titleWords, ...after].map((w) => w.text).join(" "), words: [...titleWords, ...after], conf: 100 };
    const holder = boxes.filter((b) => b.kind !== "graphic" && inside(line, b, 1) && area(b) < area(line) * 6).sort((a, b) => area(a) - area(b))[0];
    const px = holder ?? { x0: line.x0 - 10 * S, y0: line.y0 - 8 * S, x1: line.x1 + 10 * S, y1: line.y1 + 8 * S };
    const under = holder ? (holder.kind === "outlined" ? (holder.inner as RGB) : holder.color) : page;
    const known = allLines.find((l) => l.words.includes(colon));
    const titleLine: Line = { ...union(titleWords), text: titleWords.map((w) => w.text).join(" "), words: titleWords, conf: 100, ...(known?.color ? { color: known.color, weight: known.weight } : {}) };
    legend = {
      title: clip(titleLine.text.replace(/:$/, "")),
      box: toBox(px, S),
      text: styleOf(r, titleLine, under),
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
  const isBand = (b: Found) => b.kind === "filled" && distance(b.color, b.under) > 3 && (b.y1 - b.y0) / S <= bandMax && (b.x1 - b.x0) / S >= 100 && textIn(b).length > 0 && childrenOf(b).filter((c) => textIn(c).length).length === 0;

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
  const before = [...(previous?.sections ?? [])];
  const sections: DesignSection[] = [];
  const cardIcons = iconsOf(marks.filter((m) => !(planBox && centreIn(m, planBox)) && !(legend && centreIn(m, legend.px))), S);
  // In reading order: cards whose tops are on one row, left to right.
  for (const d of drafts.sort((a, b) => (Math.abs(a.px.y0 - b.px.y0) > 8 * S ? a.px.y0 - b.px.y0 : a.px.x0 - b.px.x0)).slice(0, DESIGN_SECTION_MAX)) {
    const cardFill: RGB = d.card ? (d.card.kind === "outlined" ? (d.card.inner as RGB) : d.card.color) : page;
    const title = d.title ? clip(d.title.text) : "";
    if (!title) notes.push(`A card at ${Math.round(d.px.x0 / S)}, ${Math.round(d.px.y0 / S)} has no title that could be read; it is named “Card”.`);
    const name = title || "Card";
    const headPx = d.band ?? { x0: d.px.x0, y0: d.px.y0, x1: d.px.x1, y1: d.tiles.length ? Math.min(...d.tiles.map((t) => t.y0)) - 4 * S : d.title ? d.title.y1 + 6 * S : d.px.y0 + 40 * S };
    const headFill: RGB = d.band ? d.band.color : cardFill;

    /* The tiles in reading order, by rows then left to right, and what is in each. */
    const tiles = [...d.tiles].sort((a, b) => (Math.abs(a.y0 - b.y0) > 6 * S ? a.y0 - b.y0 : a.x0 - b.x0));
    const places: TileDraft[] = [];
    const content: TileContent = { items: [], panels: [], rules: [], notes: [] };
    const inTile = (t: Found) => ({ kids: childrenOf(t), lines: textIn(t), rules: rules.filter((q) => centreIn(q, t)) });
    for (const t of tiles) {
      const inner = tileContent(t, inTile(t), S);
      if (inner) {
        places.push(...inner.items);
        content.panels.push(...inner.panels);
        content.rules.push(...inner.rules);
        content.notes.push(...inner.notes);
      } else places.push({ ...place(t, textIn(t), t.kind === "outlined" ? (t.inner as RGB) : t.color, S), look: lookOf(t) });
    }
    if (!tiles.length) {
      // A card with no tiles: a list of names under its title, or one figure (a headline card).
      const body: Found = { ...(d.px as Found), kind: "outlined", color: cardFill, inner: cardFill, radius: 0, y0: d.title ? d.title.y1 + 4 * S : d.px.y0 };
      const own = { kids: [], lines: textIn(d.px).filter((l) => l !== d.title && centreIn(l, body)), rules: rules.filter((q) => centreIn(q, body)) };
      const inner = own.lines.filter((l) => !sampleValue(l.text)).length >= 2 ? tileContent(body, own, S) : null;
      if (inner) {
        places.push(...inner.items);
        content.rules.push(...inner.rules);
        content.notes.push(...inner.notes);
      } else {
        const value = own.lines.find((l) => sampleValue(l.text) && /\d/.test(l.text));
        places.push({ label: name, box: d.px, line: d.title, under: cardFill, value: valuePlace(d.px, d.title, value, S, true) });
      }
    }

    const old = takeFrom(before, (s) => s.title.toLowerCase() === name.toLowerCase());
    const oldItems = [...(old?.items ?? [])];
    const tileStyle = tiles[0];
    const usual: DesignLook = tileStyle ? lookOf(tileStyle) : { fill: hex(cardFill), border: null, radius: 0 };
    const items: DesignItem[] = [];
    places.slice(0, DESIGN_ITEM_MAX).forEach((t, n) => {
      const label = t.label || `${name} ${n + 1}`;
      if (!t.label) notes.push(`${title || "A card"}: a tile has no name that could be read; it is named “${label}”.`);
      const full = itemName({ label, group: t.group }).toLowerCase();
      const look = t.look && (t.look.fill !== usual.fill || t.look.border !== usual.border || t.look.radius !== usual.radius) ? t.look : undefined;
      items.push({
        id: takeFrom(oldItems, (i) => itemName(i).toLowerCase() === full)?.id ?? newId("di"),
        label,
        box: rel(toBox(t.box, S), d.px, S),
        labelX: t.line ? round((t.line.x0 - t.box.x0) / S) : 12,
        labelY: t.line ? round((t.line.y0 - t.box.y0) / S) : 12,
        text: t.line ? styleOf(r, t.line, t.under) : { size: 14, color: "#646465" },
        ...(t.group ? { group: t.group } : {}),
        ...(t.bare ? { bare: true } : {}),
        ...(look ? { look } : {}),
        value: { x: round(t.value.x / S), y: round(t.value.y / S), size: round(t.value.size), align: t.value.align },
      });
    });
    if (places.length > DESIGN_ITEM_MAX) notes.push(`${name}: only the first ${DESIGN_ITEM_MAX} places are kept.`);

    /* Its icons: the one in its header, and the others where they are. */
    const mine = cardIcons.filter((i) => centreIn(i.box, d.px));
    const icons: DesignIcon[] = [];
    let icon: DesignIcon | null = null;
    for (const i of mine.slice(0, 24)) {
      const src = await drawIcon(i, S);
      if (!src) continue;
      const one = { box: rel(toBox(i.box, S), d.px, S), src };
      if (!icon && (i.box.y0 < headPx.y1 || !tiles.length)) icon = one;
      else icons.push(one);
    }
    if (!icon && !marks.length) {
      const found = (await headerIcon(r, headPx, d.title, headFill, words)) ?? (d.card && !tiles.length ? await cardIcon(r, d.px, textIn(d.px)) : null);
      if (found) icon = { box: rel(toBox(found.box, S), d.px, S), src: found.src };
    }
    const wash = d.card ? await washOf(r, d.px, [...textIn(d.px), ...mine.map((i) => i.box), ...tiles, ...(d.band ? [d.band] : []), ...(icon ? [fromBox({ ...icon.box, x: icon.box.x + d.px.x0 / S, y: icon.box.y + d.px.y0 / S }, S)] : [])]) : null;

    const kind = old?.kind ?? kindOf(title, items, tiles.length > 0);
    const totals = items.length === 1 || content.notes.length > 0 || items.some((i) => /\btotal\b/i.test(itemName(i)));
    sections.push({
      id: old?.id ?? newId("ds"),
      title: name,
      kind,
      box: toBox(d.px, S),
      fill: hex(cardFill),
      border: d.card?.kind === "outlined" ? hex(d.card.color) : null,
      radius: d.card?.radius ?? d.band?.radius ?? 4,
      head: {
        h: round((headPx.y1 - d.px.y0) / S),
        fill: d.band ? hex(d.band.color) : null,
        text: d.title ? styleOf(r, d.title, headFill) : { size: 16, color: "#2B2B2B" },
        titleX: d.title ? round((d.title.x0 - d.px.x0) / S) : 12,
        titleY: d.title ? round((d.title.y0 - d.px.y0) / S) : 12,
        icon,
      },
      tile: { fill: usual.fill ?? hex(cardFill), border: usual.border, radius: usual.radius },
      items,
      ...(wash ? { wash } : {}),
      ...(content.panels.length ? { panels: content.panels.map((p) => ({ box: rel(toBox(p.box, S), d.px, S), ...p.look })) } : {}),
      ...(content.rules.length ? { rules: content.rules.map((q) => ({ box: rel(toBox(q, S), d.px, S), color: hex(q.color) })) } : {}),
      ...(content.notes.length ? { notes: content.notes.map((n) => ({ id: newNoteId(), text: clip(n.line.text), x: round(((n.align === "right" ? n.line.x1 : n.line.x0) - d.px.x0) / S), y: round((lineMiddle(n.line) - d.px.y0) / S), align: n.align, style: styleOf(r, n.line, n.under) })) } : {}),
      ...(icons.length ? { icons } : {}),
      ...(kind === "energy" && totals ? { noTotal: true as const } : {}),
    });
  }
  if (drafts.length > DESIGN_SECTION_MAX) notes.push(`Only the first ${DESIGN_SECTION_MAX} cards are kept.`);
  evenTexts(sections);

  /* No card at all: the picture is a floor plan; all of it is the plan. */
  let planCard: FloorDesign["planCard"];
  if (!sections.length) planBox = { x0: 0, y0: 0, x1: r.W, y1: r.H };
  // The plan in a card of its own: the card is drawn by the page, and the picture is what is drawn in it.
  const content = sections.length && planHolder ? drawnIn(r, planHolder, legend?.px ?? null) : null;
  if (planHolder && content) {
    planCard = { box: toBox(planHolder, S), ...lookOf(planHolder) };
    planBox = content;
  } else if (planBox && sections.length) {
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
  const areas = planBox ? await planAreas(r, planBox, allLines, scene.raw, legend?.px ?? null, previous?.areas ?? [], notes, (x, y) => [x / S, y / S], S, scene.zones, boxes, legend) : [];
  if (legend) {
    linkLegend(legend, areas);
    // The zones in the legend's order.
    if (legend.zones) {
      const order = legend.items.map((i) => i.area);
      const place = (a: DesignArea) => (order.includes(a.id) ? order.indexOf(a.id) : order.length);
      areas.sort((a, b) => place(a) - place(b));
    }
  }

  /* The dashboard's own frame: everything that was found, from its top left corner (a page header above it, such as a logo, is left out). */
  const extents = [...sections.map((s) => fromBox(s.box, S)), ...(planBox ? [planBox] : []), ...(planCard ? [fromBox(planCard.box, S)] : []), ...(legend ? [legend.px] : [])];
  const frame = extents.length ? union(extents) : { x0: 0, y0: 0, x1: r.W, y1: r.H };
  const shift = (b: DesignBox): DesignBox => ({ x: round(b.x - frame.x0 / S), y: round(b.y - frame.y0 / S), w: b.w, h: b.h });

  // A picture with cards gives its plan as a picture of its own; a floor plan alone stays the picture that was uploaded.
  let planPng: Buffer | null = null;
  if (planBox && sections.length) {
    const x0 = Math.max(0, Math.floor(planBox.x0));
    const y0 = Math.max(0, Math.floor(planBox.y0));
    const width = Math.min(r.W, Math.ceil(planBox.x1)) - x0;
    const height = Math.min(r.H, Math.ceil(planBox.y1)) - y0;
    // An SVG is drawn again for it, larger: it stays sharp on a large screen. (A plan with no card of its own is as large as
    // a picture of the design is read: the 3D model is found in it, and furniture drawn larger can look like a room.)
    const k = scene.zones && source ? (planCard ? Math.min(2.5, Math.sqrt(6_000_000 / ((width * height) / (S * S)))) : scaleOf(r.dw, r.dh)) : 0;
    const sharper = k > S ? await drawPart(source as string, r.dw, r.dh, { x: x0 / S, y: y0 / S, w: width / S, h: height / S }, k).catch(() => null) : null;
    const scale = sharper ? k / S : 1;
    let image = sharper ? sharp(sharper) : sharp(r.rgb, { raw: { width: r.W, height: r.H, channels: 3 } }).extract({ left: x0, top: y0, width, height });
    // The legend is drawn by the page (it shows the live statuses): the design's own is taken out of the picture.
    if (legend && overlaps(legend.px, { x0, y0, x1: x0 + width, y1: y0 + height })) {
      const whole = await image.png().toBuffer({ resolveWithObject: true });
      const lx = Math.max(0, Math.floor((legend.px.x0 - x0) * scale));
      const ly = Math.max(0, Math.floor((legend.px.y0 - y0) * scale));
      const lw = Math.min(whole.info.width - lx, Math.ceil((legend.px.x1 - legend.px.x0 + 2) * scale));
      const lh = Math.min(whole.info.height - ly, Math.ceil((legend.px.y1 - legend.px.y0 + 2) * scale));
      image = sharp(whole.data);
      if (lw > 0 && lh > 0) {
        const bg = hex(modeColor(r, x0, y0, x0 + width, y0 + height));
        const patch = await sharp({ create: { width: lw, height: lh, channels: 3, background: bg } }).png().toBuffer();
        image = image.composite([{ input: patch, left: lx, top: ly }]);
      }
    }
    planPng = await image.png({ palette: true, colours: 256, compressionLevel: 9 }).toBuffer();
  }

  const design: FloorDesign = {
    v: 1,
    at: Date.now(),
    frame: { w: round((frame.x1 - frame.x0) / S), h: round((frame.y1 - frame.y0) / S), fill: hex(page) },
    plan: planBox ? shift(toBox(planBox, S)) : null,
    ...(planCard ? { planCard: { ...planCard, box: shift(planCard.box) } } : {}),
    legend: legend ? { title: legend.title, box: shift(legend.box), text: legend.text, fill: legend.fill, border: legend.border, radius: legend.radius, items: legend.items, ...(legend.zones ? { zones: true } : {}) } : null,
    areas: areas.map((a) => moveArea(a, -frame.x0 / S, -frame.y0 / S)),
    sections: sections.map((s) => ({ ...s, box: shift(s.box) })),
    notes,
  };
  if (!design.sections.length && !design.areas.length) design.notes.push("No card and no name could be read in the picture: it is shown as the floor plan.");
  return { design, plan: planPng, origin: { x: round(frame.x0 / S), y: round(frame.y0 / S) }, size: { w: round(r.dw), h: round(r.dh) } };
}

/** The most boxes whose words are looked for a second time. */
const BLANKS_MAX = 14;
/**
 * A tile or a band with no word found in it is read again on its own: on a whole page OCR can miss a short name
 * ("FM 1"). Only boxes of a card are read, never the plan's.
 */
async function readBlanks(r: Raster, scene: Scene) {
  const S = r.S;
  const solid = scene.boxes.filter((b) => b.kind !== "graphic");
  const words = scene.lines.flatMap((l) => l.words);
  const holds = (b: Found) => words.some((w) => centreIn(w, b));
  const plain = solid.filter((b) => !holds(b) && b.x1 - b.x0 >= 60 * S && b.x1 - b.x0 <= 0.5 * r.W && b.y1 - b.y0 >= 20 * S && b.y1 - b.y0 <= 160 * S && solid.some((o) => o !== b && inside(b, o, 2 * S) && holds(o)) && !scene.boxes.some((g) => g.kind === "graphic" && overlaps(g, b) && area(g) > area(b)));
  let found = false;
  // A legend: each of its names stands after a coloured dot, which OCR reads as a letter or which hides the name.
  for (const colon of words.filter((w) => w.text.endsWith(":"))) {
    const holder = solid.filter((b) => centreIn(colon, b) && b.y1 - b.y0 <= 70 * S).sort((a, b) => area(a) - area(b))[0];
    if (!holder) continue;
    const dots = dotsIn(r, holder).filter((d) => d.x0 > colon.x1);
    if (dots.length < 2) continue;
    for (const [n, d] of dots.entries()) {
      const part = { x0: d.x1 + S, y0: holder.y0 + 2 * S, x1: (dots[n + 1]?.x0 ?? holder.x1) - 3 * S, y1: holder.y1 - 2 * S };
      const here = words.filter((w) => centreIn(w, part));
      if (here.length && here.every((w) => w.conf >= 70) && here[0].x0 - d.x1 <= (colon.y1 - colon.y0) * 1.6) continue;
      const again = (await readPart(r, part, true)).flatMap((w) => cleanWord({ ...w, conf: Math.max(w.conf, w.conf >= 20 ? 90 : 0) }, false) ?? []);
      if (!again.length) continue;
      for (const w of here) words.splice(words.indexOf(w), 1);
      words.push(...again);
      scene.raw.push(...again);
      found = true;
    }
  }
  // The innermost box first: its words are then in the boxes around it too.
  for (const b of plain.sort((a, c) => area(a) - area(c)).slice(0, BLANKS_MAX)) {
    if (words.some((w) => centreIn(w, b))) continue;
    const again = (await readPart(r, b, true)).flatMap((w) => (w.conf >= 50 && /[\p{L}\p{N}]/u.test(w.text) ? [{ ...w, text: w.text.replace(/^[^\p{L}\p{N}(]+|[^\p{L}\p{N})%°.:]+$/gu, "") }] : []));
    if (!again.some((w) => w.text.replace(/[^\p{L}]/gu, "").length >= 2)) continue;
    words.push(...again);
    scene.raw.push(...again);
    found = true;
  }
  if (found) scene.lines = linesIn(words, scene.boxes);
}

/** Takes the first that matches out of a list: two tiles of one name each find their own. */
function takeFrom<T>(list: T[], match: (t: T) => boolean): T | undefined {
  const i = list.findIndex(match);
  return i < 0 ? undefined : list.splice(i, 1)[0];
}

/** What the tiles of a card are, by its title and their names. The person who checks the design can change it. */
function kindOf(title: string, items: DesignItem[], tiles: boolean): DesignKind {
  const readings = items.filter((i) => READING.test(i.label)).length;
  if (/consumption|energy|kwh/i.test(title) && !/\bwater\b|\bflow\b/i.test(title)) return "energy";
  if (tiles && readings >= Math.ceil(items.length / 2)) return "fields";
  return /\bmeters?\b/i.test(title) ? "energy" : "units";
}

/** The texts of the cards that are a hair's breadth larger or smaller than most are of one size: a design writes its labels alike. */
function evenTexts(sections: DesignSection[]) {
  const texts = sections.flatMap((s) => [s.head.text, ...s.items.map((i) => i.text), ...(s.notes ?? []).map((n) => n.style)]);
  const counts = new Map<number, number>();
  for (const t of texts) counts.set(t.size, (counts.get(t.size) ?? 0) + 1);
  for (const [size] of [...counts.entries()].sort((a, b) => b[1] - a[1])) for (const t of texts) if (Math.abs(t.size - size) <= 0.5 && (counts.get(t.size) ?? 0) < (counts.get(size) ?? 0)) t.size = size;
}

/** What is drawn in the plan's card, out of its border and its legend, with a little room around it. Null: it is no card. */
function drawnIn(r: Raster, card: Found, legend: PxBox | null): PxBox | null {
  const bg = card.kind === "outlined" ? (card.inner as RGB) : card.color;
  const edge = Math.ceil(3 * r.S);
  const [x0, y0, x1, y1] = [Math.round(card.x0) + edge, Math.round(card.y0) + edge, Math.round(card.x1) - edge, Math.round(card.y1) - edge];
  const pad = 2 * r.S;
  const out = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      if (legend && x >= legend.x0 - pad && x <= legend.x1 + pad && y >= legend.y0 - pad && y <= legend.y1 + pad) continue;
      if (distance(at(r, x, y), bg) <= INK) continue;
      if (x < out.x0) out.x0 = x;
      if (x > out.x1) out.x1 = x;
      if (y < out.y0) out.y0 = y;
      if (y > out.y1) out.y1 = y;
    }
  if (out.x1 - out.x0 < 40 * r.S || out.y1 - out.y0 < 40 * r.S) return null;
  // A drawing that reaches its box is not in a card: the box is the building's own outer wall.
  const gap = 2 * r.S;
  if (out.x0 - x0 < gap || out.y0 - y0 < gap || x1 - 1 - out.x1 < gap || y1 - 1 - out.y1 < gap) return null;
  // Room for the mark before a name at the side; never into the legend.
  const m = 8 * r.S;
  const grown = { x0: Math.max(x0, out.x0 - m), y0: Math.max(y0, out.y0 - m), x1: Math.min(x1, out.x1 + 1 + m), y1: Math.min(y1, out.y1 + 1 + m) };
  if (legend && legend.y1 <= out.y0) grown.y0 = Math.max(grown.y0, Math.min(out.y0, legend.y1 + pad));
  if (legend && legend.y0 >= out.y1) grown.y1 = Math.min(grown.y1, Math.max(out.y1, legend.y0 - pad));
  return grown;
}

/** A legend that names the zones of the plan: each of its names is linked to its zone, by its colour and its name. */
function linkLegend(legend: DesignLegend, areas: DesignArea[]) {
  if (legend.items.some((i) => i.status)) return;
  const free = areas.filter((a) => a.zone);
  const pairs = legend.items.flatMap((item) => free.map((a) => {
    const gap = distance(rgbOf(item.color), rgbOf(a.zone!.color));
    const said = compact(item.label) === compact(a.name) ? 0 : compact(item.label).startsWith(compact(a.name)) || compact(a.name).startsWith(compact(item.label)) ? 40 : 160;
    return { item, a, score: gap + said };
  }));
  const taken = new Set<string>();
  for (const p of pairs.sort((x, y) => x.score - y.score)) {
    if (p.score > 190 || p.item.area || taken.has(p.a.id)) continue;
    p.item.area = p.a.id;
    p.item.color = p.a.zone!.color;
    // Its letter was not read in the legend ("Zone" for "Zone A"): the name on the plan has it.
    if (PLACE_WORD.test(p.item.label)) p.item.label = p.a.name;
    taken.add(p.a.id);
  }
  if (taken.size >= Math.max(2, legend.items.length / 2)) legend.zones = true;
  else for (const i of legend.items) delete i.area;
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
async function readPart(r: Raster, b: PxBox, quick = false): Promise<Word[]> {
  const x0 = Math.max(0, Math.floor(b.x0));
  const y0 = Math.max(0, Math.floor(b.y0));
  const x1 = Math.min(r.W, Math.ceil(b.x1));
  const y1 = Math.min(r.H, Math.ceil(b.y1));
  const W = x1 - x0;
  const H = y1 - y0;
  if (W < 16 || H < 16) return [];
  const rgb = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) r.rgb.copy(rgb, y * W * 3, ((y0 + y) * r.W + x0) * 3, ((y0 + y) * r.W + x1) * 3);
  const words = await readWords({ ...r, rgb, W, H }, quick);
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

/** How far apart two colours are round the colour wheel, in degrees (a grey is far from every colour). */
function hueGap(a: RGB, b: RGB): number {
  const [x, y] = [hueOf(a), hueOf(b)];
  return x === null || y === null ? 360 : Math.min(Math.abs(x - y), 360 - Math.abs(x - y));
}

/** The name that a legend of zones gives a colour: the one item whose colour is like it, when no zone has that name. */
function legendName(legend: DesignLegend | null, color: RGB, taken: string[]): string | null {
  if (!legend || legend.items.some((i) => i.status)) return null;
  const hue = hueOf(rgbOf(zoneAccent(hex(color))));
  if (hue === null) return null;
  const near = legend.items
    .flatMap((i) => {
      const own = hueOf(rgbOf(i.color));
      return own === null ? [] : [{ label: i.label, gap: Math.min(Math.abs(own - hue), 360 - Math.abs(own - hue)) }];
    })
    .sort((a, b) => a.gap - b.gap);
  const [first, second] = near;
  if (!first || first.gap > 18 || (second && second.gap - first.gap < 6) || taken.some((t) => compact(t) === compact(first.label))) return null;
  return first.label;
}

/** The zones of a design's file that are on its plan: not a tint over most of it, and not one drawn twice. */
function ownZones(given: ShapeZone[], plan: PxBox): ShapeZone[] {
  const sizeOf = (z: ShapeZone) => areaOf(z.outline);
  const boxOf = (z: ShapeZone): PxBox => ({ x0: Math.min(...z.outline.map((p) => p[0])), y0: Math.min(...z.outline.map((p) => p[1])), x1: Math.max(...z.outline.map((p) => p[0])), y1: Math.max(...z.outline.map((p) => p[1])) });
  const on = given.filter((z) => centreIn(boxOf(z), plan) && sizeOf(z) >= 0.001 * area(plan) && sizeOf(z) <= 0.6 * area(plan));
  return on.filter((z, i) => !on.some((o, j) => j > i && Math.abs(sizeOf(o) - sizeOf(z)) < 0.02 * sizeOf(z) && insideOutline(o.outline, ...mid(boxOf(z))) && insideOutline(z.outline, ...mid(boxOf(o)))));
}
const middleOf = (outline: [number, number][]): [number, number] => mid({ x0: Math.min(...outline.map((p) => p[0])), y0: Math.min(...outline.map((p) => p[1])), x1: Math.max(...outline.map((p) => p[0])), y1: Math.max(...outline.map((p) => p[1])) });
const mid = (l: PxBox): [number, number] => [(l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2];

/**
 * The zone a reading box belongs to: the one whose colour the box around it is outlined in, else the one its name in
 * that box says, else the one it stands on. A box can lie next to its zone (a small room with its readings beside it).
 */
function ownSlots(slots: { box: PxBox; zone: number }[], zones: { color: RGB; outline: [number, number][] }[], boxes: Found[], names: Line[]) {
  for (const s of slots) {
    const card = boxes.filter((b) => b.kind === "outlined" && centreIn(s.box, b) && area(b) <= area(s.box) * 8).sort((a, b) => area(a) - area(b))[0];
    const line = card && saturation(card.color) >= 60 ? card.color : null;
    const like = line ? zones.map((z, k) => ({ k, gap: distance(rgbOf(zoneAccent(hex(z.color))), line) })).sort((a, b) => a.gap - b.gap) : [];
    if (like.length && like[0].gap <= 40 && (like.length < 2 || like[1].gap - like[0].gap >= 12)) {
      s.zone = like[0].k;
      continue;
    }
    const said = card ? names.find((l) => centreIn(l, card)) : undefined;
    const twin = said ? names.filter((l) => l !== said && compact(l.text) === compact(said.text)) : [];
    const beside = twin.length ? zones.findIndex((z) => twin.some((l) => distanceToOutline(z.outline, ...mid(l)) <= (l.y1 - l.y0) * 2.5)) : -1;
    const on = zones.findIndex((z) => insideOutline(z.outline, ...mid(s.box)));
    if (beside >= 0) s.zone = beside;
    else if (on >= 0) s.zone = on;
    else if (s.zone >= zones.length) s.zone = -1;
  }
}

/** The most zones whose part of the picture is read again for their name. */
const ZONE_REREAD_MAX = 12;

async function planAreas(r: Raster, plan: PxBox, allLines: Line[], raw: Word[], legend: PxBox | null, previous: DesignArea[], notes: string[], place: (x: number, y: number) => [number, number], S: number, given: ShapeZone[] | null = null, boxes: Found[] = [], key0: DesignLegend | null = null): Promise<DesignArea[]> {
  const names = planNames(allLines, plan, legend, raw);
  const words = raw.flatMap((w) => cleanWord(w, false) ?? []).filter((w) => centreIn(w, plan));
  const found = findPlanZones({ rgb: r.rgb, W: r.W, H: r.H, S }, plan, words);
  const { slots } = found;
  // The zones the file draws are exact; without them they are found in the pixels.
  const own = given ? ownZones(given, plan) : [];
  const window = (b: PxBox, m: number): PxBox => ({ x0: Math.max(plan.x0, b.x0 - m), y0: Math.max(plan.y0, b.y0 - m), x1: Math.min(plan.x1, b.x1 + m), y1: Math.min(plan.y1, b.y1 + m) });
  // The boxes with a zone's readings that are outlined in the zone's colour.
  const cards: Found[] = [];
  for (const { card } of slots) {
    if (!card || cards.some((c) => centreIn(card, c))) continue;
    const m = Math.ceil(2.5 * S);
    const b = { x0: Math.max(0, card.x0 - m), y0: Math.max(0, card.y0 - m), x1: Math.min(r.W, card.x1 + m), y1: Math.min(r.H, card.y1 + m) };
    const color = strongBorder(r, b, 2 * m);
    if (color) cards.push({ ...card, kind: "outlined", color, inner: [255, 255, 255], under: [255, 255, 255], radius: 4, density: 0, depth: 0 });
  }
  const zones: { color: RGB; outline: [number, number][] }[] = own.length
    ? own
    : found.zones.map((z, k) => {
        // In the pixels, the box with a zone's readings cuts its boundary, and the line round the zone has its true colour.
        const outline = straight(r, uncovered(z.outline, cards, S));
        // The line round a zone has the colour of the box with its readings.
        const card = cards.find((c) => saturation(c.color) >= 60 && hueGap(c.color, z.color) <= 25 && slots.some((s) => s.zone === k && centreIn(s.box, c)));
        const line = card?.color ?? lineOf(r, outline);
        if (!line) return { color: z.color, outline };
        const closed = closedBy(r, plan, line, cards, z.box);
        const exact = closed ? straight(r, uncovered(closed, cards, S)) : null;
        const part = exact ? areaOf(exact) / Math.max(1, area(z.box)) : 0;
        return { color: line, outline: exact && part > 0.4 && part < 4 ? exact : outline };
      });
  // A small room can be covered by the box with its readings: its zone is what the line of that box's colour closes.
  if (!own.length)
    for (const c of cards) {
      if (saturation(c.color) < 60) continue;
      if (zones.some((z) => hueGap(z.color, c.color) <= 8)) continue;
      const outline = closedBy(r, window(c, 120 * S), c.color, cards);
      if (outline) zones.push({ color: c.color, outline: straight(r, uncovered(outline, [c], S)) });
    }
  // Two parts of one zone, told apart in the pixels, have one line around them both: they are one.
  if (!own.length)
    for (let k = zones.length - 1; k >= 0; k--) {
      const twin = zones.findIndex((o, j) => j !== k && hueGap(o.color, zones[k].color) <= 8 && areaOf(o.outline) >= areaOf(zones[k].outline) && insideOutline(o.outline, ...middleOf(zones[k].outline)));
      if (twin < 0) continue;
      for (const s of slots) s.zone = s.zone === k ? (twin > k ? twin - 1 : twin) : s.zone > k ? s.zone - 1 : s.zone;
      zones.splice(k, 1);
    }
  ownSlots(slots, zones, [...boxes, ...cards], names);
  const inSlot = (l: PxBox) => slots.some((s) => centreIn(l, s.box));
  const candidates = names.filter((l) => !inSlot(l));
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
  // A zone with no name takes the one that the legend gives its colour; else they are numbered after the named ones.
  let n = 0;
  for (const a of zoneAreas) {
    if (a.name) continue;
    const said = legendName(key0, a.z.color, zoneAreas.map((o) => o.name));
    if (said) {
      a.name = said;
      continue;
    }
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
