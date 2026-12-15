/**
 * What the 3D model editor does to a floor's model: plain functions that take a model and give back the changed one.
 * They know nothing of one floor or location, and never touch the dashboard's zones, devices, sensors or parameters.
 */
import { boundsOf, insidePoints, middleOf, MODEL_W, type FloorModel, type ModelTable, type ModelWall, type Pt, type RoomKind, type TableKind } from "@/services/dashboard/floorModel";

export type PartKind = "room" | "wall" | "door" | "column" | "stairs" | "lift" | "table" | "seat" | "person";
export type Tool = "select" | "pan" | "wall" | "room" | "door" | "column" | "stairs" | "lift" | "desk" | "meeting" | "cafe" | "cabinet" | "seat" | "person" | "equipment";
/** What is selected: parts of the building, one piece of equipment of the dashboard, or the floor's boundary. */
export interface Part {
  k: PartKind | "equipment" | "boundary";
  id: string;
}
export const PART_LABEL: Record<Part["k"], string> = { room: "Room", wall: "Wall", door: "Door", column: "Column", stairs: "Stairs", lift: "Lift", table: "Table", seat: "Chair", person: "Person standing", equipment: "Equipment", boundary: "Floor boundary" };

const LIST = { room: "rooms", wall: "walls", door: "doors", column: "columns", stairs: "stairs", lift: "lifts", table: "tables", seat: "seats", person: "people" } as const satisfies Record<PartKind, keyof FloorModel>;

/** A chair is about this wide: the one measure the plan gives, from which every size in metres is estimated. */
const CHAIR_M = 0.62;
/** Metres for one unit of the model, estimated from the size of its chairs. */
export const metres = (m: Pick<FloorModel, "seat">) => CHAIR_M / m.seat;
/** The size of people and furniture for a floor of this true width. */
export const seatForWidth = (m: FloorModel, width: number) => {
  const b = boundsOf(m.outline);
  return Math.min(60, Math.max(1, (CHAIR_M * (b.x1 - b.x0)) / width));
};

let made = 0;
/** An id no other part has. Called on a press, never while drawing the page. */
export const newId = () => `e${Date.now().toString(36)}${(made++).toString(36)}`;

const keep = (m: FloorModel, [x, y]: Pt): Pt => [Math.min(MODEL_W, Math.max(0, x)), Math.min(m.height, Math.max(0, y))];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function nearest(p: Pt, a: Pt, b: Pt): { at: Pt; d: number } {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = dx * dx + dy * dy;
  const t = len ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  const at: Pt = [a[0] + dx * t, a[1] + dy * t];
  return { at, d: dist(p, at) };
}
const offOutline = (p: Pt, outline: Pt[]) => Math.min(...outline.map((a, i) => nearest(p, a, outline[(i + 1) % outline.length]).d));
/** How close an end of a wall must be to a corner or a line to belong to it. */
const reach = (m: FloorModel) => Math.max(3, m.seat * 0.8);

export const partOf = (m: FloorModel, part: Part) => (part.k === "equipment" || part.k === "boundary" ? undefined : (m[LIST[part.k]] as { id: string }[]).find((e) => e.id === part.id));
export const hasPart = (m: FloorModel, part: Part) => part.k === "boundary" || (part.k === "equipment" ? !!m.equipment[part.id] : !!partOf(m, part));

/** Changes one part. */
export function change<K extends PartKind>(m: FloorModel, k: K, id: string, next: Partial<FloorModel[(typeof LIST)[K]][number]>): FloorModel {
  const key = LIST[k];
  return { ...m, [key]: (m[key] as { id: string }[]).map((e) => (e.id === id ? { ...e, ...next } : e)) };
}

/** Takes parts away. A table takes its chairs with it; a piece of equipment only loses its place, it stays on the dashboard. */
export function remove(m: FloorModel, parts: Part[]): FloorModel {
  const gone = (k: Part["k"]) => new Set(parts.filter((p) => p.k === k).map((p) => p.id));
  const tables = gone("table");
  const next = { ...m };
  for (const k of Object.keys(LIST) as PartKind[]) {
    const ids = gone(k);
    if (ids.size) (next as Record<string, unknown>)[LIST[k]] = (m[LIST[k]] as { id: string }[]).filter((e) => !ids.has(e.id));
  }
  if (tables.size) next.seats = next.seats.filter((s) => !s.table || !tables.has(s.table));
  const equipment = gone("equipment");
  if (equipment.size) next.equipment = Object.fromEntries(Object.entries(m.equipment).filter(([id]) => !equipment.has(id)));
  return next;
}

/** Gives a room another shape: its corners, the walls that run along it and what stands in it go with it. */
export function reshapeRoom(m: FloorModel, id: string, to: (p: Pt) => Pt): FloorModel {
  const room = m.rooms.find((r) => r.id === id);
  if (!room) return m;
  const near = reach(m);
  const along = (w: ModelWall) => w.kind !== "outer" && offOutline(w.a, room.outline) <= near && offOutline(w.b, room.outline) <= near;
  const inside = (x: number, y: number) => insidePoints(room.outline, x, y);
  const put = <T extends { x: number; y: number }>(list: T[]) => list.map((e) => {
    if (!inside(e.x, e.y) && offOutline([e.x, e.y], room.outline) > near / 2) return e;
    const [x, y] = keep(m, to([e.x, e.y]));
    return { ...e, x, y };
  });
  const point = (p: Pt) => keep(m, to(p));
  return { ...m, rooms: m.rooms.map((r) => (r.id === id ? { ...r, outline: r.outline.map(point) } : r)), walls: m.walls.map((w) => (along(w) ? { ...w, a: point(w.a), b: point(w.b) } : w)), doors: put(m.doors), tables: put(m.tables), seats: put(m.seats), people: put(m.people) };
}

/** Gives a room a width and depth in the model's units, about its middle. */
export function sizeRoom(m: FloorModel, id: string, width: number, depth: number): FloorModel {
  const room = m.rooms.find((r) => r.id === id);
  if (!room) return m;
  const b = boundsOf(room.outline);
  const [cx, cy] = middleOf(room.outline);
  const [kx, ky] = [width / Math.max(1, b.x1 - b.x0), depth / Math.max(1, b.y1 - b.y0)];
  return reshapeRoom(m, id, ([x, y]) => [cx + (x - cx) * kx, cy + (y - cy) * ky]);
}

/** Moves everything selected by dx, dy. Chairs go with their table. */
export function move(m: FloorModel, parts: Part[], dx: number, dy: number): FloorModel {
  const only = parts.length === 1 ? parts[0] : null;
  if (only?.k === "room") return reshapeRoom(m, only.id, ([x, y]) => [x + dx, y + dy]);
  const ids = (k: Part["k"]) => new Set(parts.filter((p) => p.k === k).map((p) => p.id));
  const [walls, tables, seats, rooms, equipment] = [ids("wall"), ids("table"), ids("seat"), ids("room"), ids("equipment")];
  const at = (p: Pt) => keep(m, [p[0] + dx, p[1] + dy]);
  const put = <T extends { id: string; x: number; y: number }>(list: T[], go: (e: T) => boolean) => list.map((e) => {
    if (!go(e)) return e;
    const [x, y] = at([e.x, e.y]);
    return { ...e, x, y };
  });
  const [doors, columns, stairs, lifts, people] = [ids("door"), ids("column"), ids("stairs"), ids("lift"), ids("person")];
  return {
    ...m,
    outline: parts.some((p) => p.k === "boundary") ? m.outline.map(at) : m.outline,
    rooms: rooms.size ? m.rooms.map((r) => (rooms.has(r.id) ? { ...r, outline: r.outline.map(at) } : r)) : m.rooms,
    walls: walls.size ? m.walls.map((w) => (walls.has(w.id) ? { ...w, a: at(w.a), b: at(w.b) } : w)) : m.walls,
    doors: doors.size ? put(m.doors, (e) => doors.has(e.id)) : m.doors,
    columns: columns.size ? put(m.columns, (e) => columns.has(e.id)) : m.columns,
    stairs: stairs.size ? put(m.stairs, (e) => stairs.has(e.id)) : m.stairs,
    lifts: lifts.size ? put(m.lifts, (e) => lifts.has(e.id)) : m.lifts,
    tables: tables.size ? put(m.tables, (e) => tables.has(e.id)) : m.tables,
    seats: tables.size || seats.size ? put(m.seats, (e) => seats.has(e.id) || (!!e.table && tables.has(e.table))) : m.seats,
    people: people.size ? put(m.people, (e) => people.has(e.id)) : m.people,
    equipment: equipment.size ? Object.fromEntries(Object.entries(m.equipment).map(([id, p]) => {
      if (!equipment.has(id)) return [id, p];
      const [x, y] = at([p.x, p.y]);
      return [id, { ...p, x, y }];
    })) : m.equipment,
  };
}

/** The point a drawn or dragged end of a wall falls on: another wall's end when it is close, else straight on from `from` when it nearly is. */
export function snap(m: FloorModel, p: Pt, near: number, from?: Pt, not?: string): Pt {
  let best: Pt | null = null;
  let d = near;
  for (const w of m.walls) {
    if (w.id === not) continue;
    for (const end of [w.a, w.b]) {
      const off = dist(end, p);
      if (off < d) {
        best = end;
        d = off;
      }
    }
  }
  if (best) return best;
  if (from) {
    const [dx, dy] = [Math.abs(p[0] - from[0]), Math.abs(p[1] - from[1])];
    if (dy < dx * 0.07) return [p[0], from[1]];
    if (dx < dy * 0.07) return [from[0], p[1]];
  }
  return keep(m, p);
}

/** Moves one end of a wall. */
export const moveEnd = (m: FloorModel, id: string, end: "a" | "b", p: Pt): FloorModel => ({ ...m, walls: m.walls.map((w) => (w.id === id ? { ...w, [end]: keep(m, p) } : w)) });

/** Moves one corner of a room or of the floor's boundary, with the ends of the walls that meet there. */
export function moveCorner(m: FloorModel, part: Part, index: number, p: Pt): FloorModel {
  const outline = part.k === "boundary" ? m.outline : m.rooms.find((r) => r.id === part.id)?.outline;
  const old = outline?.[index];
  if (!outline || !old) return m;
  const to = keep(m, p);
  const near = reach(m);
  const end = (q: Pt): Pt => (dist(q, old) <= near ? to : q);
  const next = outline.map((q, i) => (i === index ? to : q));
  return { ...m, ...(part.k === "boundary" ? { outline: next } : { rooms: m.rooms.map((r) => (r.id === part.id ? { ...r, outline: next } : r)) }), walls: m.walls.map((w) => (dist(w.a, old) <= near || dist(w.b, old) <= near ? { ...w, a: end(w.a), b: end(w.b) } : w)) };
}
const withOutline = (m: FloorModel, part: Part, to: (outline: Pt[]) => Pt[]): FloorModel => (part.k === "boundary" ? { ...m, outline: to(m.outline) } : { ...m, rooms: m.rooms.map((r) => (r.id === part.id ? { ...r, outline: to(r.outline) } : r)) });
/** A new corner in the middle of the side after this one. */
export const addCorner = (m: FloorModel, part: Part, after: number): FloorModel => withOutline(m, part, (o) => {
  const [a, b] = [o[after], o[(after + 1) % o.length]];
  return [...o.slice(0, after + 1), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ...o.slice(after + 1)];
});
export const removeCorner = (m: FloorModel, part: Part, index: number): FloorModel => withOutline(m, part, (o) => (o.length > 3 ? o.filter((_, i) => i !== index) : o));

/** Resizes a box by its far corner; its near corner stays. */
export function sizeBox(m: FloorModel, k: "column" | "stairs" | "lift" | "table", id: string, corner: Pt): FloorModel {
  const e = m[LIST[k]].find((b) => b.id === id);
  if (!e) return m;
  const [x0, y0] = [e.x - e.w / 2, e.y - e.d / 2];
  const [w, d] = [Math.max(2, corner[0] - x0), Math.max(2, corner[1] - y0)];
  return change(m, k, id, { w, d, x: x0 + w / 2, y: y0 + d / 2 });
}

/* ---------- drawing new parts ---------- */

/** Puts a door in the wall nearest to the point, lying along it. */
export function addDoor(m: FloorModel, p: Pt, id: string): FloorModel {
  const w = m.seat * 1.5;
  let best: { wall: ModelWall; at: Pt; d: number } | null = null;
  for (const wall of m.walls) {
    const near = nearest(p, wall.a, wall.b);
    if (!best || near.d < best.d) best = { wall, ...near };
  }
  if (!best || best.d > m.seat * 2.5) return { ...m, doors: [...m.doors, { id, x: p[0] - w / 2, y: p[1], w, turn: 0, side: 1 }] };
  const { wall, at } = best;
  const turn = (Math.atan2(wall.b[1] - wall.a[1], wall.b[0] - wall.a[0]) * 180) / Math.PI;
  const [ux, uy] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  return { ...m, doors: [...m.doors, { id, x: at[0] - (ux * w) / 2, y: at[1] - (uy * w) / 2, w, turn: (turn + 360) % 360, side: 1 }] };
}

const CHAIRS: Record<TableKind, boolean> = { desk: true, meeting: true, cafe: true, cabinet: false };
/** The chairs round a table, one for each place along its long sides, each looking at the table. */
export function chairsFor(m: FloorModel, t: ModelTable, people: boolean): FloorModel["seats"] {
  if (!CHAIRS[t.kind]) return [];
  const s = m.seat;
  const wide = t.w >= t.d;
  const n = Math.max(1, Math.floor((wide ? t.w : t.d) / (s * 1.5)));
  const out: FloorModel["seats"] = [];
  for (const side of t.kind === "desk" ? [1] : [-1, 1])
    for (let i = 0; i < n; i++) {
      const along = ((i + 0.5) / n - 0.5) * (wide ? t.w : t.d);
      const off = side * ((wide ? t.d : t.w) / 2 + s * 0.55);
      const [x, y] = keep(m, wide ? [t.x + along, t.y + off] : [t.x + off, t.y + along]);
      out.push({ id: newId(), x, y, face: wide ? (side > 0 ? 270 : 90) : side > 0 ? 180 : 0, table: t.id, ...(people ? { person: true as const } : {}) });
    }
  return out;
}
const SIZE: Record<TableKind, [number, number]> = { desk: [2.4, 1.2], meeting: [5, 2], cafe: [1.6, 1.6], cabinet: [3, 0.9] };
export function addTable(m: FloorModel, kind: TableKind, [x, y]: Pt): { model: FloorModel; id: string } {
  const id = newId();
  const t: ModelTable = { id, x, y, w: SIZE[kind][0] * m.seat, d: SIZE[kind][1] * m.seat, kind, ...(kind === "cafe" ? { round: true as const } : {}) };
  return { model: { ...m, tables: [...m.tables, t], seats: [...m.seats, ...chairsFor(m, t, true)] }, id };
}

/** A room drawn from corner to corner, with partitions round it when asked for. Where a wall already runs, no second one is drawn. */
export function addRoom(m: FloorModel, a: Pt, b: Pt, walls: boolean): { model: FloorModel; id: string } {
  const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
  const [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  const outline: Pt[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const id = newId();
  const near = reach(m);
  const there = (p: Pt, q: Pt) => m.walls.some((w) => nearest(p, w.a, w.b).d <= near && nearest(q, w.a, w.b).d <= near);
  const added: ModelWall[] = walls ? outline.flatMap((p, i) => {
    const q = outline[(i + 1) % 4];
    return there(p, q) ? [] : [{ id: newId(), a: p, b: q, t: Math.max(1, m.seat * 0.16), kind: "glass" as const }];
  }) : [];
  return { model: { ...m, rooms: [...m.rooms, { id, name: "", kind: "other" as RoomKind, outline }], walls: [...m.walls, ...added] }, id };
}

/** Takes the furniture and people out of a room; its walls and doors stay. */
export function clearRoom(m: FloorModel, id: string): FloorModel {
  const room = m.rooms.find((r) => r.id === id);
  if (!room) return m;
  const out = (e: { x: number; y: number }) => !insidePoints(room.outline, e.x, e.y);
  const tables = m.tables.filter(out);
  const ids = new Set(tables.map((t) => t.id));
  return { ...m, tables, seats: m.seats.filter((s) => out(s) && (!s.table || ids.has(s.table) || out(s))).map((s) => (s.table && !ids.has(s.table) ? { ...s, table: null } : s)), people: m.people.filter(out) };
}

/** What lies wholly in a drawn box: furniture, people, columns, doors, walls and placed equipment. Rooms are selected one by one. */
export function partsIn(m: FloorModel, a: Pt, b: Pt, shown: { building: boolean; furniture: boolean; equipment: boolean }): Part[] {
  const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
  const [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  const has = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const of = (k: PartKind, list: { id: string; x: number; y: number }[]): Part[] => list.filter((e) => has(e.x, e.y)).map((e) => ({ k, id: e.id }));
  const tables = shown.furniture ? of("table", m.tables) : [];
  const ids = new Set(tables.map((t) => t.id));
  return [
    ...(shown.building ? [...m.walls.filter((w) => has(...w.a) && has(...w.b)).map((w): Part => ({ k: "wall", id: w.id })), ...of("door", m.doors), ...of("column", m.columns), ...of("stairs", m.stairs), ...of("lift", m.lifts)] : []),
    ...tables,
    // A chair whose table is selected goes with it.
    ...(shown.furniture ? [...of("seat", m.seats.filter((s) => !s.table || !ids.has(s.table))), ...of("person", m.people)] : []),
    ...(shown.equipment ? Object.entries(m.equipment).filter(([, p]) => has(p.x, p.y)).map(([id]): Part => ({ k: "equipment", id })) : []),
  ];
}
