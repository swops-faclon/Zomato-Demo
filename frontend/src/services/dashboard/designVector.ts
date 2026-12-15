/**
 * The shapes of an SVG picture: every box, line, drawing and text with its exact place and colours. Used by the reader
 * of an uploaded design (designReader.ts): a design exported as SVG says where its cards, tiles, table lines and zones
 * are, so nothing of that is guessed from pixels. Pure: no file, no network; the text of the SVG in, shapes out.
 *
 * All places are in the picture's own units (its width and height), whatever transforms and view box the file uses.
 * What a clip path or a mask hides is cut off by its box.
 */

export type Point = [number, number];
export interface VBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** A colour a shape is painted in. `color` is null for a gradient, a picture or a name this reader does not know. */
export interface VPaint {
  color: [number, number, number] | null;
  alpha: number;
  kind: "solid" | "gradient" | "picture";
}
export interface VShape {
  tag: "rect" | "ellipse" | "path" | "image" | "text";
  /** What is painted, clipped. */
  box: VBox;
  fill: VPaint | null;
  stroke: (VPaint & { width: number }) | null;
  /** A rectangle, with or without round corners (radius); not a circle. */
  rectangle: boolean;
  radius: number;
  /** One closed boundary of straight lines (a zone, a room), as its corners. */
  outline: Point[] | null;
  /** How many separate parts the path has, and how many of its lines are curves (letters have many). */
  parts: number;
  curves: number;
  /** A text element: its words. */
  text?: string;
  /** The size of a text element's letters, and its weight. */
  size?: number;
  weight?: number;
  /** SVG that draws this shape alone, in the picture's units; null when it needs a gradient, a picture or a font. */
  markup: string | null;
}
export interface VectorPicture {
  w: number;
  h: number;
  shapes: VShape[];
}

/* ---------- the elements ---------- */

interface El {
  tag: string;
  at: Record<string, string>;
  kids: El[];
  text: string;
}

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,5});/gi, (all, e: string) => (e[0] === "#" ? String.fromCodePoint(Math.min(0x10ffff, e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))) : (ENTITY[e.toLowerCase()] ?? all)));

/** The elements of an XML text, read from start to end once. Null when it is not well formed enough to use. */
function elements(xml: string): El | null {
  const root: El = { tag: "", at: {}, kids: [], text: "" };
  const open: El[] = [root];
  let i = 0;
  const skipTo = (mark: string, from: number) => {
    const end = xml.indexOf(mark, from);
    return end < 0 ? xml.length : end + mark.length;
  };
  while (i < xml.length) {
    const lt = xml.indexOf("<", i);
    const here = open[open.length - 1];
    if (lt < 0) break;
    if (lt > i) here.text += decode(xml.slice(i, lt));
    if (xml.startsWith("<!--", lt)) i = skipTo("-->", lt);
    else if (xml.startsWith("<![CDATA[", lt)) {
      i = skipTo("]]>", lt);
      here.text += xml.slice(lt + 9, i - 3);
    } else if (xml[lt + 1] === "?") i = skipTo("?>", lt);
    else if (xml[lt + 1] === "!") i = skipTo(">", lt);
    else if (xml[lt + 1] === "/") {
      i = skipTo(">", lt);
      if (open.length > 1) open.pop();
    } else {
      let p = lt + 1;
      while (p < xml.length && !/[\s/>]/.test(xml[p])) p++;
      const el: El = { tag: xml.slice(lt + 1, p).replace(/^svg:/, ""), at: {}, kids: [], text: "" };
      for (;;) {
        while (p < xml.length && /\s/.test(xml[p])) p++;
        if (p >= xml.length) return null;
        if (xml[p] === ">" || xml[p] === "/") break;
        const eq = xml.indexOf("=", p);
        if (eq < 0) return null;
        const name = xml.slice(p, eq).trim();
        let q = eq + 1;
        while (q < xml.length && /\s/.test(xml[q])) q++;
        const quote = xml[q];
        const end = quote === '"' || quote === "'" ? xml.indexOf(quote, q + 1) : -1;
        if (end < 0 || name.length > 80) return null;
        el.at[name] = decode(xml.slice(q + 1, end));
        p = end + 1;
      }
      here.kids.push(el);
      const closed = xml[p] === "/";
      i = skipTo(">", p);
      if (!closed) open.push(el);
      if (open.length > 400) return null;
    }
  }
  return root.kids.find((k) => k.tag === "svg") ?? null;
}

/* ---------- places ---------- */

/** a b c d e f, as SVG writes it: x' = a·x + c·y + e, y' = b·x + d·y + f. */
type Matrix = [number, number, number, number, number, number];
const ID: Matrix = [1, 0, 0, 1, 0, 0];
const times = (m: Matrix, n: Matrix): Matrix => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const put = (m: Matrix, [x, y]: Point): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
const numbers = (s: string | undefined) => (s?.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) ?? []).map(Number);

function transformOf(text: string | undefined): Matrix {
  let m = ID;
  for (const [, name, inner] of (text ?? "").matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const n = numbers(inner);
    const rad = ((n[0] ?? 0) * Math.PI) / 180;
    const step: Matrix | null =
      name === "matrix" && n.length === 6 ? (n as Matrix)
      : name === "translate" ? [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0]
      : name === "scale" ? [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0]
      : name === "rotate" ? times(times([1, 0, 0, 1, n[1] ?? 0, n[2] ?? 0], [Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad), 0, 0]), [1, 0, 0, 1, -(n[1] ?? 0), -(n[2] ?? 0)])
      : name === "skewX" ? [1, 0, Math.tan(rad), 1, 0, 0]
      : name === "skewY" ? [1, Math.tan(rad), 0, 1, 0, 0]
      : null;
    if (step) m = times(m, step);
  }
  return m;
}

const boxOf = (points: Point[]): VBox => {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const [x, y] of points) {
    if (x < b.x0) b.x0 = x;
    if (x > b.x1) b.x1 = x;
    if (y < b.y0) b.y0 = y;
    if (y > b.y1) b.y1 = y;
  }
  return b;
};
const cut = (a: VBox, b: VBox | null): VBox => (b ? { x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) } : a);

interface Sub {
  points: Point[];
  closed: boolean;
  curved: boolean;
  curves: number;
}

/** The parts of a path, with its curves as short straight lines. */
function pathParts(d: string): Sub[] {
  const tokens = d.match(/[a-z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) ?? [];
  const subs: Sub[] = [];
  let i = 0;
  let cmd = "";
  let at: Point = [0, 0];
  let start: Point = [0, 0];
  let last: Point | null = null; // the control point a smooth curve goes on from
  let sub: Sub | null = null;
  const num = () => Number(tokens[i++]);
  const more = () => i < tokens.length && !/^[a-z]$/i.test(tokens[i]);
  const into = () => {
    if (!sub) subs.push((sub = { points: [at], closed: false, curved: false, curves: 0 }));
    return sub;
  };
  const line = (p: Point) => {
    into().points.push(p);
    at = p;
    last = null;
  };
  const curve = (c: Point[], to: Point) => {
    const s = into();
    const from = at;
    for (let k = 1; k <= 8; k++) {
      const t = k / 8;
      const u = 1 - t;
      s.points.push(c.length === 2 ? [u * u * u * from[0] + 3 * u * u * t * c[0][0] + 3 * u * t * t * c[1][0] + t * t * t * to[0], u * u * u * from[1] + 3 * u * u * t * c[0][1] + 3 * u * t * t * c[1][1] + t * t * t * to[1]] : [u * u * from[0] + 2 * u * t * c[0][0] + t * t * to[0], u * u * from[1] + 2 * u * t * c[0][1] + t * t * to[1]]);
    }
    s.curved = true;
    s.curves++;
    at = to;
    last = c[c.length - 1];
  };
  const arc = (rx: number, ry: number, turn: number, large: number, sweep: number, to: Point) => {
    const s = into();
    const phi = (turn * Math.PI) / 180;
    const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
    const [dx, dy] = [(at[0] - to[0]) / 2, (at[1] - to[1]) / 2];
    const [px, py] = [cos * dx + sin * dy, -sin * dx + cos * dy];
    let [a, b] = [Math.abs(rx), Math.abs(ry)];
    if (!a || !b) return line(to);
    const over = (px * px) / (a * a) + (py * py) / (b * b);
    if (over > 1) [a, b] = [a * Math.sqrt(over), b * Math.sqrt(over)];
    const q = Math.max(0, (a * a * b * b - a * a * py * py - b * b * px * px) / (a * a * py * py + b * b * px * px || 1));
    const f = (large === sweep ? -1 : 1) * Math.sqrt(q);
    const [cx, cy] = [(f * a * py) / b, (-f * b * px) / a];
    const [mx, my] = [cos * cx - sin * cy + (at[0] + to[0]) / 2, sin * cx + cos * cy + (at[1] + to[1]) / 2];
    const t0 = Math.atan2((py - cy) / b, (px - cx) / a);
    let dt = Math.atan2((-py - cy) / b, (-px - cx) / a) - t0;
    if (sweep && dt < 0) dt += 2 * Math.PI;
    if (!sweep && dt > 0) dt -= 2 * Math.PI;
    for (let k = 1; k <= 8; k++) {
      const t = t0 + (dt * k) / 8;
      s.points.push([mx + a * Math.cos(t) * cos - b * Math.sin(t) * sin, my + a * Math.cos(t) * sin + b * Math.sin(t) * cos]);
    }
    s.curved = true;
    s.curves++;
    at = to;
    last = null;
  };
  while (i < tokens.length) {
    if (/^[a-z]$/i.test(tokens[i])) cmd = tokens[i++];
    else if (!cmd) break;
    const rel = cmd === cmd.toLowerCase();
    const p = (): Point => {
      const [x, y] = [num(), num()];
      return rel ? [at[0] + x, at[1] + y] : [x, y];
    };
    const C = cmd.toUpperCase();
    if (C === "Z") {
      if (sub) (sub as Sub).closed = true;
      at = start;
      sub = null;
      last = null;
      cmd = "";
      continue;
    }
    if (!more()) {
      cmd = "";
      continue;
    }
    if (C === "M") {
      at = p();
      start = at;
      sub = null;
      last = null;
      cmd = rel ? "l" : "L"; // what follows a move is a line
    } else if (C === "L") line(p());
    else if (C === "H") line([rel ? at[0] + num() : num(), at[1]]);
    else if (C === "V") line([at[0], rel ? at[1] + num() : num()]);
    else if (C === "C") {
      const c: Point[] = [p(), p()];
      curve(c, p());
    } else if (C === "S") {
      const c1: Point = last ? [2 * at[0] - last[0], 2 * at[1] - last[1]] : at;
      const c2 = p();
      curve([c1, c2], p());
    } else if (C === "Q") {
      const c = p();
      curve([c], p());
    } else if (C === "T") {
      const c: Point = last ? [2 * at[0] - last[0], 2 * at[1] - last[1]] : at;
      curve([c], p());
    } else if (C === "A") {
      const [rx, ry, turn, large, sweep] = [num(), num(), num(), num(), num()];
      arc(rx, ry, turn, large, sweep, p());
    } else break;
    if (!Number.isFinite(at[0]) || !Number.isFinite(at[1])) break;
  }
  return subs.filter((s) => s.points.length > 1);
}

/** The area inside a closed line of points. */
export function areaOf(points: Point[]): number {
  let sum = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) sum += points[j][0] * points[i][1] - points[i][0] * points[j][1];
  return Math.abs(sum) / 2;
}

/** A boundary with the points between two corners of a straight line left out. */
function corners(points: Point[]): Point[] {
  const list = points.filter((p, i) => i === 0 || Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) > 0.05);
  if (list.length > 1 && Math.hypot(list[0][0] - list[list.length - 1][0], list[0][1] - list[list.length - 1][1]) <= 0.05) list.pop();
  return list.filter((p, i) => {
    const a = list[(i - 1 + list.length) % list.length];
    const b = list[(i + 1) % list.length];
    return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 0.05 * Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
}

/* ---------- colours ---------- */

const NAMED: Record<string, [number, number, number]> = { white: [255, 255, 255], black: [0, 0, 0], red: [255, 0, 0], green: [0, 128, 0], lime: [0, 255, 0], blue: [0, 0, 255], yellow: [255, 255, 0], orange: [255, 165, 0], gray: [128, 128, 128], grey: [128, 128, 128], silver: [192, 192, 192], navy: [0, 0, 128], purple: [128, 0, 128], teal: [0, 128, 128], maroon: [128, 0, 0], lightgray: [211, 211, 211], lightgrey: [211, 211, 211], whitesmoke: [245, 245, 245] };

function paintOf(value: string | undefined, alpha: number, ids: Map<string, El>): VPaint | null {
  const v = (value ?? "").trim().toLowerCase();
  if (!v || v === "none" || v === "transparent" || alpha <= 0.01) return null;
  const link = /^url\(\s*["']?#([^"')]+)["']?\s*\)/i.exec((value ?? "").trim());
  if (link) return { color: null, alpha, kind: ids.get(link[1])?.tag === "pattern" ? "picture" : "gradient" };
  if (v[0] === "#") {
    const h = v.length <= 5 ? [...v.slice(1)].map((c) => c + c).join("") : v.slice(1);
    const n = [0, 2, 4, 6].map((i) => parseInt(h.slice(i, i + 2), 16));
    if (n.slice(0, 3).some(Number.isNaN)) return { color: null, alpha, kind: "solid" };
    return { color: [n[0], n[1], n[2]], alpha: alpha * (Number.isNaN(n[3]) ? 1 : n[3] / 255), kind: "solid" };
  }
  if (v.startsWith("rgb")) {
    const n = numbers(v);
    const k = v.includes("%") ? 2.55 : 1;
    if (n.length >= 3) return { color: [n[0] * k, n[1] * k, n[2] * k], alpha: alpha * (n[3] ?? 1), kind: "solid" };
  }
  return { color: v === "currentcolor" ? [0, 0, 0] : (NAMED[v] ?? null), alpha, kind: "solid" };
}

/** The style an element hands down to what is in it. */
interface Style {
  fill: string;
  stroke: string;
  "stroke-width": string;
  "fill-opacity": string;
  "stroke-opacity": string;
  "stroke-linecap": string;
  "stroke-linejoin": string;
  "fill-rule": string;
  "font-size": string;
  "font-weight": string;
  "text-anchor": string;
  visibility: string;
}
const START: Style = { fill: "black", stroke: "none", "stroke-width": "1", "fill-opacity": "1", "stroke-opacity": "1", "stroke-linecap": "butt", "stroke-linejoin": "miter", "fill-rule": "nonzero", "font-size": "16", "font-weight": "400", "text-anchor": "start", visibility: "visible" };
const STYLE_KEYS = Object.keys(START) as (keyof Style)[];
const declarations = (css: string) => Object.fromEntries(css.split(";").flatMap((d) => { const k = d.indexOf(":"); return k > 0 ? [[d.slice(0, k).trim().toLowerCase(), d.slice(k + 1).replace(/!important/i, "").trim()]] : []; }));

/** The rules of the file's style sheets that name one class, id or element. */
function sheet(root: El): { of: string; css: Record<string, string> }[] {
  const out: { of: string; css: Record<string, string> }[] = [];
  const walk = (el: El) => {
    if (el.tag === "style") for (const [, names, body] of el.text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const n of names.split(",")) out.push({ of: n.trim(), css: declarations(body) });
    el.kids.forEach(walk);
  };
  walk(root);
  return out.filter((r) => /^[.#]?[\w-]+$/.test(r.of));
}

/* ---------- the picture ---------- */

/** What is never painted where it is written. */
const HIDDEN = new Set(["defs", "clipPath", "mask", "pattern", "symbol", "marker", "filter", "linearGradient", "radialGradient", "style", "title", "desc", "metadata", "script"]);
const SHAPES = new Set(["rect", "circle", "ellipse", "line", "polyline", "polygon", "path", "image", "text"]);
const SHAPE_MAX = 60_000;
const px = (v: string | undefined, whole: number): number | null => {
  const n = numbers(v)[0];
  return n === undefined ? null : /%\s*$/.test(v as string) ? (n / 100) * whole : n;
};
const r2 = (n: number) => Math.round(n * 100) / 100;

/** The shapes of an SVG, in the order they are painted. `w` and `h` are the size the picture is drawn at. Null: not readable as shapes. */
export function readVector(svg: string, w: number, h: number): VectorPicture | null {
  const root = elements(svg.charCodeAt(0) === 0xfeff ? svg.slice(1) : svg);
  if (!root || !(w > 0) || !(h > 0)) return null;
  const ids = new Map<string, El>();
  const index = (el: El) => {
    if (el.at.id && !ids.has(el.at.id)) ids.set(el.at.id, el);
    el.kids.forEach(index);
  };
  index(root);
  const rules = sheet(root);
  const view = numbers(root.at.viewBox);
  let base = ID;
  if (view.length === 4 && view[2] > 0 && view[3] > 0) {
    const [sx, sy] = [w / view[2], h / view[3]];
    const k = root.at.preserveAspectRatio === "none" ? null : Math.min(sx, sy);
    base = k === null ? [sx, 0, 0, sy, -view[0] * sx, -view[1] * sy] : [k, 0, 0, k, (w - view[2] * k) / 2 - view[0] * k, (h - view[3] * k) / 2 - view[1] * k];
  }

  const shapes: VShape[] = [];
  const styleOf = (el: El, from: Style): Style & { own: Record<string, string> } => {
    const own: Record<string, string> = {};
    for (const [k, v] of Object.entries(el.at)) own[k] = v;
    const classes = (el.at.class ?? "").split(/\s+/);
    for (const r of rules) if (r.of === el.tag || r.of === `#${el.at.id}` || classes.some((c) => c && r.of === `.${c}`)) Object.assign(own, r.css);
    if (el.at.style) Object.assign(own, declarations(el.at.style));
    const out = { ...from } as Style;
    for (const k of STYLE_KEYS) if (own[k] !== undefined && own[k] !== "inherit") out[k] = own[k];
    return { ...out, own };
  };

  /** The parts of a drawn element in its own places. */
  const geometry = (el: El): Sub[] => {
    const n = (k: string, whole = 0) => px(el.at[k], whole) ?? 0;
    const closed = (points: Point[], curved = false): Sub[] => [{ points, closed: true, curved, curves: curved ? 4 : 0 }];
    if (el.tag === "rect" || el.tag === "image") {
      const [x, y, rw, rh] = [n("x", view[2] ?? w), n("y", view[3] ?? h), n("width", view[2] ?? w), n("height", view[3] ?? h)];
      return rw > 0 && rh > 0 ? closed([[x, y], [x + rw, y], [x + rw, y + rh], [x, y + rh]]) : [];
    }
    if (el.tag === "circle" || el.tag === "ellipse") {
      const [rx, ry] = el.tag === "circle" ? [n("r"), n("r")] : [n("rx"), n("ry")];
      return rx > 0 && ry > 0 ? closed(Array.from({ length: 32 }, (_, i): Point => [n("cx") + rx * Math.cos((i / 16) * Math.PI), n("cy") + ry * Math.sin((i / 16) * Math.PI)]), true) : [];
    }
    if (el.tag === "line") return [{ points: [[n("x1"), n("y1")], [n("x2"), n("y2")]], closed: false, curved: false, curves: 0 }];
    if (el.tag === "polyline" || el.tag === "polygon") {
      const v = numbers(el.at.points);
      const points = Array.from({ length: Math.floor(v.length / 2) }, (_, i): Point => [v[2 * i], v[2 * i + 1]]);
      return points.length > 1 ? [{ points, closed: el.tag === "polygon", curved: false, curves: 0 }] : [];
    }
    return el.tag === "path" ? pathParts(el.at.d ?? "") : [];
  };
  /** The box of everything drawn in an element (a clip path or a mask). */
  const extent = (el: El, m: Matrix, depth = 0): VBox | null => {
    if (depth > 8) return null;
    const own = times(m, transformOf(el.at.transform));
    const boxes = SHAPES.has(el.tag) ? geometry(el).map((s) => boxOf(s.points.map((p) => put(own, p)))) : [];
    if (el.tag === "use") {
      const to = ids.get((el.at.href ?? el.at["xlink:href"] ?? "").replace(/^#/, ""));
      const b = to ? extent(to, times(own, [1, 0, 0, 1, px(el.at.x, w) ?? 0, px(el.at.y, h) ?? 0]), depth + 1) : null;
      if (b) boxes.push(b);
    }
    // What a mask paints black hides nothing more than the rest of it shows.
    for (const k of el.kids) {
      const b = extent(k, own, depth + 1);
      if (b) boxes.push(b);
    }
    return boxes.length ? boxes.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) })) : null;
  };
  const limit = (own: Record<string, string>, m: Matrix, clip: VBox | null): VBox | null => {
    let out = clip;
    for (const key of ["clip-path", "mask"]) {
      const id = /#([^"')]+)/.exec(own[key] ?? "")?.[1];
      const el = id ? ids.get(id) : undefined;
      // Only those in the units of the drawing; one in parts of the box it is used on is as large as that box.
      if (!el || el.at.clipPathUnits === "objectBoundingBox" || el.at.maskContentUnits === "objectBoundingBox") continue;
      const b = extent({ ...el, at: { ...el.at, transform: el.at.transform ?? "" } }, m);
      if (b) out = cut(b, out);
    }
    return out;
  };

  const addText = (el: El, m: Matrix, style: Style, alpha: number) => {
    // Each run of the text at a place of its own is a line.
    const runs: { x: number; y: number; text: string; style: Style }[] = [];
    let at: Point = [px(el.at.x, w) ?? 0, px(el.at.y, h) ?? 0];
    const own = el.text.replace(/\s+/g, " ").trim();
    if (own) runs.push({ x: at[0], y: at[1], text: own, style });
    for (const span of el.kids.filter((k) => k.tag === "tspan")) {
      const s = styleOf(span, style);
      const size = numbers(s["font-size"])[0] || 16;
      const dy = numbers(span.at.dy)[0] ?? 0;
      const placed = span.at.x !== undefined || span.at.y !== undefined || dy !== 0;
      at = [px(span.at.x, w) ?? at[0], (px(span.at.y, h) ?? at[1]) + (/em/.test(span.at.dy ?? "") ? dy * size : dy)];
      const text = [span.text, ...span.kids.map((k) => k.text)].join(" ").replace(/\s+/g, " ").trim();
      if (!text) continue;
      if (placed || !runs.length) runs.push({ x: at[0], y: at[1], text, style: s });
      else runs[runs.length - 1].text += ` ${text}`;
    }
    for (const run of runs) {
      const size = (numbers(run.style["font-size"])[0] || 16) * scaleOf(m);
      const [x, y] = put(m, [run.x, run.y]);
      const weight = run.style["font-weight"] === "bold" ? 700 : numbers(run.style["font-weight"])[0] || 400;
      // How wide the words are, by the usual width of their letters; the reader measures them in the pixels.
      const width = [...run.text].reduce((n, c) => n + (/[ilI.,:;'|!]/.test(c) ? 0.3 : /[mwMW]/.test(c) ? 0.88 : /[A-Z0-9]/.test(c) ? 0.64 : c === " " ? 0.3 : 0.56), 0) * size * (weight >= 600 ? 1.06 : 1);
      const x0 = run.style["text-anchor"] === "middle" ? x - width / 2 : run.style["text-anchor"] === "end" ? x - width : x;
      const down = /[gjpqy,;()[\]{}]/.test(run.text) ? 0.22 : 0;
      const fill = paintOf(run.style.fill, alpha * (Number(run.style["fill-opacity"]) || 1), ids);
      if (fill) shapes.push({ tag: "text", box: { x0, y0: y - 0.74 * size, x1: x0 + width, y1: y + down * size }, fill, stroke: null, rectangle: false, radius: 0, outline: null, parts: 1, curves: 0, text: run.text, size, weight, markup: null });
    }
  };

  const paint = (el: El, m0: Matrix, from: Style, alpha0: number, clip0: VBox | null, depth: number) => {
    if (depth > 60 || shapes.length > SHAPE_MAX || HIDDEN.has(el.tag) || /^fe[A-Z]/.test(el.tag)) return;
    const style = styleOf(el, from);
    if (style.own.display === "none") return;
    const m = times(m0, transformOf(style.own.transform));
    const opacity = style.own.opacity !== undefined ? numbers(style.own.opacity)[0] ?? 1 : 1;
    const alpha = alpha0 * opacity;
    if (alpha <= 0.01) return;
    const clip = limit(style.own, m, clip0);
    if (el.tag === "use") {
      const to = ids.get((el.at.href ?? el.at["xlink:href"] ?? "").replace(/^#/, ""));
      if (!to || to === el) return;
      const moved = times(m, [1, 0, 0, 1, px(el.at.x, w) ?? 0, px(el.at.y, h) ?? 0]);
      if (to.tag === "symbol" || to.tag === "svg") to.kids.forEach((k) => paint(k, moved, style, alpha, clip, depth + 1));
      else paint(to, moved, style, alpha, clip, depth + 1);
      return;
    }
    if (!SHAPES.has(el.tag)) {
      el.kids.forEach((k) => paint(k, m, style, alpha, clip, depth + 1));
      return;
    }
    if (style.visibility === "hidden" || style.visibility === "collapse") return;
    if (el.tag === "text") return addText(el, m, style, alpha);
    const k = scaleOf(m);
    const subs = geometry(el).map((s) => ({ ...s, points: s.points.map((p) => put(m, p)) }));
    if (!subs.length) return;
    const picture = el.tag === "image";
    const fill: VPaint | null = picture ? { color: null, alpha, kind: "picture" } : el.tag === "line" ? null : paintOf(style.fill, alpha * (Number.isFinite(Number(style["fill-opacity"])) ? Number(style["fill-opacity"]) : 1), ids);
    const lineWidth = (numbers(style["stroke-width"])[0] ?? 1) * k;
    const drawn = picture || lineWidth <= 0 ? null : paintOf(style.stroke, alpha * (Number.isFinite(Number(style["stroke-opacity"])) ? Number(style["stroke-opacity"]) : 1), ids);
    if (!fill && !drawn) return;
    const whole = boxOf(subs.flatMap((s) => s.points));
    const half = drawn ? lineWidth / 2 : 0;
    const box = cut(cut({ x0: whole.x0 - half, y0: whole.y0 - half, x1: whole.x1 + half, y1: whole.y1 + half }, clip), { x0: 0, y0: 0, x1: w, y1: h });
    if (box.x1 - box.x0 < 0.2 || box.y1 - box.y0 < 0.2) return;
    const [bw, bh] = [whole.x1 - whole.x0, whole.y1 - whole.y0];
    const upright = (Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6) || (Math.abs(m[0]) < 1e-6 && Math.abs(m[3]) < 1e-6);
    let rectangle = false;
    let radius = 0;
    if (el.tag === "rect" && upright) {
      const given = px(style.own.rx, bw) ?? px(style.own.ry, bh) ?? 0;
      radius = Math.min(Math.max(0, given * k), bw / 2, bh / 2);
      rectangle = true;
    } else if (el.tag === "path" && subs.length === 1 && bw > 2 && bh > 2) {
      // A path that fills its box but for round corners is a rectangle too.
      const missing = bw * bh - areaOf(subs[0].points);
      if (missing <= Math.max(0.5, 0.03 * bw * bh)) {
        rectangle = true;
        radius = subs[0].curved ? Math.sqrt(Math.max(0, missing) / (4 - Math.PI)) : 0;
      }
    } else if (picture) rectangle = true;
    // As round as a circle: a drawing, not a box.
    const round = el.tag === "circle" || el.tag === "ellipse" || (rectangle && radius >= 0.45 * Math.min(bw, bh) && Math.max(bw, bh) <= 1.25 * Math.min(bw, bh));
    const boundary = subs.length === 1 && !subs[0].curved && (subs[0].closed || fill) ? corners(subs[0].points) : null;
    const paints = [fill, drawn].filter((p): p is VPaint => !!p);
    const solid = paints.every((p) => p.kind === "solid" && p.color);
    const css = (p: VPaint | null) => (p ? `rgb(${p.color!.map((v) => Math.round(v)).join(",")})` : "none");
    const attrs = ["d", "x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2", "points"].flatMap((a) => (el.at[a] !== undefined ? [`${a}="${el.at[a].replace(/[<>&"]/g, "")}"`] : []));
    shapes.push({
      tag: picture ? "image" : round ? "ellipse" : el.tag === "rect" ? "rect" : "path",
      box,
      fill,
      stroke: drawn ? { ...drawn, width: lineWidth } : null,
      rectangle: rectangle && !round,
      radius: r2(radius),
      outline: boundary && boundary.length >= 3 && boundary.length <= 400 ? boundary : null,
      parts: subs.length,
      curves: subs.reduce((n, s) => n + s.curves, 0),
      markup: solid ? `<${el.tag} ${attrs.join(" ")} transform="matrix(${m.join(" ")})" fill="${css(fill)}" fill-opacity="${fill?.alpha ?? 1}" fill-rule="${style["fill-rule"] === "evenodd" ? "evenodd" : "nonzero"}" stroke="${css(drawn)}" stroke-opacity="${drawn?.alpha ?? 1}" stroke-width="${lineWidth / k}" stroke-linecap="${style["stroke-linecap"].replace(/\W/g, "")}" stroke-linejoin="${style["stroke-linejoin"].replace(/\W/g, "")}"/>` : null,
    });
  };
  const top = styleOf(root, START);
  root.kids.forEach((k) => paint(k, base, top, 1, null, 0));
  return shapes.length && shapes.length <= SHAPE_MAX ? { w, h, shapes } : null;
}
