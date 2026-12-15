"use client";

import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { boundsOf, insidePoints, middleOf, type FloorModel, type FloorModelView, type ModelWall, type Pt, type RoomKind } from "@/services/dashboard/floorModel";
import { FloorLife, PERSON_SCALE, type LifeSpec } from "./Floor5Life";
import { Figure } from "./figures";
import type { Ground } from "./ground";
import type { Vec2 } from "./model";
import { noRaycast } from "./tags";

/**
 * A floor built from its 3D model (floorModel.ts), which was read from the floor's own picture: its slab in the shape
 * of its boundary, its rooms, walls with their door openings, doors, columns, stairs, lifts, lights, furniture and
 * people. It is the same for every floor of every location; nothing of it is drawn by hand for one floor.
 *
 * Everything here is the building only: it takes no click, so zones and equipment (Scene.tsx) are always reached, and
 * nobody stands or walks where a piece of equipment stands.
 */

/** Heights in 3D units (one unit is about 4 m). Walls are cut low, so the rooms are seen from above. */
const WALL = 0.5;
const OUTER = 0.56;
const LIGHT = 0.86;
/** The colour of a room's floor, by what the room is for. */
const ROOM_FLOOR: Record<RoomKind, string> = { meeting: "#1D5C66", office: "#1F5A4B", work: "#17404E", cafe: "#5A4630", store: "#3A3B5C", toilet: "#2C4A6E", service: "#54383B", other: "#1B4350" };
const COLOR = {
  slab: "#0E2B36",
  edge: "#1B4C5B",
  outer: "#7FB9BE",
  solid: "#5C8A93",
  top: "#CFF3F0",
  glass: "#BFEFEA",
  door: "#B98B5A",
  column: "#8CA0A8",
  stair: "#6F8791",
  lift: "#2F4F5B",
  liftTop: "#C9A24B",
  cabinet: "#8B7A64",
};

const colored = (g: THREE.BufferGeometry, color: string, top = color) => {
  const n = g.attributes.position.count;
  const normal = g.attributes.normal;
  const [a, b] = [new THREE.Color(color), new THREE.Color(top)];
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const c = normal && normal.getY(i) > 0.9 ? b : a;
    rgb.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
  g.deleteAttribute("uv");
  return g;
};
/** A box standing at (x, z), its long side along `turn` (radians, as the picture turns). */
const block = (x: number, z: number, w: number, h: number, d: number, color: string, { top = color, turn = 0, y = 0 }: { top?: string; turn?: number; y?: number } = {}) =>
  colored(new THREE.BoxGeometry(w, h, d).rotateY(-turn).translate(x, y + h / 2, z), color, top);
const join = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null => {
  const made = parts.length ? mergeGeometries(parts) : null;
  for (const p of parts) p.dispose();
  return made;
};

/** The parts of a wall between its door openings, along it from 0 to its length. */
function wallParts(wall: ModelWall, doors: FloorModel["doors"], reach: number): [number, number][] {
  const [dx, dy] = [wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]];
  const length = Math.hypot(dx, dy);
  if (!length) return [];
  const [ux, uy] = [dx / length, dy / length];
  const cuts: [number, number][] = [];
  for (const d of doors) {
    const t = (d.turn * Math.PI) / 180;
    const [ex, ey] = [d.x + Math.cos(t) * d.w, d.y + Math.sin(t) * d.w];
    const off = (x: number, y: number) => Math.abs((x - wall.a[0]) * uy - (y - wall.a[1]) * ux);
    // A door is in this wall when both ends of its opening lie on it.
    if (off(d.x, d.y) > reach || off(ex, ey) > reach) continue;
    const on = [d, { x: ex, y: ey }].map((p) => (p.x - wall.a[0]) * ux + (p.y - wall.a[1]) * uy).sort((a, b) => a - b);
    if (on[1] > 0 && on[0] < length) cuts.push([Math.max(0, on[0]), Math.min(length, on[1])]);
  }
  const parts: [number, number][] = [];
  let at = 0;
  for (const [from, to] of cuts.sort((a, b) => a[0] - b[0])) {
    if (from - at > 0.4) parts.push([at, from]);
    at = Math.max(at, to);
  }
  if (length - at > 0.4) parts.push([at, length]);
  return parts;
}

/** How far a thing is from the nearest piece of equipment, in 3D units. */
const clearOf = (points: Vec2[], x: number, z: number) => points.reduce((best, p) => Math.min(best, Math.hypot(p[0] - x, p[1] - z)), Infinity);
const toLine = (a: Vec2, b: Vec2, p: Vec2) => {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const t = dx || dz ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz))) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};

function build(model: FloorModel, ground: Ground) {
  const { at, k } = ground.frame;
  const { body } = ground;
  const h = (v: number) => v * body;
  const shapeOf = (outline: Pt[]) => new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(at(x, y)[0], -at(x, y)[1])));

  const slab = new THREE.ExtrudeGeometry(shapeOf(model.outline), { depth: 0.5, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.505, 0);
  const rooms = join(model.rooms.map((r) => colored(new THREE.ShapeGeometry(shapeOf(r.outline)).rotateX(-Math.PI / 2).translate(0, 0.004, 0), ROOM_FLOOR[r.kind])));

  const solid: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  for (const w of model.walls) {
    const outer = w.kind === "outer";
    const turn = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
    const thick = Math.min(0.3, Math.max(outer ? 0.07 : w.kind === "solid" ? 0.045 : 0.02, w.t * k));
    for (const [from, to] of wallParts(w, model.doors, Math.max(3, w.t))) {
      const mid = (from + to) / 2;
      const [x, z] = at(w.a[0] + Math.cos(turn) * mid, w.a[1] + Math.sin(turn) * mid);
      const length = (to - from) * k + (w.kind === "glass" ? 0 : thick * 0.5);
      if (w.kind === "glass") {
        glass.push(block(x, z, length, h(WALL), thick, COLOR.glass, { turn }));
        // The rail along a partition's top and foot: glass alone is hard to see from above.
        solid.push(block(x, z, length, 0.018, thick + 0.012, COLOR.top, { turn, y: h(WALL) }));
      } else solid.push(block(x, z, length, h(outer ? OUTER : WALL), thick, outer ? COLOR.outer : COLOR.solid, { turn, top: COLOR.top }));
    }
  }
  for (const c of model.columns) solid.push(block(...at(c.x, c.y), Math.max(0.06, c.w * k), h(OUTER + 0.06), Math.max(0.06, c.d * k), COLOR.column, { top: COLOR.top }));
  for (const d of model.doors) {
    // The leaf stands open, about 75 degrees from the wall.
    const open = ((d.turn + 75 * d.side) * Math.PI) / 180;
    const [x, z] = at(d.x + (Math.cos(open) * d.w) / 2, d.y + (Math.sin(open) * d.w) / 2);
    solid.push(block(x, z, d.w * k, h(WALL * 0.92), 0.022, COLOR.door, { turn: open }));
  }
  for (const s of model.stairs) {
    const [x, z] = at(s.x, s.y);
    const n = Math.min(24, Math.max(3, s.steps));
    const [w, d] = [s.w * k, s.d * k];
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n - 0.5;
      const high = (h(WALL) * (i + 1)) / n;
      solid.push(s.along === "x" ? block(x + f * w, z, w / n, high, d, COLOR.stair, { top: i % 2 ? "#A9BDC5" : "#C3D3D9" }) : block(x, z + f * d, w, high, d / n, COLOR.stair, { top: i % 2 ? "#A9BDC5" : "#C3D3D9" }));
    }
  }
  for (const l of model.lifts) solid.push(block(...at(l.x, l.y), l.w * k * 0.9, h(WALL * 0.9), l.d * k * 0.9, COLOR.lift, { top: COLOR.liftTop }));
  for (const t of model.tables) if (t.kind === "cabinet") solid.push(block(...at(t.x, t.y), t.w * k, h(0.24), t.d * k, COLOR.cabinet, { top: "#C9B99F" }));

  return { slab, rooms, walls: join(solid), glass: join(glass) };
}

/** Screens on the walls of the meeting rooms, at the end of their tables, and the ceiling lights: lit by themselves. */
function buildLit(model: FloorModel, ground: Ground) {
  const { at, k, body } = ground.frame;
  const parts: THREE.BufferGeometry[] = [];
  const lights: THREE.BufferGeometry[] = [];
  for (const room of model.rooms) {
    if (room.kind !== "meeting") continue;
    const table = model.tables.filter((t) => t.kind === "meeting" && insidePoints(room.outline, t.x, t.y)).sort((a, b) => b.w * b.d - a.w * a.d)[0];
    if (!table) continue;
    const b = boundsOf(room.outline);
    const wide = table.w >= table.d;
    const [x, y] = wide ? [b.x0, table.y] : [table.x, b.y0];
    // A door in that wall: the screen hangs on the other end.
    const busy = model.doors.some((d) => Math.hypot(d.x - x, d.y - y) < d.w * 1.3);
    const [sx, sz] = at(wide ? (busy ? b.x1 : x) : x, wide ? y : busy ? b.y1 : y);
    const inward = busy ? -0.05 : 0.05;
    parts.push(block(wide ? sx + inward : sx, wide ? sz : sz + inward, 0.42 * body, 0.22 * body, 0.016, "#6FB6DA", { turn: wide ? Math.PI / 2 : 0, y: 0.24 * body }));
  }
  if (model.lights) {
    const panel = (x: number, y: number, along: boolean) => {
      const [px, pz] = at(x, y);
      lights.push(block(px, pz, along ? 0.42 : 0.05, 0.014, along ? 0.05 : 0.42, "#FFF6DA", { y: LIGHT * body }));
    };
    for (const room of model.rooms) {
      const b = boundsOf(room.outline);
      const [cx, cy] = middleOf(room.outline);
      if (Math.min(b.x1 - b.x0, b.y1 - b.y0) * k > 0.7 && insidePoints(room.outline, cx, cy) && room.kind !== "service") panel(cx, cy, b.x1 - b.x0 >= b.y1 - b.y0);
    }
    // Over the open workspaces: a light for every few desks, on a grid, so the lights stand in rows.
    const step = 2.1 / k;
    const held = new Set<string>();
    for (const t of model.tables) {
      if (t.kind !== "desk" || model.rooms.some((r) => insidePoints(r.outline, t.x, t.y))) continue;
      const cell = `${Math.round(t.x / step)}:${Math.round(t.y / step)}`;
      if (held.has(cell) || held.size >= 90) continue;
      held.add(cell);
      panel(Math.round(t.x / step) * step, Math.round(t.y / step) * step, true);
    }
  }
  return { screens: join(parts), lights: join(lights) };
}

/** The furniture and people of a model, in the shape the floors' furniture is drawn from; its sizes are those of a body of 1. */
function lifeOf(model: FloorModel, ground: Ground, equipment: Vec2[]): LifeSpec {
  const { at, k, body } = ground.frame;
  const s = 1 / body;
  const tables = model.tables.filter((t) => t.kind !== "cabinet");
  const index = new Map(tables.map((t, i) => [t.id, i]));
  const place = (x: number, y: number): Vec2 => [at(x, y)[0] * s, at(x, y)[1] * s];
  // The picture's angles run from the right towards its foot; a person at 0 looks down the picture.
  const face = (deg: number) => Math.atan2(Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180));
  const sitting = new Set<number>();
  model.seats.forEach((seat, i) => {
    if (seat.person && clearOf(equipment, ...at(seat.x, seat.y)) > 0.45 * body) sitting.add(i);
  });
  return {
    tables: tables.map((t) => ["", ...place(t.x, t.y), t.w * k * s, t.d * k * s, t.kind === "meeting" ? 1 : t.kind === "cafe" ? 2 : 0, t.round ? 1 : 0]),
    seats: model.seats.map((seat) => [seat.table === null ? -1 : (index.get(seat.table) ?? -1), ...place(seat.x, seat.y), face(seat.face)]),
    counters: [],
    aisles: [],
    screens: false,
    sitting,
    standing: model.people.filter((p) => clearOf(equipment, ...at(p.x, p.y)) > 0.7 * body).map((p) => [...place(p.x, p.y), face(p.face)]),
  };
}

/** The plan's own lines on the floor: everything the picture draws is there, also what is no wall and no furniture. */
function Lines({ lines, ground }: { lines: NonNullable<FloorModelView["lines"]>; ground: Ground }) {
  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let gone = false;
    let made: THREE.Texture | null = null;
    new THREE.TextureLoader().load(
      lines.url,
      (t) => {
        if (gone) return t.dispose();
        t.anisotropy = 8;
        made = t;
        setTexture(t);
      },
      undefined,
      () => console.warn("[3d] the plan's lines could not be read"),
    );
    return () => {
      gone = true;
      made?.dispose();
    };
  }, [lines.url]);
  if (!texture) return null;
  const [x0, z0] = ground.frame.at(lines.x, lines.y);
  const [x1, z1] = ground.frame.at(lines.x + lines.w, lines.y + lines.h);
  return (
    <mesh rotation-x={-Math.PI / 2} position={[(x0 + x1) / 2, 0.009, (z0 + z1) / 2]} raycast={noRaycast}>
      <planeGeometry args={[x1 - x0, z1 - z0]} />
      <meshBasicMaterial color="#8FE6DE" alphaMap={texture} transparent opacity={0.5} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

const SHIRTS = ["#3B82F6", "#F59E0B", "#10B981", "#EC4899", "#8B5CF6", "#EF4444", "#14B8A6", "#F97316", "#E2E8F0", "#0EA5E9"];

export function GeneratedFloor({ ground, lines, equipment }: { ground: Ground & { model: FloorModel }; lines: FloorModelView["lines"]; /** Where the floor's equipment stands: kept free of people. */ equipment: Vec2[] }) {
  const { model, body } = ground;
  const parts = useMemo(() => build(model, ground), [model, ground]);
  const lit = useMemo(() => buildLit(model, ground), [model, ground]);
  // A place is compared by its value: the values of the floor are read every minute, its furniture is not made anew for them.
  const busy = JSON.stringify(equipment);
  const life = useMemo(() => lifeOf(model, ground, JSON.parse(busy) as Vec2[]), [model, ground, busy]);
  const walks = useMemo(() => {
    const taken = JSON.parse(busy) as Vec2[];
    return model.lanes.map((lane) => lane.map(([x, y]) => ground.frame.at(x, y) as Vec2)).filter((path) => path.length > 1 && taken.every((p) => path.slice(1).every((b, i) => toLine(path[i], b, p) > 0.5 * body)));
  }, [model, ground, busy, body]);
  useEffect(() => () => [parts.slab, parts.rooms, parts.walls, parts.glass].forEach((g) => g?.dispose()), [parts]);
  useEffect(() => () => [lit.screens, lit.lights].forEach((g) => g?.dispose()), [lit]);
  return (
    <group>
      <mesh geometry={parts.slab} raycast={noRaycast}>
        <meshStandardMaterial color={COLOR.slab} roughness={0.95} />
      </mesh>
      {parts.rooms ? (
        <mesh geometry={parts.rooms} raycast={noRaycast}>
          <meshBasicMaterial vertexColors transparent opacity={0.85} toneMapped={false} />
        </mesh>
      ) : null}
      {lines ? <Lines lines={lines} ground={ground} /> : null}
      {parts.walls ? (
        <mesh geometry={parts.walls} raycast={noRaycast}>
          <meshStandardMaterial vertexColors roughness={0.75} />
        </mesh>
      ) : null}
      {parts.glass ? (
        <mesh geometry={parts.glass} raycast={noRaycast}>
          <meshStandardMaterial vertexColors transparent opacity={0.2} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
      {lit.screens ? (
        <mesh geometry={lit.screens} raycast={noRaycast}>
          <meshBasicMaterial vertexColors toneMapped={false} />
        </mesh>
      ) : null}
      {lit.lights ? (
        <mesh geometry={lit.lights} raycast={noRaycast}>
          <meshBasicMaterial vertexColors transparent opacity={0.55} depthWrite={false} toneMapped={false} />
        </mesh>
      ) : null}
      <group scale={body}>
        <FloorLife spec={life} />
      </group>
      {walks.map((path, i) => (
        <Figure key={i} path={path} speed={(0.34 + (i % 3) * 0.07) * body} offset={i * 3.7} side={0.09 * body} shirt={SHIRTS[i % SHIRTS.length]} scale={PERSON_SCALE * body} />
      ))}
    </group>
  );
}
