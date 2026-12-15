/**
 * Reads the architecture of a floor from the pixels of its plan picture (no outside service): the floor's
 * boundary, its walls, columns, doors, stairs and lifts, its rooms, and its tables and chairs.
 *
 * A plan is drawn in lines. The lines are told from what they are drawn on (paper, or the colour a zone is painted
 * in), and what a line closes off is a shape of its own: a chair, a table top, the quarter circle of a door's
 * swing, a step of a staircase, a room. Each shape is known by its size, its form and what stands next to it, so
 * any plan drawn this way can be read; no floor is known here by its name. What the picture does not show is not
 * made up: it is left out, and the report asks the administrator.
 *
 * Pure: pixels in, a model (floorModel.ts) out.
 */
import { areaOf, boundsOf, insidePoints, MODEL_W, type FloorModel, type ModelBox, type ModelDoor, type ModelRoom, type ModelSeat, type ModelStairs, type ModelTable, type ModelWall, type Pt, type RoomKind } from "./floorModel";
import { fillHoles, largestPart, morph, trace, type PxBox } from "./planZones";

/** The width a picture is read at, in pixels. */
export const READ_W = 2400;
export interface PlanPicture {
  /** RGB bytes, row by row, READ_W wide (or close to it). */
  rgb: Uint8Array;
  W: number;
  H: number;
}
export interface PlanWord extends PxBox {
  text: string;
}
export interface PlanHints {
  /** What is written or painted over the plan (reading boxes, names of zones): not a part of the architecture. */
  covers: PxBox[];
  /** The words on the plan. */
  words: PlanWord[];
}
export interface PlanRead {
  model: FloorModel;
  /** The plan's lines alone, one byte of opacity for each pixel. */
  lines: Uint8Array;
  /** True when the floor's boundary was found on the picture. */
  bounded: boolean;
  /** How many chairs the size of the furniture was taken from. */
  chairs: number;
  /** The share of the plan that is covered by reading boxes and names. */
  covered: number;
}

type Pause = () => Promise<void>;

interface Shape extends PxBox {
  n: number;
  w: number;
  h: number;
  fill: number;
}

/** The largest (or smallest) value within r pixels along the rows or the columns. */
function reach(src: Uint8Array, W: number, H: number, r: number, largest: boolean, down: boolean): Uint8Array {
  const out = new Uint8Array(src.length);
  const n = down ? H : W;
  const m = down ? W : H;
  const step = down ? W : 1;
  const next = down ? 1 : W;
  const queue = new Int32Array(n);
  for (let l = 0; l < m; l++) {
    const b = l * next;
    let head = 0;
    let tail = 0;
    let j = 0;
    for (let i = 0; i < n; i++) {
      for (; j < n && j <= i + r; j++) {
        const v = src[b + j * step];
        while (tail > head && (largest ? src[b + queue[tail - 1] * step] <= v : src[b + queue[tail - 1] * step] >= v)) tail--;
        queue[tail++] = j;
      }
      while (queue[head] < i - r) head++;
      out[b + i * step] = src[b + queue[head] * step];
    }
  }
  return out;
}

const median = (list: number[]): number => (list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] : 0);
const meets = (a: PxBox, b: PxBox, slack = 0) => a.x0 <= b.x1 + slack && b.x0 <= a.x1 + slack && a.y0 <= b.y1 + slack && b.y0 <= a.y1 + slack;
const holds = (a: PxBox, x: number, y: number, slack = 0) => x >= a.x0 - slack && x <= a.x1 + slack && y >= a.y0 - slack && y <= a.y1 + slack;
const joined = (a: PxBox, b: PxBox): PxBox => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
/** A steady number in 0..1 for a thing: the same floor is drawn the same on every reading. */
const chance = (i: number, salt: number) => {
  const v = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** Names that rooms have on a plan: anything else that is read in a room is not taken for its name. */
const ROOM_WORDS: [RegExp, RoomKind][] = [
  [/^(MR|M\.R\.?)\s*-?\s*\d{1,3}$/i, "meeting"],
  [/\b(meeting|conference|board|discussion|huddle|training|interview|town\s*hall|collab)/i, "meeting"],
  [/\b(cafeteria|cafe|canteen|pantry|dining|kitchen|tea|coffee)/i, "cafe"],
  [/\b(toilet|wash\s*room|rest\s*room|wc|ladies|gents|janitor|shower)/i, "toilet"],
  [/\b(store|storage|repro|print|locker|archive|record)/i, "store"],
  [/\b(server|ups|battery|hub|electrical|elec|ahu|panel|plant|pump|bms|it\s*room|comms|data|shaft|duct|transformer|dg|utility)\b/i, "service"],
  [/\b(cabin|office|manager|director|reception|security|md|ceo|fr\s*\d+)\b/i, "office"],
  [/\b(work|open\s*office|desk|lounge|lobby)/i, "work"],
];
export const kindOfName = (name: string): RoomKind | null => ROOM_WORDS.find(([re]) => re.test(name.trim()))?.[1] ?? null;

interface Ink {
  ink: Uint8Array;
  /** What was put over the plan: it is no line of it, but it closes shapes. */
  over: Uint8Array;
  /** From here on a pixel is a line. */
  T: number;
  usual: number;
  covered: number;
}
/** The lines of a picture: how much darker a pixel is than what it is drawn on. `R` is wider than half of any line. */
async function inkOf({ rgb, W, H }: PlanPicture, covers: PxBox[], R: number, pause: Pause): Promise<Ink> {
  const N = W * H;
  const light = new Uint8Array(N);
  for (let i = 0, p = 0; i < N; i++, p += 3) light[i] = (rgb[p] * 77 + rgb[p + 1] * 151 + rgb[p + 2] * 28) >> 8;
  let ground = reach(reach(light, W, H, R, true, false), W, H, R, true, true);
  await pause();
  ground = reach(reach(ground, W, H, R, false, false), W, H, R, false, true);
  await pause();
  const ink = new Uint8Array(N);
  const share = new Uint32Array(256);
  for (let i = 0; i < N; i++) share[(ink[i] = Math.max(0, ground[i] - light[i]))]++;
  let inked = 0;
  for (let v = 12; v < 256; v++) inked += share[v];
  const at = (part: number) => {
    let sum = 0;
    for (let v = 12; v < 256; v++) if ((sum += share[v]) >= inked * part) return v;
    return 255;
  };
  const usual = inked ? at(0.5) : 0;
  const T = Math.max(10, Math.min(60, usual * 0.45));
  const clear = (b: PxBox) => {
    for (let y = Math.max(0, Math.floor(b.y0)); y <= Math.min(H - 1, Math.ceil(b.y1)); y++) ink.fill(0, y * W + Math.max(0, Math.floor(b.x0)), y * W + Math.min(W - 1, Math.ceil(b.x1)) + 1);
  };
  let covered = 0;
  for (const b of covers) {
    clear(b);
    covered += Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
  }
  // On a plan drawn in faint lines, what is much darker was put over it (the border of a zone, its name, a pin): it is
  // no wall. It still closes a shape: the border of a zone often lies on the wall it follows.
  const over = new Uint8Array(N);
  if (usual < 70) {
    const strong = Math.max(75, usual * 2.6);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (ground[i] - light[i] < strong) continue;
        for (const j of [i, x > 0 ? i - 1 : i, x < W - 1 ? i + 1 : i, y > 0 ? i - W : i, y < H - 1 ? i + W : i]) over[j] = 1;
      }
    for (let i = 0; i < N; i++) if (over[i]) ink[i] = 0;
  }
  return { ink, over, T, usual, covered };
}

const grown = (covers: PxBox[], by: number) => covers.map((b) => ({ x0: b.x0 - by, y0: b.y0 - by, x1: b.x1 + by, y1: b.y1 + by }));

/** The boundary of the floor on a picture: what the paper around the drawing cannot reach. Empty: none was found. */
function outlineOf(ink: Uint8Array, T: number, W: number, H: number): Pt[] {
  const C = 4;
  const GW = Math.ceil(W / C);
  const GH = Math.ceil(H / C);
  const block = new Uint8Array(GW * GH);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ink[y * W + x] > T) block[((y / C) | 0) * GW + ((x / C) | 0)] = 1;
  // A line round the whole picture is its frame, and a box beside the plan is its key: neither is the floor.
  for (const { box, n, cells: own } of partsOf(block, GW, GH)) {
    const [w, h] = [box.x1 - box.x0 + 1, box.y1 - box.y0 + 1];
    if (w >= GW * 0.93 && h >= GH * 0.93 && n <= (w + h) * 2 * 2.2) own.forEach((i) => (block[i] = 0));
  }
  let outline: Pt[] = [];
  for (const bridge of [2, 5, 9, 14]) {
    let cells: Uint8Array = block;
    for (let i = 0; i < bridge; i++) cells = morph(cells, GW, GH, true);
    const closed = new Uint8Array(cells);
    fillHoles(closed, GW, GH);
    let body: Uint8Array = closed;
    for (let i = 0; i < bridge; i++) body = morph(body, GW, GH, false);
    // Thin things at its edge (a dimension line, a name beside the plan) are no part of the floor.
    const thin = Math.max(2, Math.round((W / READ_W) * 6));
    for (let i = 0; i < thin; i++) body = morph(body, GW, GH, false);
    body = largestPart(body, GW, GH);
    for (let i = 0; i < thin; i++) body = morph(body, GW, GH, true);
    const loop = trace(body, GW, GH).map(([x, y]): Pt => [Math.min(W, x * C), Math.min(H, y * C)]);
    if (loop.length >= 4 && areaOf(loop) > (outline.length ? areaOf(outline) * 1.12 : 0)) outline = straight(loop, (W / READ_W) * 20);
    const box = outline.length ? boundsOf(outline) : null;
    if (box && areaOf(outline) >= (box.x1 - box.x0) * (box.y1 - box.y0) * 0.72) break;
  }
  return outline.length >= 4 && areaOf(outline) >= W * H * 0.06 ? outline : [];
}

/** Where the plan lies on its picture, in pixels; null when no boundary was found. A quick look at a small copy is enough. */
export async function findPlan(picture: PlanPicture, covers: PxBox[], pause: Pause = async () => undefined): Promise<PxBox | null> {
  const { ink, T } = await inkOf(picture, grown(covers, 3), Math.max(6, Math.round((18 * picture.W) / READ_W)), pause);
  const outline = outlineOf(ink, T, picture.W, picture.H);
  return outline.length ? boundsOf(outline) : null;
}

/**
 * Reads the model of the plan. `place` says where the pixels lie in the model: its first pixel's place and the units
 * of one pixel (the whole picture is MODEL_W wide; the pixels may be an enlarged part of it). `pause` is called
 * between the steps, so a server can answer others meanwhile.
 */
export async function readPlanModel(picture: PlanPicture, hints: PlanHints, place: { x: number; y: number; k: number; height: number }, pause: Pause = async () => undefined): Promise<PlanRead> {
  const { W, H } = picture;
  const N = W * H;
  const covers = grown(hints.covers, 5);
  const { ink, over, T, usual, covered } = await inkOf(picture, covers, 18, pause);
  const shut = (i: number) => ink[i] > T || over[i] === 1;
  const lines = new Uint8Array(N);
  for (let i = 0; i < N; i++) lines[i] = ink[i] > T * 0.6 ? Math.min(255, Math.round((ink[i] / Math.max(20, usual * 1.2)) * 255)) : 0;
  await pause();

  /* The shapes the lines close off. */
  const label = new Int32Array(N).fill(-1);
  const shapes: Shape[] = [];
  const stack = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    if (label[i] >= 0 || shut(i)) continue;
    const id = shapes.length;
    const b: Shape = { x0: W, y0: H, x1: 0, y1: 0, n: 0, w: 0, h: 0, fill: 0 };
    let s = 0;
    stack[s++] = i;
    label[i] = id;
    while (s) {
      const a = stack[--s];
      const x = a % W;
      const y = (a / W) | 0;
      b.n++;
      if (x < b.x0) b.x0 = x;
      if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y;
      if (y > b.y1) b.y1 = y;
      if (x > 0 && label[a - 1] < 0 && !shut(a - 1)) { label[a - 1] = id; stack[s++] = a - 1; }
      if (x < W - 1 && label[a + 1] < 0 && !shut(a + 1)) { label[a + 1] = id; stack[s++] = a + 1; }
      if (y > 0 && label[a - W] < 0 && !shut(a - W)) { label[a - W] = id; stack[s++] = a - W; }
      if (y < H - 1 && label[a + W] < 0 && !shut(a + W)) { label[a + W] = id; stack[s++] = a + W; }
    }
    b.w = b.x1 - b.x0 + 1;
    b.h = b.y1 - b.y0 + 1;
    b.fill = b.n / (b.w * b.h);
    shapes.push(b);
  }
  await pause();
  // A reading or a name is often written in a box of its own: the whole box lies over the plan, with its shadow.
  for (const c of covers) {
    const id = label[Math.min(H - 1, Math.max(0, Math.round((c.y0 + c.y1) / 2))) * W + Math.min(W - 1, Math.max(0, Math.round((c.x0 + c.x1) / 2)))];
    const b = id >= 0 ? shapes[id] : null;
    if (b && b.fill >= 0.7 && b.n <= N * 0.03 && b.w * b.h <= Math.max(1, c.x1 - c.x0) * Math.max(1, c.y1 - c.y0) * 14) Object.assign(c, joined(c, b));
  }
  for (const c of covers) for (let y = Math.max(0, Math.floor(c.y0 - 6)); y <= Math.min(H - 1, Math.ceil(c.y1 + 12)); y++) lines.fill(0, y * W + Math.max(0, Math.floor(c.x0 - 8)), y * W + Math.min(W - 1, Math.ceil(c.x1 + 8)) + 1);
  const inWord = (b: Shape) => hints.words.some((w) => holds(w, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 2) && b.w <= w.x1 - w.x0 + 6 && b.h <= w.y1 - w.y0 + 6);
  const inCover = (b: Shape) => covers.some((c) => holds(c, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2));
  const used = new Set<number>();
  const small = shapes.map((b, id) => ({ b, id })).filter(({ b }) => b.n >= 24 && Math.max(b.w, b.h) <= 320 && !inWord(b) && !inCover(b));

  /* Stairs: thin shapes of one size, one after the other. */
  const stairs: (PxBox & { along: "x" | "y"; steps: number })[] = [];
  for (const along of ["y", "x"] as const) {
    const thin = (b: Shape) => (along === "y" ? { t: b.h, l: b.w, a: b.y0, z: b.y1, s: b.x0, e: b.x1 } : { t: b.w, l: b.h, a: b.x0, z: b.x1, s: b.y0, e: b.y1 });
    const treads = small.filter(({ b }) => { const s = thin(b); return s.t >= 3 && s.t <= 18 && s.l >= 26 && s.l >= s.t * 2.4 && b.fill >= 0.72; }).sort((p, q) => thin(p.b).a - thin(q.b).a);
    const runs: (typeof treads)[] = [];
    for (const t of treads) {
      const s = thin(t.b);
      const run = runs.find((r) => {
        const last = thin(r[r.length - 1].b);
        return s.a - last.z >= 1 && s.a - last.z <= 8 && Math.abs(s.s - last.s) <= 5 && Math.abs(s.e - last.e) <= 5 && s.t <= last.t * 1.9 && last.t <= s.t * 1.9;
      });
      if (run) run.push(t);
      else runs.push([t]);
    }
    for (const run of runs.filter((r) => r.length >= 5)) {
      const box = run.map((t) => t.b as PxBox).reduce(joined);
      run.forEach((t) => used.add(t.id));
      stairs.push({ x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y1, along, steps: run.length });
    }
  }
  /* Lifts and shafts: a box with a cross in it, four triangles. The one on top and the one below give the box. */
  const lifts: PxBox[] = [];
  const point = (id: number, x: number, y: number) => label[Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x)))] === id;
  /** A triangle that lies on its side `base` of the box, with its point in the middle of the box. */
  const leans = ({ b, id }: { b: Shape; id: number }, up: boolean) => {
    const at = (fx: number, fy: number) => point(id, b.x0 + b.w * fx, up ? b.y0 + b.h * fy : b.y1 - b.h * fy);
    return at(0.5, 0.25) && at(0.28, 0.2) && at(0.72, 0.2) && !at(0.1, 0.8) && !at(0.9, 0.8);
  };
  const triangles = small.filter(({ b, id }) => !used.has(id) && b.fill >= 0.4 && b.fill <= 0.64 && b.w >= 14 && b.h >= 8);
  for (const top of triangles) {
    const t = top.b;
    if (!leans(top, true)) continue;
    const low = triangles.find(({ b, id }) => id !== top.id && leans({ b, id }, false) && !used.has(id) && Math.abs(b.x0 - t.x0) <= 5 && Math.abs(b.x1 - t.x1) <= 5 && Math.abs(b.h - t.h) <= Math.max(4, t.h * 0.25) && b.y0 - t.y1 >= -2 && b.y0 - t.y1 <= 9);
    if (!low || used.has(top.id)) continue;
    const box = joined(t, low.b);
    used.add(top.id);
    used.add(low.id);
    for (const { b, id } of triangles) if (holds(box, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)) used.add(id);
    lifts.push({ x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y1 });
  }

  /* Doors: the quarter circle of a swing. Three corners of its box are in it, the one opposite the hinge is not. */
  interface Swing extends PxBox {
    hinge: Pt;
    size: number;
    /** The corner across from the hinge, as signs. */
    to: Pt;
  }
  const swings: Swing[] = [];
  for (const { b, id } of small) {
    if (used.has(id) || b.fill < 0.66 || b.fill > 0.87 || Math.min(b.w, b.h) < 18 || Math.max(b.w, b.h) > 80 || Math.max(b.w, b.h) / Math.min(b.w, b.h) > 1.35) continue;
    const m = 0.1;
    const corner = (cx: 0 | 1, cy: 0 | 1) => label[Math.round(b.y0 + b.h * (cy ? 1 - m : m)) * W + Math.round(b.x0 + b.w * (cx ? 1 - m : m))] === id;
    const is = ([[0, 0], [1, 0], [0, 1], [1, 1]] as const).filter(([cx, cy]) => !corner(cx, cy));
    if (is.length !== 1) continue;
    const [cx, cy] = is[0];
    used.add(id);
    swings.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, hinge: [cx ? b.x0 : b.x1, cy ? b.y0 : b.y1], size: (b.w + b.h) / 2, to: [cx ? 1 : -1, cy ? 1 : -1] });
  }
  await pause();

  /* Tables and the chairs that stand at them. */
  interface Top {
    b: Shape;
    id: number;
    round: boolean;
    chairs: number[];
    /** The shapes it is made of: a bench is drawn as one shape for each of its places. */
    ids: number[];
  }
  const free = small.filter(({ id }) => !used.has(id));
  const chairLike = free.filter(({ b }) => b.n >= 40 && Math.max(b.w, b.h) <= 46 && Math.min(b.w, b.h) >= 6 && Math.max(b.w, b.h) <= Math.min(b.w, b.h) * 2.4 && b.fill >= 0.44);
  const cellsOf = new Map<number, number[]>();
  const CELL = 48;
  chairLike.forEach(({ b }, i) => {
    const key = Math.floor((b.y0 + b.y1) / 2 / CELL) * 4096 + Math.floor((b.x0 + b.x1) / 2 / CELL);
    cellsOf.set(key, [...(cellsOf.get(key) ?? []), i]);
  });
  const near = (b: PxBox, by: number) => {
    const out: number[] = [];
    for (let cy = Math.floor((b.y0 - by) / CELL); cy <= Math.floor((b.y1 + by) / CELL); cy++) for (let cx = Math.floor((b.x0 - by) / CELL); cx <= Math.floor((b.x1 + by) / CELL); cx++) out.push(...(cellsOf.get(cy * 4096 + cx) ?? []));
    return out;
  };
  const roundTop = (b: Shape, id: number) => {
    if (b.fill < 0.7 || b.fill > 0.86 || Math.max(b.w, b.h) > Math.min(b.w, b.h) * 1.2) return false;
    const m = 0.07;
    return ([[m, m], [1 - m, m], [m, 1 - m], [1 - m, 1 - m]] as const).every(([fx, fy]) => label[Math.round(b.y0 + b.h * fy) * W + Math.round(b.x0 + b.w * fx)] !== id);
  };
  // A longer one is a table only when it is a clean bar: a conference table drawn as one shape.
  const bar = (b: Shape) => b.fill >= 0.93 && Math.max(b.w, b.h) <= 480 && Math.max(b.w, b.h) >= Math.min(b.w, b.h) * 2.5;
  const cells = free.filter(({ b }) => Math.min(b.w, b.h) >= 13 && (Math.max(b.w, b.h) <= 250 || bar(b)) && b.n >= 200 && b.fill >= 0.6);
  const tops: Top[] = cells.map(({ b, id }) => ({ b, id, round: roundTop(b, id), chairs: [], ids: [id] })).filter((t) => t.round || t.b.n >= 330);
  // Places of one size side by side are one bench.
  const benches: Top[] = [];
  {
    const open = tops.filter((t) => !t.round && t.b.n <= 6000 && t.b.fill >= 0.7).sort((p, q) => p.b.x0 - q.b.x0);
    const alike = (p: number, q: number) => Math.abs(p - q) <= Math.max(p, q) * 0.28;
    const beside = (p: Shape, q: Shape) => {
      if (!alike(p.w, q.w) || !alike(p.h, q.h)) return false;
      const [gx, gy] = [Math.max(p.x0, q.x0) - Math.min(p.x1, q.x1), Math.max(p.y0, q.y0) - Math.min(p.y1, q.y1)];
      return (gx >= 1 && gx <= 7 && -gy >= Math.min(p.h, q.h) * 0.75) || (gy >= 1 && gy <= 7 && -gx >= Math.min(p.w, q.w) * 0.75);
    };
    const taken = new Set<Top>();
    for (const t of open) {
      if (taken.has(t)) continue;
      const group = [t];
      taken.add(t);
      for (let g = 0; g < group.length; g++)
        for (const o of open) {
          if (o.b.x0 > group[g].b.x1 + 8) break;
          if (!taken.has(o) && beside(group[g].b, o.b)) { taken.add(o); group.push(o); }
        }
      if (group.length < 2) continue;
      const box = group.map((g) => g.b as PxBox).reduce(joined);
      const [w, h] = [box.x1 - box.x0 + 1, box.y1 - box.y0 + 1];
      const n = group.reduce((sum, g) => sum + g.b.n, 0);
      if (n >= w * h * 0.7 && Math.max(w, h) <= 1000) benches.push({ b: { ...box, w, h, n, fill: n / (w * h) }, id: group[0].id, round: false, chairs: [], ids: group.flatMap((g) => g.ids) });
    }
    const inBench = new Set(benches.flatMap((t) => t.ids));
    const alone = tops.filter((t) => !inBench.has(t.id));
    tops.splice(0, tops.length, ...alone, ...benches);
  }
  /** Seats each chair at its nearest table; `size` keeps chairs of about that size only. */
  const seat = (size: number | null) => {
    const best = new Map<number, { t: Top; d: number }>();
    for (const t of tops) {
      t.chairs = [];
      for (const i of near(t.b, 60)) {
        const { b, id } = chairLike[i];
        if (t.ids.includes(id) || b.n > t.b.n * 0.62) continue;
        const s = Math.sqrt(b.w * b.h);
        if (size !== null && (s < size * 0.55 || s > size * 1.75)) continue;
        const dx = Math.max(t.b.x0 - b.x1, b.x0 - t.b.x1);
        const dy = Math.max(t.b.y0 - b.y1, b.y0 - t.b.y1);
        const gap = Math.max(dx, dy);
        const limit = size === null ? 14 : Math.max(9, size * 0.7);
        const [mx, my] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
        // A chair may be pushed under its table, but its middle is not over it.
        if (gap < (t.round ? -8 : -6) || gap > limit || holds(t.b, mx, my, t.round ? -4 : -1)) continue;
        if (!t.round && !(dx >= dy ? my >= t.b.y0 - 4 && my <= t.b.y1 + 4 : mx >= t.b.x0 - 4 && mx <= t.b.x1 + 4)) continue;
        const d = gap + Math.hypot(mx - (t.b.x0 + t.b.x1) / 2, my - (t.b.y0 + t.b.y1) / 2) * 0.05;
        const old = best.get(i);
        if (!old || d < old.d) best.set(i, { t, d });
      }
    }
    for (const [i, { t }] of best) t.chairs.push(i);
  };
  seat(null);
  const sizeOf = (i: number) => Math.sqrt(chairLike[i].b.w * chairLike[i].b.h);
  const sample = tops.filter((t) => t.chairs.length >= 2).flatMap((t) => t.chairs.map(sizeOf));
  const chair = sample.length ? median(sample) : 0;
  if (chair) seat(chair);
  // A top that is itself a chair of another table, or is as small as a chair, is no table.
  const seated = new Set(tops.flatMap((t) => t.chairs.map((i) => chairLike[i].id)));
  // A large one with hardly a chair along its sides is a room with something at its wall.
  // A long narrow one is a row of desks: chairs along one of its sides are enough.
  const row = (t: Top) => Math.min(t.b.w, t.b.h) <= chair * 3 && t.chairs.length * chair >= Math.max(t.b.w, t.b.h) * 0.25;
  const lined = (t: Top) => t.b.w * t.b.h <= (chair * 6.5) ** 2 || row(t) || t.chairs.length * chair >= (t.b.w + t.b.h) * 2 * 0.28;
  const tables = chair ? tops.filter((t) => t.chairs.length > 0 && !t.ids.some((id) => seated.has(id)) && Math.sqrt(t.b.w * t.b.h) >= chair * 1.15 && t.b.n <= (chair * 16) ** 2 && lined(t)) : [];
  const chairCount = tables.reduce((n, t) => n + t.chairs.length, 0);
  for (const t of tables) {
    t.ids.forEach((id) => used.add(id));
    for (const i of t.chairs) used.add(chairLike[i].id);
  }
  // Chairs in a ring with no closed table top between them (its lines are broken): the table is what they stand round.
  const rings: { box: PxBox; chairs: number[] }[] = [];
  if (chair) {
    const left = chairLike.map((_, i) => i).filter((i) => !used.has(chairLike[i].id) && sizeOf(i) >= chair * 0.6 && sizeOf(i) <= chair * 1.5 && chairLike[i].b.fill >= 0.6);
    const taken = new Set<number>();
    for (const i of left) {
      if (taken.has(i)) continue;
      const group = [i];
      taken.add(i);
      for (let g = 0; g < group.length; g++)
        for (const j of left) if (!taken.has(j) && Math.hypot(...mids(chairLike[group[g]].b, chairLike[j].b)) <= chair * 2.6) { taken.add(j); group.push(j); }
      if (group.length < 4 || group.length > 26) continue;
      const box = group.map((j) => chairLike[j].b as PxBox).reduce(joined);
      const inner = { x0: box.x0 + chair * 1.35, y0: box.y0 + chair * 1.35, x1: box.x1 - chair * 1.35, y1: box.y1 - chair * 1.35 };
      if (inner.x1 - inner.x0 < chair * 0.9 || inner.y1 - inner.y0 < chair * 0.9) continue;
      // Most of them stand at the edge of the group, not in its middle: a ring, not a field of marks.
      if (group.filter((j) => holds(inner, (chairLike[j].b.x0 + chairLike[j].b.x1) / 2, (chairLike[j].b.y0 + chairLike[j].b.y1) / 2)).length > group.length * 0.15) continue;
      rings.push({ box: inner, chairs: group });
      group.forEach((j) => used.add(chairLike[j].id));
    }
  }
  await pause();

  /* Rooms: what the walls close off, with the furniture in it. */
  const C = 4;
  const doorIds = new Set(small.filter(({ b, id }) => used.has(id) && swings.some((s) => s.x0 === b.x0 && s.y0 === b.y0 && s.x1 === b.x1 && s.y1 === b.y1)).map(({ id }) => id));
  const roomMin = Math.max(30, chair * 1.9);
  const rooms: { outline: Pt[]; box: PxBox }[] = [];
  const candidates = shapes
    .map((b, id) => ({ b, id }))
    .filter(({ b, id }) => !used.has(id) && b.n >= N * 0.0008 && b.n <= N * 0.14 && b.x0 > 2 && b.y0 > 2 && b.x1 < W - 3 && b.y1 < H - 3 && Math.min(b.w, b.h) >= roomMin && b.fill >= 0.3 && !covers.some((c) => b.x0 >= c.x0 - 8 && b.x1 <= c.x1 + 8 && b.y0 >= c.y0 - 8 && b.y1 <= c.y1 + 8));
  for (const { b, id } of candidates) {
    const [ox, oy] = [((b.x0 / C) | 0) - 3, ((b.y0 / C) | 0) - 3];
    const [gw, gh] = [((b.x1 / C) | 0) - ox + 4, ((b.y1 / C) | 0) - oy + 4];
    const cells = new Uint8Array(gw * gh);
    const count = new Uint16Array(gw * gh);
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const l = label[y * W + x]; if (l === id || doorIds.has(l)) count[(((y / C) | 0) - oy) * gw + ((x / C) | 0) - ox]++; }
    for (let i = 0; i < cells.length; i++) cells[i] = count[i] >= C * C * 0.4 ? 1 : 0;
    let whole: Uint8Array = cells;
    for (const step of [true, true, false, false]) whole = morph(whole, gw, gh, step);
    fillHoles(whole, gw, gh);
    const loop = trace(largestPart(whole, gw, gh), gw, gh).map(([x, y]): Pt => [Math.max(0, Math.min(W, (x + ox) * C)), Math.max(0, Math.min(H, (y + oy) * C))]);
    if (loop.length < 4) continue;
    const size = areaOf(loop);
    const full = b.w * b.h;
    // What a zone's border closes off is that zone, and a box drawn over the plan is a reading's: neither is a room.
    if (size > N * 0.04 && size < full * 0.86) continue;
    {
      let [edge, drawn] = [0, 0];
      loop.forEach(([x0, y0], k) => {
        const [x1, y1] = loop[(k + 1) % loop.length];
        const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 6));
        for (let q = 0; q < n; q++) {
          const [x, y] = [Math.round(x0 + ((x1 - x0) * q) / n), Math.round(y0 + ((y1 - y0) * q) / n)];
          edge++;
          let hit = false;
          for (let dy = -7; dy <= 7 && !hit; dy += 2) for (let dx = -7; dx <= 7 && !hit; dx += 2) hit = over[Math.min(H - 1, Math.max(0, y + dy)) * W + Math.min(W - 1, Math.max(0, x + dx))] === 1;
          if (hit) drawn++;
        }
      });
      if (drawn > edge * (size > N * 0.025 ? 0.5 : 0.75)) continue;
    }
    const outline: Pt[] = size >= full * 0.86 ? [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]] : straight(loop, 9);
    rooms.push({ outline, box: boundsOf(outline) });
  }
  await pause();

  /* Walls: long straight lines that are no furniture, no door, no stairs and no word. */
  const wall = new Uint8Array(N);
  for (let i = 0; i < N; i++) wall[i] = ink[i] > T ? 1 : 0;
  const erase = (b: PxBox, by: number) => {
    for (let y = Math.max(0, Math.floor(b.y0 - by)); y <= Math.min(H - 1, Math.ceil(b.y1 + by)); y++) wall.fill(0, y * W + Math.max(0, Math.floor(b.x0 - by)), y * W + Math.min(W - 1, Math.ceil(b.x1 + by)) + 1);
  };
  for (const t of tables) {
    erase(t.b, 5);
    for (const i of t.chairs) erase(chairLike[i].b, 5);
  }
  for (const r of rings) {
    erase(r.box, 5);
    for (const i of r.chairs) erase(chairLike[i].b, 5);
  }
  for (const s of swings) erase(s, 2);
  for (const s of stairs) erase(s, -2);
  for (const l of lifts) erase(l, -2);
  for (const w of hints.words) erase(w, 1);
  for (const c of covers) erase(c, 13);
  // Something that stands free in a room and is drawn as one tangle of lines: a table with its chairs round it.
  const islands: PxBox[] = [];
  if (chair) {
    const Q = 3;
    const [qw, qh] = [Math.ceil(W / Q), Math.ceil(H / Q)];
    const marks = new Uint8Array(qw * qh);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (wall[y * W + x]) marks[((y / Q) | 0) * qw + ((x / Q) | 0)] = 1;
    const small = [...rooms].sort((a, b) => areaOf(a.outline) - areaOf(b.outline));
    const take = (b: PxBox) => {
      islands.push(b);
      erase(b, 2);
      for (let y = Math.max(0, (b.y0 / Q) | 0); y <= Math.min(qh - 1, (b.y1 / Q) | 0); y++) marks.fill(0, y * qw + Math.max(0, (b.x0 / Q) | 0), y * qw + Math.min(qw - 1, (b.x1 / Q) | 0) + 1);
    };
    // First marks with less than half a chair between them as one thing, then each tangle for itself.
    for (const wide of [true, false])
      for (const { box, cells: own } of partsOf(wide ? morph(marks, qw, qh, true) : marks, qw, qh)) {
        const n = own.reduce((sum, i) => sum + marks[i], 0);
        const by = wide ? 1 : 0;
        const b = { x0: (box.x0 + by) * Q, y0: (box.y0 + by) * Q, x1: (box.x1 + 1 - by) * Q, y1: (box.y1 + 1 - by) * Q };
        const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
        if (Math.min(w, h) < chair * 3 || Math.min(w, h) > chair * 9 || Math.max(w, h) > chair * 18 || n * Q * Q < w * h * 0.25) continue;
        const room = small.find((r) => insidePoints(r.outline, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2));
        if (!room || b.x0 <= room.box.x0 + 3 || b.y0 <= room.box.y0 + 3 || b.x1 >= room.box.x1 - 3 || b.y1 >= room.box.y1 - 3) continue;
        take(b);
      }
    // A room with loose marks round its middle, as many on each side: its table, drawn too finely for the picture.
    for (const room of small) {
      const size = areaOf(room.outline);
      if (size > N * 0.03 || [...tables.map((t) => t.b as PxBox), ...rings.map((r) => r.box), ...islands].some((t) => insidePoints(room.outline, (t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2))) continue;
      const edge = chair * 1.1;
      const [x0, y0, x1, y1] = [Math.ceil((room.box.x0 + edge) / Q), Math.ceil((room.box.y0 + edge) / Q), Math.floor((room.box.x1 - edge) / Q), Math.floor((room.box.y1 - edge) / Q)];
      const [xs, ys]: [number[], number[]] = [[], []];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (marks[y * qw + x]) { xs.push(x); ys.push(y); }
      if (xs.length * Q * Q < (chair * 3) ** 2 * 0.25) continue;
      xs.sort((p, q) => p - q);
      ys.sort((p, q) => p - q);
      const part = (list: number[], f: number) => list[Math.min(list.length - 1, Math.floor(list.length * f))] * Q;
      const b = { x0: part(xs, 0.03), y0: part(ys, 0.03), x1: part(xs, 0.97) + Q, y1: part(ys, 0.97) + Q };
      const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
      const [rw, rh] = [room.box.x1 - room.box.x0, room.box.y1 - room.box.y0];
      const even = (list: number[], from: number, to: number) => { const low = list.filter((v) => v * Q < (from + to) / 2).length / list.length; return low >= 0.36 && low <= 0.64; };
      const centred = Math.abs((b.x0 + b.x1) / 2 - (room.box.x0 + room.box.x1) / 2) <= rw * 0.14 && Math.abs((b.y0 + b.y1) / 2 - (room.box.y0 + room.box.y1) / 2) <= rh * 0.14;
      const dense = (xs.length * Q * Q) / Math.max(1, w * h);
      if (Math.min(w, h) >= chair * 2.8 && Math.max(w, h) <= chair * 18 && w <= rw * 0.9 && h <= rh * 0.9 && centred && dense >= 0.16 && dense <= 0.85 && even(xs, b.x0, b.x1) && even(ys, b.y0, b.y1)) take(b);
    }
  }
  // What is filled in: masonry and columns. Kept where a square of SOLID pixels is full, and taken out of the lines.
  const SOLID = 9;
  const sum = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) for (let x = 0, row = 0; x < W; x++) sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + (row += wall[y * W + x]);
  const full = (x: number, y: number) => sum[(y + SOLID) * (W + 1) + x + SOLID] - sum[y * (W + 1) + x + SOLID] - sum[(y + SOLID) * (W + 1) + x] + sum[y * (W + 1) + x] >= SOLID * SOLID * 0.97;
  const solid = new Uint8Array(N);
  for (let y = 0; y + SOLID <= H; y++) for (let x = 0; x + SOLID <= W; x++) if (full(x, y)) for (let k = 0; k < SOLID; k++) solid.fill(1, (y + k) * W + x, (y + k) * W + x + SOLID);
  for (let i = 0; i < N; i++) if (solid[i]) wall[i] = 0;
  await pause();
  const masonry = boxesOf(solid, W, H).filter((b) => b.x1 - b.x0 >= 8 && b.y1 - b.y0 >= 8);

  const least = Math.max(34, chair * 1.7);
  interface Line {
    /** Along the line, and across it. */
    s: number;
    e: number;
    a: number;
    z: number;
  }
  const linesOf = (down: boolean): Line[] => {
    const n = down ? W : H;
    const m = down ? H : W;
    const value = (l: number, i: number) => (down ? wall[i * W + l] : wall[l * W + i]);
    const done: Line[] = [];
    let open: Line[] = [];
    for (let l = 0; l < n; l++) {
      const now: Line[] = [];
      let from = -1;
      let last = -9;
      const close = () => {
        if (from >= 0 && last - from + 1 >= least) now.push({ s: from, e: last, a: l, z: l });
        from = -1;
      };
      for (let i = 0; i < m; i++)
        if (value(l, i)) {
          if (from < 0) from = i;
          else if (i - last > 4) {
            close();
            from = i;
          }
          last = i;
        }
      close();
      const next: Line[] = [];
      for (const o of open) {
        const k = now.findIndex((r) => Math.min(r.e, o.e) - Math.max(r.s, o.s) >= Math.min(r.e - r.s, o.e - o.s) * 0.6);
        if (k < 0) done.push(o);
        else {
          const r = now.splice(k, 1)[0];
          next.push({ s: Math.min(o.s, r.s), e: Math.max(o.e, r.e), a: o.a, z: l });
        }
      }
      open = [...next, ...now];
    }
    return [...done, ...open].filter((o) => o.z - o.a <= 16);
  };
  /** Two lines side by side are the two faces of one wall; two in a row with a hair's gap are one. */
  const fold = (list: Line[]): Line[] => {
    let now = [...list].sort((p, q) => q.e - q.s - (p.e - p.s));
    for (let pass = 0; pass < 4; pass++) {
      const out: Line[] = [];
      for (const o of now) {
        const twin = out.find((t) => {
          const across = Math.max(t.a - o.z, o.a - t.z);
          const thick = Math.max(t.z, o.z) - Math.min(t.a, o.a);
          const along = Math.min(t.e, o.e) - Math.max(t.s, o.s);
          if (across <= 14 && thick <= 24 && along >= Math.min(t.e - t.s, o.e - o.s) * 0.55) return true;
          return Math.abs((t.a + t.z) / 2 - (o.a + o.z) / 2) <= 4 && along >= -12 && thick <= 24;
        });
        if (twin) Object.assign(twin, { s: Math.min(twin.s, o.s), e: Math.max(twin.e, o.e), a: Math.min(twin.a, o.a), z: Math.max(twin.z, o.z) });
        else out.push({ ...o });
      }
      if (out.length === now.length) break;
      now = out;
    }
    return now;
  };
  const across = fold(linesOf(false));
  await pause();
  const upright = fold(linesOf(true));
  let pieces = [...across.map((l): PxBox & { down: boolean } => ({ x0: l.s, x1: l.e, y0: l.a, y1: l.z, down: false })), ...upright.map((l) => ({ x0: l.a, x1: l.z, y0: l.s, y1: l.e, down: true }))];
  // Lines and filled pieces that touch make one thing. A small one that stands alone is a piece of furniture (a row of
  // cupboards or plants, a closed box) or nothing; only what is larger is the building.
  const things: PxBox[] = [...pieces, ...masonry];
  const groupOf = things.map((_, i) => i);
  const root = (i: number): number => (groupOf[i] === i ? i : (groupOf[i] = root(groupOf[i])));
  const byLeft = things.map((_, i) => i).sort((p, q) => things[p].x0 - things[q].x0);
  byLeft.forEach((i, k) => {
    for (let m = k + 1; m < byLeft.length && things[byLeft[m]].x0 <= things[i].x1 + 8; m++) if (meets(things[i], things[byLeft[m]], 8)) groupOf[root(i)] = root(byLeft[m]);
  });
  const groups = new Map<number, number[]>();
  things.forEach((_, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), i]));
  const cabinets: PxBox[] = [];
  const dropped = new Set<PxBox>();
  const pillars: PxBox[] = [];
  const size = chair || 12;
  for (const members of groups.values()) {
    const box = members.map((i) => things[i]).reduce(joined);
    const [w, h] = [box.x1 - box.x0, box.y1 - box.y0];
    const [least, most] = [Math.min(w, h), Math.max(w, h)];
    const filled = members.filter((i) => i >= pieces.length).reduce((n, i) => n + (things[i].x1 - things[i].x0) * (things[i].y1 - things[i].y0), 0) >= w * h * 0.55;
    const slim = least <= size * 3.4 && most <= size * 24 && most >= size * 2.5 && least >= Math.max(8, size * 0.6);
    if (filled && least >= Math.max(14, size * 1.1) && most <= least * 2 && most <= size * 5) pillars.push(box);
    else if (slim) cabinets.push(box);
    else if (most <= Math.max(120, size * 8)) {
      if (members.length >= 3 && least >= Math.max(12, size * 0.8)) cabinets.push(box);
    } else continue;
    members.forEach((i) => dropped.add(things[i]));
  }
  pieces = pieces.filter((p) => !dropped.has(p));
  const blocks = masonry.filter((m) => !dropped.has(m));
  await pause();

  /* The floor's boundary. */
  let outline = outlineOf(ink, T, W, H);
  const frame: Pt[] = [[0, 0], [W, 0], [W, H], [0, H]];
  const bounded = outline.length >= 4 && areaOf(outline) >= N * 0.2;
  if (!bounded) outline = frame;
  await pause();

  /* The model, in its own units. */
  const u = place.k;
  const r1 = (v: number) => Math.round(v * u * 10) / 10;
  const px = (v: number) => Math.round((place.x + v * u) * 10) / 10;
  const py = (v: number) => Math.round((place.y + v * u) * 10) / 10;
  const pt = (p: Pt): Pt => [px(p[0]), py(p[1])];
  const box = (id: string, b: PxBox): ModelBox => ({ id, x: px((b.x0 + b.x1) / 2), y: py((b.y0 + b.y1) / 2), w: r1(b.x1 - b.x0), d: r1(b.y1 - b.y0) });
  const within = (x: number, y: number) => insidePoints(outline, x, y) || toEdge(outline, x, y) <= 16;
  const onFloor = (b: PxBox) => within((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);

  const named = roomNames(hints.words, rooms.map((r) => r.outline));
  const tableIn = (r: { outline: Pt[] }) => [...islands.map((b) => ({ b, n: 6, round: false })), ...tables.map((t) => ({ b: t.b as PxBox, n: t.chairs.length, round: t.round })), ...rings.map((g) => ({ b: g.box, n: g.chairs.length, round: false }))].filter((t) => insidePoints(r.outline, (t.b.x0 + t.b.x1) / 2, (t.b.y0 + t.b.y1) / 2));
  const keptRooms = rooms.map((r, i) => ({ ...r, i })).filter((r) => onFloor(r.box) && ![...stairs, ...lifts].some((s) => holds(s, (r.box.x0 + r.box.x1) / 2, (r.box.y0 + r.box.y1) / 2)));
  const outRooms: (ModelRoom & { on: Pt[] })[] = keptRooms
    .sort((a, b) => a.box.y0 - b.box.y0 || a.box.x0 - b.box.x0)
    .map((r, n) => {
      const name = named[r.i] ?? "";
      const inside = tableIn(r);
      const kind: RoomKind = kindOfName(name) ?? (inside.length === 0 ? "other" : inside.length <= 2 && inside.some((t) => t.n >= 3) ? "meeting" : inside.length <= 2 ? "office" : inside.filter((t) => t.round).length >= inside.length / 2 ? "cafe" : "work");
      return { id: `r${n + 1}`, name, kind, outline: r.outline.map(pt), on: r.outline };
    });
  const roomAt = (x: number, y: number) => outRooms.filter((r) => insidePoints(r.on, x, y)).sort((a, b) => areaOf(a.on) - areaOf(b.on))[0];

  // Round tables close together are a cafeteria's; the other tables among them are its too.
  const rounds = tables.filter((t) => t.round);
  const cafeBox = rounds.length >= 4 ? rounds.map((t) => t.b as PxBox).reduce(joined) : null;
  const outTables: ModelTable[] = [];
  const outSeats: ModelSeat[] = [];
  const add = (b: PxBox, round: boolean, chairs: number[], places = 1) => {
    if (!onFloor(b)) return;
    const [x, y] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const room = roomAt(x, y);
    const kind: ModelTable["kind"] = places > 1 && room?.kind !== "meeting" ? "desk" : room?.kind === "cafe" || (cafeBox && holds(cafeBox, x, y, chair * 5)) ? "cafe" : room && (room.kind === "meeting" || chairs.length >= 5) ? "meeting" : round && chairs.length >= 3 ? "cafe" : chairs.length >= 7 ? "meeting" : "desk";
    const id = `t${outTables.length + 1}`;
    outTables.push({ ...box(id, b), kind, ...(round ? { round: true as const } : {}) });
    for (const i of chairs) {
      const c = chairLike[i].b;
      const [cx, cy] = [(c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2];
      // A chair looks at its table: straight across its side, or to the middle of a round one.
      const dx = Math.max(b.x0 - cx, 0, cx - b.x1);
      const dy = Math.max(b.y0 - cy, 0, cy - b.y1);
      const face = round ? Math.atan2(y - cy, x - cx) : dx >= dy ? (cx < x ? 0 : Math.PI) : cy < y ? Math.PI / 2 : -Math.PI / 2;
      const n = outSeats.length;
      outSeats.push({ id: `s${n + 1}`, x: px(cx), y: py(cy), face: Math.round((face * 180) / Math.PI), table: id, ...(chance(n, 7) < (kind === "cafe" ? 0.6 : 0.66) ? { person: true as const } : {}) });
    }
  };
  [...tables].sort((a, b) => a.b.y0 - b.b.y0 || a.b.x0 - b.b.x0).forEach((t) => add(t.b, t.round, t.chairs, t.ids.length));
  rings.forEach((g) => add(g.box, false, g.chairs));
  for (const b of cabinets) if (onFloor(b)) outTables.push({ ...box(`t${outTables.length + 1}`, b), kind: "cabinet" });

  for (const b of islands) {
    if (!onFloor(b)) continue;
    const room = roomAt((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
    if (room && (room.kind === "toilet" || room.kind === "service" || room.kind === "store")) continue;
    const lone = islands.filter((o) => room && insidePoints(room.on, (o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2)).length <= 2;
    const top = { x0: b.x0 + chair * 1.2, y0: b.y0 + chair * 1.2, x1: b.x1 - chair * 1.2, y1: b.y1 - chair * 1.2 };
    const id = `t${outTables.length + 1}`;
    outTables.push({ ...box(id, top), kind: lone ? "meeting" : "cafe" });
    for (const [down, side] of [[false, -1], [false, 1], [true, -1], [true, 1]] as const) {
      const [from, to] = down ? [top.y0, top.y1] : [top.x0, top.x1];
      const n = Math.max(1, Math.floor((to - from) / (chair * 1.9)));
      for (let i = 0; i < n; i++) {
        const along = from + ((to - from) * (i + 0.5)) / n;
        const [x, y] = down ? [side < 0 ? top.x0 - chair * 0.65 : top.x1 + chair * 0.65, along] : [along, side < 0 ? top.y0 - chair * 0.65 : top.y1 + chair * 0.65];
        const k = outSeats.length;
        outSeats.push({ id: `s${k + 1}`, x: px(x), y: py(y), face: down ? (side < 0 ? 0 : 180) : side < 0 ? 90 : -90, table: id, ...(chance(k, 7) < 0.55 ? { person: true as const } : {}) });
      }
    }
  }

  // Walls: the outer ones lie on the boundary.
  const edge = (b: PxBox) => bounded && toEdge(outline, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2) <= 26;
  const walls: ModelWall[] = [];
  const columns: ModelBox[] = [];
  const put = (b: PxBox, down: boolean, kind: ModelWall["kind"]) => {
    const t = Math.min(kind === "outer" ? 14 : 11, Math.max(3, down ? b.x1 - b.x0 : b.y1 - b.y0));
    const c = down ? (b.x0 + b.x1) / 2 : (b.y0 + b.y1) / 2;
    walls.push({ id: "", a: pt(down ? [c, b.y0] : [b.x0, c]), b: pt(down ? [c, b.y1] : [b.x1, c]), t: r1(t), kind });
  };
  for (const p of pillars) if (onFloor(p)) columns.push(box("", p));
  for (const m of blocks) {
    if (!onFloor(m)) continue;
    const [w, h] = [m.x1 - m.x0, m.y1 - m.y0];
    if (Math.max(w, h) <= Math.max(60, chair * 3.2) && Math.max(w, h) <= Math.min(w, h) * 2.2) {
      if (Math.min(w, h) >= Math.max(14, size * 0.9)) columns.push(box("", m));
    } else put(m, h > w, edge(m) ? "outer" : "solid");
  }
  for (const p of pieces) if (onFloor(p)) put(p, p.down, edge(p) ? "outer" : (p.down ? p.x1 - p.x0 : p.y1 - p.y0) >= 11 ? "solid" : "glass");
  const long = (w: ModelWall) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
  const keptWalls = walls.sort((a, b) => long(b) - long(a)).slice(0, 900).map((w, i) => ({ ...w, id: `w${i + 1}` }));

  // Doors: the side of the swing that lies along a wall is the opening; the other is the open leaf.
  const doors: ModelDoor[] = swings.filter(onFloor).map((s, i) => {
    const [hx, hy] = s.hinge;
    const side = (down: boolean) => {
      const line: PxBox = down ? { x0: hx - 12, x1: hx + 12, y0: Math.min(hy, hy + s.to[1] * s.size) - 30, y1: Math.max(hy, hy + s.to[1] * s.size) + 30 } : { x0: Math.min(hx, hx + s.to[0] * s.size) - 30, x1: Math.max(hx, hx + s.to[0] * s.size) + 30, y0: hy - 12, y1: hy + 12 };
      return [...pieces.filter((p) => p.down === down), ...masonry].filter((p) => meets(p, line)).reduce((n, p) => n + (down ? Math.min(p.y1, line.y1) - Math.max(p.y0, line.y0) : Math.min(p.x1, line.x1) - Math.max(p.x0, line.x0)), 0);
    };
    const down = side(true) > side(false);
    const turn = down ? (s.to[1] > 0 ? 90 : 270) : s.to[0] > 0 ? 0 : 180;
    // The side it opens to, seen from the hinge along the closed leaf: 1 to the right (turning with the clock on the picture).
    const open = down ? (s.to[0] > 0 ? 0 : 180) : s.to[1] > 0 ? 90 : 270;
    return { id: `d${i + 1}`, x: px(hx), y: py(hy), w: r1(s.size), turn, side: (open - turn + 360) % 360 === 90 ? 1 : -1 };
  });

  // A door with no line across its opening: a gap in a wall, with the arc of the swing and the open leaf at one of its ends.
  const bars = [...pieces, ...blocks.map((m) => ({ ...m, down: m.y1 - m.y0 > m.x1 - m.x0 })).filter((m) => (m.down ? m.y1 - m.y0 : m.x1 - m.x0) >= 24)].filter(onFloor);
  const inked = (x: number, y: number, by: number) => {
    for (let dy = -by; dy <= by; dy++) for (let dx = -by; dx <= by; dx++) {
      const [qx, qy] = [Math.round(x) + dx, Math.round(y) + dy];
      if (qx >= 0 && qy >= 0 && qx < W && qy < H && ink[qy * W + qx] > T) return true;
    }
    return false;
  };
  const share = (n: number, by: number, at: (i: number) => [number, number]) => Array.from({ length: n }, (_, i) => +inked(...at((i + 0.5) / n), by)).reduce((a, b) => a + b, 0) / n;
  for (const a of bars)
    for (const b of bars) {
      if (a === b || a.down !== b.down) continue;
      const [end, start] = a.down ? [a.y1, b.y0] : [a.x1, b.x0];
      const gap = start - end;
      const [ca, cb] = a.down ? [(a.x0 + a.x1) / 2, (b.x0 + b.x1) / 2] : [(a.y0 + a.y1) / 2, (b.y0 + b.y1) / 2];
      if (gap < size * 0.9 || gap > size * 4 || Math.abs(ca - cb) > 6) continue;
      const c = (ca + cb) / 2;
      const thick = (a.down ? a.x1 - a.x0 : a.y1 - a.y0) / 2;
      let best: { hinge: number; to: 1 | -1; out: 1 | -1; fit: number } | null = null;
      for (const to of [1, -1] as const)
        for (const out of [1, -1] as const) {
          const hinge = to === 1 ? end : start;
          const spot = (along: number, off: number): [number, number] => (a.down ? [c + off, hinge + to * along] : [hinge + to * along, c + off]);
          // The opening is as wide as the gap, with the wall's round or square ends in it or out of it.
          for (const r of [gap, gap + thick, gap + 2 * thick]) {
            const arc = (q: number) => (f: number) => { const t = ((14 + 62 * f) * Math.PI) / 180; return spot(q * Math.cos(t) - (r - gap) / 2, out * q * Math.sin(t)); };
            const swing = share(16, 2, arc(r));
            const leaf = share(8, 2, (f) => spot(-(r - gap) / 2, out * (thick + 4 + (r - thick - 6) * f)));
            const fit = swing + leaf;
            if (swing < 0.85 || leaf < 0.75 || (best && fit <= best.fit)) continue;
            // The swing is a thin line: nothing is drawn in the opening, inside the arc or just beyond it.
            const clear = share(8, 1, (f) => spot(gap * (0.15 + 0.7 * f), 0)) <= 0.15 && [0.45, 0.65, 1.2].every((q) => share(12, 1, arc(r * q)) <= 0.2);
            if (clear) best = { hinge, to, out, fit };
          }
        }
      if (!best) continue;
      const [x, y] = a.down ? [c, best.hinge] : [best.hinge, c];
      if (doors.some((d) => Math.hypot(d.x - px(x), d.y - py(y)) < r1(gap))) continue;
      const turn = a.down ? (best.to === 1 ? 90 : 270) : best.to === 1 ? 0 : 180;
      const open = a.down ? (best.out === 1 ? 0 : 180) : best.out === 1 ? 90 : 270;
      doors.push({ id: `d${doors.length + 1}`, x: px(x), y: py(y), w: r1(gap), turn, side: (open - turn + 360) % 360 === 90 ? 1 : -1 });
    }

  const outStairs: ModelStairs[] = stairs.filter(onFloor).map((s, i) => ({ ...box(`st${i + 1}`, s), along: s.along, steps: Math.min(30, s.steps) }));
  const model: FloorModel = {
    v: 1,
    height: place.height,
    outline: outline.map(pt),
    seat: chair ? Math.round((chair + 3) * u * 10) / 10 : 8,
    rooms: outRooms.map(({ id, name, kind, outline: o }) => ({ id, name, kind, outline: o })),
    walls: keptWalls,
    columns: columns.map((c, i) => ({ ...c, id: `c${i + 1}` })),
    doors,
    stairs: outStairs,
    lifts: lifts.filter(onFloor).map((l, i) => box(`l${i + 1}`, l)),
    tables: outTables,
    seats: outSeats,
    people: [],
    lanes: [],
    lights: true,
    equipment: {},
  };
  model.lanes = lanesOf(model);
  model.people = standing(model);
  return { model, lines, bounded, chairs: chairCount, covered: covered / N };
}

const mids = (a: PxBox, b: PxBox): Pt => [(a.x0 + a.x1 - b.x0 - b.x1) / 2, (a.y0 + a.y1 - b.y0 - b.y1) / 2];

/** How far a point is from the edge of a boundary. */
export function toEdge(points: Pt[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[j];
    const [bx, by] = points[i];
    const dx = bx - ax;
    const dy = by - ay;
    const t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0;
    best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return best;
}

/** The corners of a traced edge that matter: a step smaller than `small` is not a corner of a building. */
function straight(loop: Pt[], small: number): Pt[] {
  const keep = (from: number, to: number): number[] => {
    let far = 0;
    let at = -1;
    const [ax, ay] = loop[from];
    const [bx, by] = loop[to % loop.length];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = from + 1; i < to; i++) {
      const [x, y] = loop[i];
      const d = Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len;
      if (d > far) { far = d; at = i; }
    }
    return far > small && at > 0 ? [...keep(from, at), ...keep(at, to)] : [from];
  };
  if (loop.length <= 4) return loop;
  // Two far corners split the loop; each half is simplified on its own.
  let half = 0;
  loop.forEach((p, i) => { if (Math.hypot(p[0] - loop[0][0], p[1] - loop[0][1]) > Math.hypot(loop[half][0] - loop[0][0], loop[half][1] - loop[0][1])) half = i; });
  const corners = [...keep(0, half), ...keep(half, loop.length)].map((i): Pt => [...loop[i]]);
  // A side that is almost level or upright is made so.
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % corners.length];
      const [dx, dy] = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
      if (dx && dx <= small * 1.5 && dy > dx * 4) a[0] = b[0] = (a[0] + b[0]) / 2;
      else if (dy && dy <= small * 1.5 && dx > dy * 4) a[1] = b[1] = (a[1] + b[1]) / 2;
    }
  return corners.length >= 3 ? corners : loop;
}

/** The connected parts of a grid, corners included. */
function partsOf(grid: Uint8Array, GW: number, GH: number): { box: PxBox; n: number; cells: number[] }[] {
  const seen = new Uint8Array(grid.length);
  const out: { box: PxBox; n: number; cells: number[] }[] = [];
  for (let i = 0; i < grid.length; i++) {
    if (!grid[i] || seen[i]) continue;
    const cells = [i];
    seen[i] = 1;
    const box = { x0: GW, y0: GH, x1: 0, y1: 0 };
    for (let c = 0; c < cells.length; c++) {
      const x = cells[c] % GW;
      const y = (cells[c] / GW) | 0;
      if (x < box.x0) box.x0 = x;
      if (x > box.x1) box.x1 = x;
      if (y < box.y0) box.y0 = y;
      if (y > box.y1) box.y1 = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
          const j = ny * GW + nx;
          if (grid[j] && !seen[j]) { seen[j] = 1; cells.push(j); }
        }
    }
    out.push({ box, n: cells.length, cells });
  }
  return out;
}

/** A mask of pixels as boxes that cover it, the widest first. */
function boxesOf(mask: Uint8Array, W: number, H: number): PxBox[] {
  const C = 4;
  const GW = Math.floor(W / C);
  const GH = Math.floor(H / C);
  const cells = new Uint8Array(GW * GH);
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      let n = 0;
      for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) n += mask[(gy * C + y) * W + gx * C + x];
      cells[gy * GW + gx] = n >= C * C * 0.5 ? 1 : 0;
    }
  const out: PxBox[] = [];
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      if (!cells[gy * GW + gx]) continue;
      let w = 1;
      while (gx + w < GW && cells[gy * GW + gx + w]) w++;
      let h = 1;
      const row = (y: number, width: number) => {
        for (let x = gx; x < gx + width; x++) if (!cells[y * GW + x]) return false;
        return true;
      };
      while (gy + h < GH && row(gy + h, w)) h++;
      // The same corner as an upright box, when that covers more.
      let h2 = 1;
      while (gy + h2 < GH && cells[(gy + h2) * GW + gx]) h2++;
      let w2 = 1;
      const column = (x: number) => {
        for (let y = gy; y < gy + h2; y++) if (!cells[y * GW + x]) return false;
        return true;
      };
      while (gx + w2 < GW && column(gx + w2)) w2++;
      const [bw, bh] = w * h >= w2 * h2 ? [w, h] : [w2, h2];
      for (let y = gy; y < gy + bh; y++) cells.fill(0, y * GW + gx, y * GW + gx + bw);
      out.push({ x0: gx * C, y0: gy * C, x1: (gx + bw) * C, y1: (gy + bh) * C });
    }
  return out;
}

/** The name written in each room, when it is one a room can have. */
function roomNames(words: PlanWord[], rooms: Pt[][]): (string | undefined)[] {
  return rooms.map((outline) => {
    const inside = words.filter((w) => insidePoints(outline, (w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2)).sort((a, b) => (Math.abs(a.y0 - b.y0) > (a.y1 - a.y0) * 0.6 ? a.y0 - b.y0 : a.x0 - b.x0));
    // Words on one row, and rows that follow one another, are one name.
    const lines: PlanWord[] = [];
    for (const w of inside) {
      const last = lines[lines.length - 1];
      const h = w.y1 - w.y0;
      if (last && Math.abs((last.y0 + last.y1) / 2 - (w.y0 + w.y1) / 2) < h * 0.6 && w.x0 - last.x1 < h * 1.8) Object.assign(last, joined(last, w), { text: `${last.text} ${w.text}` });
      else lines.push({ ...w });
    }
    const name = lines.map((l) => l.text.replace(/\s+/g, " ").trim()).find((t) => t.length <= 40 && kindOfName(t));
    return name ? name.slice(0, 40) : undefined;
  });
}

/** Straight stretches of the floor with room to walk: no wall, no furniture, inside the boundary. The longest first, not two side by side. */
export function lanesOf(m: FloorModel): Pt[][] {
  const C = 2;
  const GW = Math.ceil(MODEL_W / C);
  const GH = Math.ceil(m.height / C);
  const free = new Uint8Array(GW * GH);
  for (let gy = 0; gy < GH; gy++) {
    const y = (gy + 0.5) * C;
    // Where the row of cells is inside the boundary.
    const cuts: number[] = [];
    for (let i = 0, j = m.outline.length - 1; i < m.outline.length; j = i++) {
      const [xi, yi] = m.outline[i];
      const [xj, yj] = m.outline[j];
      if (yi > y !== yj > y) cuts.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
    }
    cuts.sort((a, b) => a - b);
    for (let c = 0; c + 1 < cuts.length; c += 2) for (let gx = Math.max(0, Math.ceil(cuts[c] / C)); gx < Math.min(GW, Math.floor(cuts[c + 1] / C)); gx++) free[gy * GW + gx] = 1;
  }
  const shut = (x0: number, y0: number, x1: number, y1: number) => {
    for (let gy = Math.max(0, Math.floor(y0 / C)); gy <= Math.min(GH - 1, Math.floor(y1 / C)); gy++) for (let gx = Math.max(0, Math.floor(x0 / C)); gx <= Math.min(GW - 1, Math.floor(x1 / C)); gx++) free[gy * GW + gx] = 0;
  };
  const by = m.seat * 0.55;
  const boxes = (list: ModelBox[]) => list.forEach((b) => shut(b.x - b.w / 2 - by, b.y - b.d / 2 - by, b.x + b.w / 2 + by, b.y + b.d / 2 + by));
  boxes(m.tables);
  boxes(m.columns);
  boxes(m.stairs);
  boxes(m.lifts);
  m.seats.forEach((s) => shut(s.x - m.seat / 2 - by, s.y - m.seat / 2 - by, s.x + m.seat / 2 + by, s.y + m.seat / 2 + by));
  m.walls.forEach((w) => shut(Math.min(w.a[0], w.b[0]) - by, Math.min(w.a[1], w.b[1]) - by, Math.max(w.a[0], w.b[0]) + by, Math.max(w.a[1], w.b[1]) + by));
  m.rooms.forEach((r) => { const b = boundsOf(r.outline); if (areaOf(r.outline) < MODEL_W * m.height * 0.05) shut(b.x0, b.y0, b.x1, b.y1); });
  const runs: { a: Pt; b: Pt; len: number; down: boolean; c: number }[] = [];
  for (const down of [false, true]) {
    const n = down ? GW : GH;
    const l = down ? GH : GW;
    for (let c = 0; c < n; c++) {
      let from = -1;
      for (let i = 0; i <= l; i++) {
        const open = i < l && free[down ? i * GW + c : c * GW + i] === 1;
        if (open && from < 0) from = i;
        if (!open && from >= 0) {
          const len = (i - from) * C;
          if (len >= MODEL_W * 0.11) runs.push(down ? { a: [c * C, from * C + 4], b: [c * C, i * C - 4], len, down, c: c * C } : { a: [from * C + 4, c * C], b: [i * C - 4, c * C], len, down, c: c * C });
          from = -1;
        }
      }
    }
  }
  const kept: typeof runs = [];
  for (const r of runs.sort((p, q) => q.len - p.len)) {
    if (kept.filter((k) => k.down === r.down).length >= (r.down ? 4 : 5)) continue;
    const start = (q: typeof r) => (q.down ? q.a[1] : q.a[0]);
    if (kept.some((k) => k.down === r.down && Math.abs(k.c - r.c) < m.seat * 5 && Math.min(start(k) + k.len, start(r) + r.len) - Math.max(start(k), start(r)) > 0)) continue;
    kept.push(r);
  }
  return kept.map((r) => [r.a, r.b]);
}

/** A few people standing: one beside every ninth table of the workspaces, where there is room. */
function standing(m: FloorModel): FloorModel["people"] {
  const out: FloorModel["people"] = [];
  const clear = (x: number, y: number) =>
    insidePoints(m.outline, x, y) &&
    m.tables.every((t) => Math.max(Math.abs(t.x - x) - t.w / 2, Math.abs(t.y - y) - t.d / 2) > m.seat * 0.35) &&
    m.seats.every((s) => Math.hypot(s.x - x, s.y - y) > m.seat * 0.9) &&
    m.walls.every((w) => Math.max(Math.min(w.a[0], w.b[0]) - x, x - Math.max(w.a[0], w.b[0]), Math.min(w.a[1], w.b[1]) - y, y - Math.max(w.a[1], w.b[1])) > m.seat * 0.4) &&
    [...m.columns, ...m.stairs, ...m.lifts].every((c) => Math.max(Math.abs(c.x - x) - c.w / 2, Math.abs(c.y - y) - c.d / 2) > m.seat * 0.4);
  m.tables.forEach((t, i) => {
    if (t.kind === "cabinet" || chance(i, 13) >= 0.14 || out.length >= 40) return;
    for (const side of [1, -1]) {
      const y = t.y + side * (t.d / 2 + m.seat * 0.75);
      if (!clear(t.x, y)) continue;
      out.push({ id: `p${out.length + 1}`, x: Math.round(t.x * 10) / 10, y: Math.round(y * 10) / 10, face: side > 0 ? -90 : 90 });
      break;
    }
  });
  return out;
}

/**
 * Puts what a second picture of the same floor shows into the first one's model: both are laid on the floor's
 * boundary. Only what the first did not have is added (a name for a room, a door, furniture, a wall it could not show).
 */
export function joinModels(first: FloorModel, second: FloorModel): FloorModel {
  const a = boundsOf(first.outline);
  const b = boundsOf(second.outline);
  const kx = (a.x1 - a.x0) / Math.max(1, b.x1 - b.x0);
  const ky = (a.y1 - a.y0) / Math.max(1, b.y1 - b.y0);
  const r = (v: number) => Math.round(v * 10) / 10;
  const x = (v: number) => r(a.x0 + (v - b.x0) * kx);
  const y = (v: number) => r(a.y0 + (v - b.y0) * ky);
  const move = <T extends ModelBox>(o: T): T => ({ ...o, x: x(o.x), y: y(o.y), w: r(o.w * kx), d: r(o.d * ky) });
  const over = (p: ModelBox, q: ModelBox) => Math.abs(p.x - q.x) < (p.w + q.w) / 2 && Math.abs(p.y - q.y) < (p.d + q.d) / 2;
  const fresh = <T extends ModelBox>(mine: T[], theirs: T[], id: string): T[] => [...mine, ...theirs.map(move).filter((o) => !mine.some((m) => over(m, o))).map((o, i) => ({ ...o, id: `${id}b${i + 1}` }))];
  const rooms = first.rooms.map((room) => {
    const same = room.name ? null : second.rooms.find((o) => o.name && insidePoints(room.outline, x((boundsOf(o.outline).x0 + boundsOf(o.outline).x1) / 2), y((boundsOf(o.outline).y0 + boundsOf(o.outline).y1) / 2)));
    return same ? { ...room, name: same.name, kind: same.kind } : room;
  });
  const roomsNew = second.rooms.map((o) => ({ ...o, outline: o.outline.map(([px, py]): Pt => [x(px), y(py)]) })).filter((o) => !first.rooms.some((m) => { const c = boundsOf(o.outline); const d = boundsOf(m.outline); return insidePoints(m.outline, (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2) || insidePoints(o.outline, (d.x0 + d.x1) / 2, (d.y0 + d.y1) / 2); }));
  const tables = fresh(first.tables, second.tables, "t");
  const keptTables = new Map(second.tables.map(move).filter((o) => !first.tables.some((m) => over(m, o))).map((o, i) => [o.id, `tb${i + 1}`]));
  const seats = [...first.seats, ...second.seats.filter((s) => s.table && keptTables.has(s.table)).map((s, i) => ({ ...s, id: `sb${i + 1}`, x: x(s.x), y: y(s.y), table: keptTables.get(s.table as string) as string }))];
  const wallsNew = second.walls
    .map((w) => ({ ...w, a: [x(w.a[0]), y(w.a[1])] as Pt, b: [x(w.b[0]), y(w.b[1])] as Pt }))
    .filter((w) => {
      const mid: Pt = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
      return !first.walls.some((m) => toEdge([m.a, m.b], mid[0], mid[1]) < Math.max(6, m.t));
    });
  const next: FloorModel = {
    ...first,
    rooms: [...rooms, ...roomsNew.map((o, i) => ({ ...o, id: `rb${i + 1}` }))],
    walls: [...first.walls, ...wallsNew.map((w, i) => ({ ...w, id: `wb${i + 1}` }))],
    columns: fresh(first.columns, second.columns, "c"),
    stairs: fresh(first.stairs, second.stairs, "st"),
    lifts: fresh(first.lifts, second.lifts, "l"),
    doors: [...first.doors, ...second.doors.map((d) => ({ ...d, x: x(d.x), y: y(d.y), w: r(d.w * Math.min(kx, ky)) })).filter((d) => !first.doors.some((m) => Math.hypot(m.x - d.x, m.y - d.y) < m.w)).map((d, i) => ({ ...d, id: `db${i + 1}` }))],
    tables,
    seats,
  };
  return { ...next, lanes: lanesOf(next) };
}
