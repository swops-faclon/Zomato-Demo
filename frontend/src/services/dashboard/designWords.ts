import path from "node:path";
import sharp from "sharp";
import { createWorker, OEM, PSM, type Worker } from "tesseract.js";
import type { PxBox, Raster } from "./designPixels";

/** The words written on an uploaded design, read with OCR (Tesseract, English) on this server: nothing is sent anywhere. */

/* ---------- words ---------- */

export interface Word {
  text: string;
  conf: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface Line extends PxBox {
  text: string;
  words: Word[];
  conf: number;
  /** Known for a design made as SVG: the colour it is written in, and how bold it is. */
  color?: [number, number, number];
  weight?: number;
}

/** The English words of Tesseract, installed with the app (@tesseract.js-data/eng): nothing is downloaded. */
export const LANG_PATH = path.join(/* turbopackIgnore: true */ process.cwd(), "node_modules", "@tesseract.js-data", "eng", "4.0.0_best_int");

/** One reading at a time on this server: OCR uses the processor fully. */
let queue: Promise<unknown> = Promise.resolve();
export function oneAtATime<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

/** The reader of words is kept for a little while: a design's parts are read one after the other (oneAtATime). */
let kept: Promise<Worker> | null = null;
let rest: ReturnType<typeof setTimeout> | null = null;
const KEEP_MS = 15_000;
async function worker(): Promise<Worker> {
  if (rest) clearTimeout(rest);
  rest = null;
  kept ??= createWorker("eng", OEM.LSTM_ONLY, { langPath: LANG_PATH, gzip: true, cacheMethod: "none", logger: () => undefined, errorHandler: () => undefined });
  try {
    return await kept;
  } catch (e) {
    kept = null;
    throw e;
  }
}
/** Lets the reader go, at once (it failed) or when it was not used for a while. */
function letGo(now: boolean) {
  const free = () => {
    const old = kept;
    kept = null;
    void old?.then((w) => w.terminate()).catch(() => undefined);
  };
  if (now) return free();
  if (rest) clearTimeout(rest);
  rest = setTimeout(free, KEEP_MS);
  rest.unref?.();
}

/** The words of a picture. `quick`: one reading, for a small part of a design (a tile, a name). */
export async function readWords(r: Raster, quick = false): Promise<Word[]> {
  const raw = sharp(r.rgb, { raw: { width: r.W, height: r.H, channels: 3 } });
  const png = await raw.clone().png({ compressionLevel: 1 }).toBuffer();
  // The same in grey, with light tints made white: OCR finds one threshold for the whole picture, and a plan painted
  // in large light tints (its zones) can hide the words written on them.
  const whitened = await raw.clone().greyscale().linear(255 / 230, 0).png({ compressionLevel: 1 }).toBuffer();
  const reader = await worker();
  let failed = true;
  try {
    await reader.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, preserve_interword_spaces: "1", user_defined_dpi: "150" });
    const recognize = async (image: Buffer) => {
      const { data } = await reader.recognize(image, {}, { blocks: true, text: false });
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
    for (const w of quick && words.length ? [] : await recognize(whitened)) {
      const under = words.filter((o) => meets(o, w));
      if (under.some((o) => o.conf >= 60) || w.conf < 60) {
        if (under.length) continue;
      }
      for (const o of under) words.splice(words.indexOf(o), 1);
      words.push(w);
    }
    failed = false;
    return words;
  } finally {
    letGo(failed);
  }
}

/** A word that is a word: letters or digits, read with confidence; the marks around it are left out. */
export function cleanWord(w: Word, strict: boolean): Word | null {
  const text = w.text.replace(/^[^\p{L}\p{N}(-]+/u, "").replace(/^-+(?![\p{L}\p{N}])/u, "").replace(/[^\p{L}\p{N})%°.:]+$/u, "");
  if (!text || !/[\p{L}\p{N}]/u.test(text)) return null;
  if (w.conf < (strict ? 80 : 60)) return null;
  // A lone letter or mark (an icon read as a letter) is not a word, except a number.
  if (text.length === 1 && !/\d/.test(text) && w.conf < 90) return null;
  // Two words written close together can be read as one ("ZoneB", "HubRoom").
  return { ...w, text: text.replace(/^(\p{Lu}\p{Ll}{2,})(\p{Lu}\p{Ll}{2,}|\p{Lu}|\d{1,2})$/u, "$1 $2") };
}

/** Words in lines: on one row and close together. A wide gap starts another line (two labels on one row). */
export function lines(words: Word[]): Line[] {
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

/** How high the letters of a text reach over the line, and how deep under it, as parts of its size. */
const rise = (t: string) => (/[bdfhkl|[\]{}/\\]/.test(t) ? 0.766 : /[A-Z0-9()%'"°]/.test(t) ? 0.72 : /[tij]/.test(t) ? 0.7 : 0.55);
const drop = (t: string) => (/[gjpqy]/.test(t) ? 0.24 : /[()[\]{}|]/.test(t) ? 0.16 : /[,;]/.test(t) ? 0.12 : 0.01);

/** The size of a written line's letters, in the design's units, from the height its letters take. */
export function fontSize(line: Line, S: number): number {
  // The words of two letters or more give the height (a lone character's box is often taller than its letter).
  const long = line.words.filter((w) => w.text.length >= 2);
  const used = long.length ? long : line.words;
  const own = line.color ? line : null; // a known shape: its box is the whole line's
  const sizes = own ? [(line.y1 - line.y0) / (rise(line.text) + drop(line.text))] : used.map((w) => (w.y1 - w.y0) / (rise(w.text) + drop(w.text))).sort((a, b) => a - b);
  return Math.round(Math.min(40, Math.max(9, sizes[Math.floor(sizes.length / 2)] / S)) * 2) / 2;
}

/** The middle of a line's letters: where a text written in its place has its middle. */
export function lineMiddle(line: Line): number {
  const [up, down] = [rise(line.text), drop(line.text)];
  // From the foot of the letters, half the height of a capital letter up.
  return line.y1 - ((line.y1 - line.y0) / (up + down)) * (down + 0.357);
}
