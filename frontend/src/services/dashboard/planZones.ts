/**
 * The zones a floor plan draws in colours, and the boxes it draws for their readings, found in the pixels of
 * the plan (no outside service). Used by the reader of an uploaded design (designReader.ts).
 *
 * - A zone is a large part of the plan filled with one light colour (a pastel tint): its colour and its boundary
 *   (corner points). Parts of one colour that lie close together are one zone (a wall or a desk can cut a zone).
 * - A reading box is a white box on the plan with an icon or a word in it: a blue drop (or "Humidity", "RH", "%")
 *   is the zone's humidity, a red thermometer (or "Temp", "°C") its temperature. It belongs to the zone it stands on.
 *
 * Pure: pixels in, boxes and corner points (in the same pixels) out.
 */

export type RGB = [number, number, number];
export interface PxBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface PlanPixels {
  /** RGB bytes, row by row. */
  rgb: Buffer | Uint8Array;
  W: number;
  H: number;
  /** Pixels per unit of the design (the sizes below are in design units). */
  S: number;
}
export type ReadingKind = "temperature" | "humidity";
export interface PlanZone {
  color: RGB;
  box: PxBox;
  /** Its boundary, clockwise, in pixels. */
  outline: [number, number][];
}
export interface PlanSlot {
  kind: ReadingKind;
  box: PxBox;
  /** Where a value written in the box starts: after its icon or word, from the box's left side, in pixels. */
  textX: number;
  /** The zone it stands on (index in zones), or -1. */
  zone: number;
  /** The whole white box it is in: one box can hold a name and both readings. */
  card?: PxBox;
}
/** A word or line of text read on the plan, as the reader gives it. */
export interface PlanText {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  text: string;
}

/** The most pixels looked at; a larger plan is looked at every second (third…) pixel. */
const MAX_PIXELS = 5_000_000;
/** A part of the plan is a zone from this share of the plan up. */
const ZONE_MIN = 0.003;
/** A smaller part is one too when a line of its own colour is drawn around it: from the first share up with the line on two sides, from the second with it on three. */
const BORDERED_MIN = [0.0007, 0.0002];
/** Two neighbouring pixels are of one fill when no channel differs by more than this. */
const SAME_FILL = 3;
/** How much the shade of one zone's fill may change over the plan's grey parts. */
const SHADE = 10;

const sat = (c: RGB) => Math.max(...c) - Math.min(...c);
const far = (a: RGB, b: RGB) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
const gapOf = (a: PxBox, b: PxBox) => Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1), Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1));
const grow = (a: PxBox, b: PxBox): PxBox => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });

/** The hue of a colour, 0 to 360. */
function hueOf([r, g, b]: RGB): number {
  const top = Math.max(r, g, b);
  const d = top - Math.min(r, g, b) || 1;
  const h = top === r ? (g - b) / d : top === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** Is a point inside a boundary (even-odd rule)? */
export function insideOutline(outline: [number, number][], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i];
    const [xj, yj] = outline[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** How far a point is from a boundary: 0 inside it. */
export function distanceToOutline(outline: [number, number][], x: number, y: number): number {
  if (insideOutline(outline, x, y)) return 0;
  let best = Infinity;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[j];
    const [bx, by] = outline[i];
    const dx = bx - ax;
    const dy = by - ay;
    const t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0;
    best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return best;
}

/** The plan's pixels in a region, every k-th pixel, as a grid of its own. */
function sample(px: PlanPixels, region: PxBox) {
  const x0 = Math.max(0, Math.floor(region.x0));
  const y0 = Math.max(0, Math.floor(region.y0));
  const x1 = Math.min(px.W, Math.ceil(region.x1));
  const y1 = Math.min(px.H, Math.ceil(region.y1));
  const k = Math.max(1, Math.ceil(Math.sqrt(((x1 - x0) * (y1 - y0)) / MAX_PIXELS)));
  const W = Math.max(0, Math.floor((x1 - x0) / k));
  const H = Math.max(0, Math.floor((y1 - y0) / k));
  const rgb = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const from = ((y0 + y * k) * px.W + x0 + x * k) * 3;
      const to = (y * W + x) * 3;
      rgb[to] = px.rgb[from];
      rgb[to + 1] = px.rgb[from + 1];
      rgb[to + 2] = px.rgb[from + 2];
    }
  // From a point of this grid back to the plan's pixels.
  const back = (x: number, y: number): [number, number] => [x0 + x * k, y0 + y * k];
  return { rgb, W, H, k, back, S: px.S / k };
}

/**
 * Finds the zones and the reading boxes of the plan in `region` (pixels of `px`). `texts` are the words read on
 * the plan: a box with no icon is a reading box when a word in it names a reading.
 */
export function findPlanZones(px: PlanPixels, region: PxBox, texts: PlanText[] = []): { zones: PlanZone[]; slots: PlanSlot[] } {
  const g = sample(px, region);
  const { rgb, W, H, S } = g;
  const N = W * H;
  if (N < 100) return { zones: [], slots: [] };
  const color = (i: number): RGB => [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]];

  /* Fills: light, tinted pixels joined to their neighbours of the same colour. */
  const tinted = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const c = color(i);
    tinted[i] = Math.max(...c) >= 200 && Math.min(...c) >= 150 && sat(c) >= 8 ? 1 : 0;
  }
  const parent = new Int32Array(N).fill(-1);
  const find = (a: number) => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  const join = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  const same = (i: number, j: number) => Math.abs(rgb[i * 3] - rgb[j * 3]) <= SAME_FILL && Math.abs(rgb[i * 3 + 1] - rgb[j * 3 + 1]) <= SAME_FILL && Math.abs(rgb[i * 3 + 2] - rgb[j * 3 + 2]) <= SAME_FILL;
  for (let i = 0; i < N; i++) {
    if (!tinted[i]) continue;
    parent[i] = i;
    if (i % W > 0 && tinted[i - 1] && same(i, i - 1)) join(i, i - 1);
    if (i >= W && tinted[i - W] && same(i, i - W)) join(i, i - W);
  }
  interface Piece extends PxBox {
    roots: number[];
    n: number;
    sum: [number, number, number];
    color: RGB;
  }
  const byRoot = new Map<number, Piece>();
  for (let i = 0; i < N; i++) {
    if (!tinted[i]) continue;
    const root = find(i);
    const x = i % W;
    const y = (i / W) | 0;
    let p = byRoot.get(root);
    if (!p) byRoot.set(root, (p = { roots: [root], n: 0, sum: [0, 0, 0], color: [0, 0, 0], x0: x, y0: y, x1: x, y1: y }));
    p.n++;
    p.sum[0] += rgb[i * 3];
    p.sum[1] += rgb[i * 3 + 1];
    p.sum[2] += rgb[i * 3 + 2];
    if (x < p.x0) p.x0 = x;
    if (x > p.x1) p.x1 = x;
    if (y < p.y0) p.y0 = y;
    if (y > p.y1) p.y1 = y;
  }
  const pieces = [...byRoot.values()].filter((p) => p.n >= N * 0.0002);
  for (const p of pieces) p.color = p.sum.map((v) => v / p.n) as RGB;

  // A zone: a large fill, with the fills of its colour close to it.
  const reach = Math.max(W, H);
  const groups: Piece[] = [];
  for (const p of pieces.filter((q) => q.n >= N * ZONE_MIN).sort((a, b) => b.n - a.n)) {
    const z = groups.find((o) => far(o.color, p.color) <= SAME_FILL && gapOf(o, p) <= reach * 0.03);
    if (z) Object.assign(z, grow(z, p), { roots: [...z.roots, ...p.roots], n: z.n + p.n });
    else groups.push({ ...p, roots: [...p.roots] });
  }
  const rest: Piece[] = [];
  for (const p of pieces.filter((q) => q.n < N * ZONE_MIN).sort((a, b) => b.n - a.n)) {
    const z = groups.find((o) => far(o.color, p.color) <= SAME_FILL && gapOf(o, p) <= reach * 0.01);
    if (z) Object.assign(z, grow(z, p), { roots: [...z.roots, ...p.roots], n: z.n + p.n });
    else rest.push(p);
  }
  // A small room can be a zone, and the box of a zone's readings can hide most of it: a smaller fill is a zone when
  // the plan draws a line of the fill's own colour around it.
  const small: Piece[] = [];
  for (const p of rest) {
    const z = small.find((o) => far(o.color, p.color) <= SAME_FILL && gapOf(o, p) <= reach * 0.03);
    if (z) Object.assign(z, grow(z, p), { roots: [...z.roots, ...p.roots], n: z.n + p.n });
    else small.push({ ...p, roots: [...p.roots] });
  }
  const ring = Math.max(3, Math.round(4 * S));
  const lineOf = (z: Piece) => {
    const hue = hueOf(z.color);
    return (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      const c = color(y * W + x);
      return sat(c) >= 90 && Math.abs(((hueOf(c) - hue + 540) % 360) - 180) <= 25;
    };
  };
  /** On how many sides of the box a line in the fill's colour runs along most of the side. */
  const borders = (z: Piece) => {
    const lined = lineOf(z);
    const along = (from: number, to: number, hit: (at: number, off: number) => boolean) => {
      let n = 0;
      for (let at = from; at <= to; at++) {
        for (let off = -ring; off <= ring; off++)
          if (hit(at, off)) {
            n++;
            break;
          }
      }
      return n >= (to - from + 1) * 0.6;
    };
    return [along(z.x0, z.x1, (x, o) => lined(x, z.y0 + o)), along(z.x0, z.x1, (x, o) => lined(x, z.y1 + o)), along(z.y0, z.y1, (y, o) => lined(z.x0 + o, y)), along(z.y0, z.y1, (y, o) => lined(z.x1 + o, y))].filter(Boolean).length;
  };
  const fullSize = (z: Piece) => Math.min(z.x1 - z.x0, z.y1 - z.y0) >= 16 * S;
  const whole = new Set<Piece>();
  for (const z of small) {
    if (z.n < N * BORDERED_MIN[1] || !fullSize(z)) continue;
    const sides = borders(z);
    if (sides < 2 || (sides < 3 && z.n < N * BORDERED_MIN[0])) continue;
    if (sides >= 3) whole.add(z);
    groups.push(z);
  }
  // The floor's own fill is not a zone: one tint over most of the plan, or the one tint of every room (zones are
  // told apart by their colours).
  const floorFill = groups.length > 0 && (groups.some((z) => z.n >= N * 0.5) || (groups.length > 1 && groups.every((z) => far(z.color, groups[0].color) <= SAME_FILL)));
  if (floorFill) groups.length = 0;

  /* Reading boxes: white boxes, nearly solid, of a tile's size, with an icon or a word of a reading in them. */
  const white = new Uint8Array(N);
  for (let i = 0; i < N; i++) white[i] = Math.min(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]) >= 247 ? 1 : 0;
  const seen = new Uint8Array(N);
  const slots: (PlanSlot & { g: PxBox })[] = [];
  const stack: number[] = [];
  for (let i = 0; i < N; i++) {
    if (!white[i] || seen[i]) continue;
    const b = { x0: i % W, y0: (i / W) | 0, x1: i % W, y1: (i / W) | 0 };
    let n = 0;
    seen[i] = 1;
    stack.push(i);
    while (stack.length) {
      const a = stack.pop() as number;
      n++;
      const x = a % W;
      const y = (a / W) | 0;
      if (x < b.x0) b.x0 = x;
      if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y;
      if (y > b.y1) b.y1 = y;
      for (const j of [x > 0 ? a - 1 : -1, x < W - 1 ? a + 1 : -1, y > 0 ? a - W : -1, y < H - 1 ? a + W : -1])
        if (j >= 0 && white[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
    }
    const w = b.x1 - b.x0 + 1;
    const h = b.y1 - b.y0 + 1;
    if (w < 30 * S || h < 12 * S || w > W * 0.3 || h > H * 0.25 || w / h < 1.2 || w / h > 12 || n / (w * h) < 0.7) continue;
    // What is drawn in it: a blue icon, a red icon, and where the drawing ends.
    let blue = 0;
    let red = 0;
    let inkRight = -1;
    // The coloured drawing row by row: a card can hold a name and both icons, one below the other.
    interface Band extends PxBox {
      blue: number;
      red: number;
    }
    const bands: Band[] = [];
    for (let y = b.y0; y <= b.y1; y++)
      for (let x = b.x0; x <= b.x1; x++) {
        const j = y * W + x;
        if (white[j]) continue;
        const c = color(j);
        const isBlue = c[2] - c[0] >= 50 && c[2] >= 140;
        if (!isBlue && !(c[0] - c[2] >= 50 && c[0] - c[1] >= 50)) continue;
        if (isBlue) blue++;
        else red++;
        if (x > inkRight) inkRight = x;
        let band = bands[bands.length - 1];
        if (!band || y > band.y1 + 2 * S) bands.push((band = { x0: x, y0: y, x1: x, y1: y, blue: 0, red: 0 }));
        band.x0 = Math.min(band.x0, x);
        band.x1 = Math.max(band.x1, x);
        band.y1 = y;
        if (isBlue) band.blue++;
        else band.red++;
      }
    const [bx0, by0] = g.back(b.x0, b.y0);
    const [bx1, by1] = g.back(b.x1 + 1, b.y1 + 1);
    const box = { x0: bx0, y0: by0, x1: bx1, y1: by1 };
    // A card with both icons has a place for each reading: the row of its icon.
    const icons = bands.filter((v) => v.y1 - v.y0 >= 5 * S && v.x1 - v.x0 <= 1.6 * (v.y1 - v.y0));
    const wet = icons.find((v) => v.blue >= 4 * v.red);
    const warm = icons.find((v) => v.red >= 4 * v.blue);
    if (wet && warm) {
      const middle = (v: Band) => (v.y0 + v.y1) / 2;
      const half = Math.min(Math.abs(middle(wet) - middle(warm)) / 2, b.y1 - Math.max(middle(wet), middle(warm)), 14 * S);
      for (const [kind, v] of [["humidity", wet], ["temperature", warm]] as const) {
        const [rx0, ry0] = g.back(v.x0 - 3 * S > b.x0 ? Math.round(v.x0 - 3 * S) : b.x0, Math.round(middle(v) - half));
        const [rx1, ry1] = g.back(b.x1 + 1, Math.round(middle(v) + half));
        slots.push({ kind, box: { x0: rx0, y0: ry0, x1: rx1, y1: ry1 }, textX: Math.min(rx1 - rx0 - 10 * px.S, g.back(v.x1 + 1, 0)[0] - rx0 + 8 * px.S), zone: -1, g: b });
      }
      continue;
    }
    const icon = blue + red >= 6 * S * S ? (blue >= red * 2 ? "humidity" : red >= blue * 2 ? "temperature" : null) : null;
    const words = texts.filter((t) => (t.x0 + t.x1) / 2 >= box.x0 && (t.x0 + t.x1) / 2 <= box.x1 && (t.y0 + t.y1) / 2 >= box.y0 && (t.y0 + t.y1) / 2 <= box.y1);
    const said = words.map((t) => t.text).join(" ");
    const word: ReadingKind | null = /\b(temp|temperature)\b|°\s*c/i.test(said) ? "temperature" : /\b(hum|humidity|rh)\b|%/i.test(said) ? "humidity" : null;
    const kind = icon ?? word;
    if (!kind) continue;
    const after = icon ? g.back(inkRight + 1, 0)[0] : Math.max(...words.map((t) => t.x1));
    slots.push({ kind, box, textX: Math.min(box.x1 - box.x0 - 10 * px.S, Math.max(6 * px.S, after - box.x0 + 8 * px.S)), zone: -1, g: b });
  }

  // A box can cover one end of the zone: its top and bottom lines show how wide it is, its side lines how high. The box's own edge,
  // often in the zone's colour too, is not one of them.
  const follow = (z: Piece) => {
    const inLine = lineOf(z);
    const atEdge = (x: number, y: number) => slots.some(({ g: c }) => x >= c.x0 - ring && x <= c.x1 + ring && y >= c.y0 - ring && y <= c.y1 + ring);
    const lined = (x: number, y: number) => inLine(x, y) && !atEdge(x, y);
    const gap = Math.max(2, Math.round(2 * S));
    const run = (from: number, step: 1 | -1, hit: (at: number) => boolean) => {
      let end = from;
      for (let at = from; Math.abs(at - end) <= gap; at += step) if (hit(at)) end = at;
      return end;
    };
    const near = (hit: (off: number) => boolean) => {
      for (let off = -ring; off <= ring; off++) if (hit(off)) return true;
      return false;
    };
    const level = (y: number) => (x: number) => near((o) => lined(x, y + o));
    const upright = (x: number) => (y: number) => near((o) => lined(x + o, y));
    const { x0, y0, x1, y1 } = z;
    z.x0 = Math.min(run(x0, -1, level(y0)), run(x0, -1, level(y1)));
    z.x1 = Math.max(run(x1, 1, level(y0)), run(x1, 1, level(y1)));
    z.y0 = Math.min(run(y0, -1, upright(x0)), run(y0, -1, upright(x1)));
    z.y1 = Math.max(run(y1, 1, upright(x0)), run(y1, 1, upright(x1)));
  };
  // Parts of a zone cut off by its box can have a shade of their own: inside the zone's lines they are the zone's.
  const taken = new Set(groups.flatMap((z) => z.roots));
  for (const z of groups) {
    if (!whole.has(z) && borders(z) < 2) continue;
    follow(z);
    for (const p of rest) if (!taken.has(p.roots[0]) && far(p.color, z.color) <= SHADE && p.x0 >= z.x0 && p.x1 <= z.x1 && p.y0 >= z.y0 && p.y1 <= z.y1) {
      z.roots.push(...p.roots);
      taken.add(p.roots[0]);
    }
  }
  const groupOf = new Map<number, number>();
  groups.forEach((z, k) => z.roots.forEach((r) => groupOf.set(r, k)));
  const owner = new Int16Array(N).fill(-1);
  for (let i = 0; i < N; i++) if (tinted[i]) owner[i] = groupOf.get(find(i)) ?? -1;
  // A small zone with its line around it is all that lies inside the line.
  groups.forEach((z, k) => {
    if (!whole.has(z)) return;
    for (let y = z.y0; y <= z.y1; y++) for (let x = z.x0; x <= z.x1; x++) if (owner[y * W + x] < 0) owner[y * W + x] = k;
  });

  /* A reading box belongs to the zone it stands on (the fill just around it), and is a part of that zone. */
  for (const s of slots) {
    const votes = new Map<number, number>();
    const m = Math.max(2, Math.round(3 * S));
    for (let y = s.g.y0 - m; y <= s.g.y1 + m; y++)
      for (let x = s.g.x0 - m; x <= s.g.x1 + m; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H || (x >= s.g.x0 && x <= s.g.x1 && y >= s.g.y0 && y <= s.g.y1)) continue;
        const k = owner[y * W + x];
        if (k >= 0) votes.set(k, (votes.get(k) ?? 0) + 1);
      }
    const [best] = [...votes.entries()].sort((a, b) => b[1] - a[1]);
    if (best) {
      s.zone = best[0];
      // The part of the box over the zone; a box that reaches out of its zone does not make the zone larger.
      const z = groups[best[0]];
      for (let y = Math.max(s.g.y0, z.y0); y <= Math.min(s.g.y1, z.y1); y++) for (let x = Math.max(s.g.x0, z.x0); x <= Math.min(s.g.x1, z.x1); x++) owner[y * W + x] = best[0];
    }
  }

  /* Each zone's boundary: its part of the plan on a coarse grid, holes filled, smoothed, its outer edge traced. */
  const C = Math.max(3, Math.round(Math.max(W, H) / 250));
  const GW = Math.ceil(W / C);
  const GH = Math.ceil(H / C);
  const zones: PlanZone[] = [];
  groups.forEach((z, k) => {
    const count = new Uint16Array(GW * GH);
    for (let y = z.y0; y <= z.y1; y++) for (let x = z.x0; x <= z.x1; x++) if (owner[y * W + x] === k) count[((y / C) | 0) * GW + ((x / C) | 0)]++;
    let cells: Uint8Array = new Uint8Array(GW * GH);
    for (let i = 0; i < cells.length; i++) cells[i] = count[i] >= C * C * 0.3 ? 1 : 0;
    // Closing (bridges walls and desks drawn in the zone), then opening (drops thin spurs).
    for (const step of [true, true, false, false, false, true]) cells = morph(cells, GW, GH, step);
    fillHoles(cells, GW, GH);
    const outline = trace(largestPart(cells, GW, GH), GW, GH);
    if (outline.length < 4) return;
    const points = outline.map(([gx, gy]) => g.back(Math.min(W, gx * C), Math.min(H, gy * C)));
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    zones.push({ color: z.color.map((v) => Math.round(v)) as RGB, box: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, outline: points });
    for (const s of slots) if (s.zone === k) s.zone = zones.length - 1;
  });
  // A box whose zone gave no boundary stands on no zone.
  for (const s of slots) if (s.zone >= zones.length) s.zone = -1;
  const card = (b: PxBox): PxBox => {
    const [cx0, cy0] = g.back(b.x0, b.y0);
    const [cx1, cy1] = g.back(b.x1 + 1, b.y1 + 1);
    return { x0: cx0, y0: cy0, x1: cx1, y1: cy1 };
  };
  return { zones, slots: slots.map(({ kind, box, textX, zone, g: whole }) => ({ kind, box, textX, zone, card: card(whole) })) };
}

/** Grows (true) or shrinks (false) a grid of cells by one cell. */
export function morph(src: Uint8Array, GW: number, GH: number, growing: boolean): Uint8Array {
  const out = new Uint8Array(src.length);
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      let any = 0;
      let all = 1;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = gx + dx;
          const yy = gy + dy;
          const v = yy >= 0 && yy < GH && xx >= 0 && xx < GW ? src[yy * GW + xx] : 0;
          any |= v;
          all &= v;
        }
      out[gy * GW + gx] = growing ? any : all;
    }
  return out;
}

/** Cells the outside of the grid cannot reach are in. */
export function fillHoles(cells: Uint8Array, GW: number, GH: number) {
  const outside = new Uint8Array(cells.length);
  const queue: number[] = [];
  const reach = (i: number) => {
    if (!cells[i] && !outside[i]) {
      outside[i] = 1;
      queue.push(i);
    }
  };
  for (let gx = 0; gx < GW; gx++) {
    reach(gx);
    reach((GH - 1) * GW + gx);
  }
  for (let gy = 0; gy < GH; gy++) {
    reach(gy * GW);
    reach(gy * GW + GW - 1);
  }
  while (queue.length) {
    const i = queue.pop() as number;
    const gx = i % GW;
    const gy = (i / GW) | 0;
    if (gx > 0) reach(i - 1);
    if (gx < GW - 1) reach(i + 1);
    if (gy > 0) reach(i - GW);
    if (gy < GH - 1) reach(i + GW);
  }
  for (let i = 0; i < cells.length; i++) if (!outside[i]) cells[i] = 1;
}

/** The largest connected part of the cells that are in. */
export function largestPart(cells: Uint8Array, GW: number, GH: number): Uint8Array {
  const label = new Int32Array(cells.length).fill(-1);
  let best = -1;
  let bestN = 0;
  let next = 0;
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i] || label[i] >= 0) continue;
    let n = 0;
    const stack = [i];
    label[i] = next;
    while (stack.length) {
      const a = stack.pop() as number;
      n++;
      const gx = a % GW;
      const gy = (a / GW) | 0;
      for (const j of [gx > 0 ? a - 1 : -1, gx < GW - 1 ? a + 1 : -1, gy > 0 ? a - GW : -1, gy < GH - 1 ? a + GW : -1])
        if (j >= 0 && cells[j] && label[j] < 0) {
          label[j] = next;
          stack.push(j);
        }
    }
    if (n > bestN) {
      bestN = n;
      best = next;
    }
    next++;
  }
  const out = new Uint8Array(cells.length);
  for (let i = 0; i < cells.length; i++) out[i] = label[i] === best && best >= 0 ? 1 : 0;
  return out;
}

/** The outer edge of a part of the grid, clockwise, as its corners (grid points). */
export function trace(cells: Uint8Array, GW: number, GH: number): [number, number][] {
  const inn = (gx: number, gy: number) => gx >= 0 && gy >= 0 && gx < GW && gy < GH && cells[gy * GW + gx] === 1;
  const key = (x: number, y: number) => y * (GW + 1) + x;
  const next = new Map<number, [number, number]>();
  let start: [number, number] | null = null;
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      if (!inn(gx, gy)) continue;
      if (!inn(gx, gy - 1)) {
        next.set(key(gx, gy), [gx + 1, gy]);
        if (!start) start = [gx, gy];
      }
      if (!inn(gx + 1, gy)) next.set(key(gx + 1, gy), [gx + 1, gy + 1]);
      if (!inn(gx, gy + 1)) next.set(key(gx + 1, gy + 1), [gx, gy + 1]);
      if (!inn(gx - 1, gy)) next.set(key(gx, gy + 1), [gx, gy]);
    }
  if (!start) return [];
  const loop: [number, number][] = [];
  const visited = new Set<number>();
  let at: [number, number] | undefined = start;
  while (at && !visited.has(key(at[0], at[1]))) {
    visited.add(key(at[0], at[1]));
    loop.push(at);
    at = next.get(key(at[0], at[1]));
  }
  // Corners only: a point between two in a straight line is left out.
  return loop.filter((p, i) => {
    const a = loop[(i - 1 + loop.length) % loop.length];
    const b = loop[(i + 1) % loop.length];
    return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
  });
}
