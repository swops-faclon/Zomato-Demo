"use client";

import { memo, useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { boundsOf, middleOf, MODEL_W, ROOM_KINDS, type FloorModel, type Pt } from "@/services/dashboard/floorModel";
import type { ModelZone } from "@/services/dashboard/floorTree";
import { addCorner, addDoor, addRoom, addTable, move, moveCorner, moveEnd, newId, partOf, partsIn, sizeBox, snap, type Part, type Tool } from "./ops";

export interface Shown {
  picture: boolean;
  rooms: boolean;
  building: boolean;
  furniture: boolean;
  zones: boolean;
  equipment: boolean;
}
const ROOM_TINT: Record<(typeof ROOM_KINDS)[number]["kind"], string> = { meeting: "#14B8A6", office: "#22C55E", work: "#38BDF8", cafe: "#F59E0B", store: "#818CF8", toilet: "#60A5FA", service: "#F87171", other: "#94A3B8" };
const WALL_INK = { outer: "#0F172A", solid: "#475569", glass: "#0EA5E9" } as const;
const points = (p: Pt[]) => p.map(([x, y]) => `${x},${y}`).join(" ");
const rad = (deg: number) => (deg * Math.PI) / 180;

/* Each layer is drawn again only when its own part of the model changes, so dragging one thing on a large plan stays quick. */
const Rooms = memo(function Rooms({ rooms }: { rooms: FloorModel["rooms"] }) {
  return rooms.map((r) => {
    const [x, y] = middleOf(r.outline);
    return (
      <g key={r.id} data-k="room" data-id={r.id}>
        <polygon points={points(r.outline)} fill={ROOM_TINT[r.kind]} fillOpacity={0.16} stroke={ROOM_TINT[r.kind]} strokeWidth={0.6} />
        {r.name ? <text x={x} y={y} textAnchor="middle" fontSize={7} fill="#0F172A" pointerEvents="none">{r.name}</text> : null}
      </g>
    );
  });
});
const Walls = memo(function Walls({ walls }: { walls: FloorModel["walls"] }) {
  return walls.map((w) => (
    <g key={w.id} data-k="wall" data-id={w.id}>
      <line x1={w.a[0]} y1={w.a[1]} x2={w.b[0]} y2={w.b[1]} stroke="transparent" strokeWidth={Math.max(5, w.t)} />
      <line x1={w.a[0]} y1={w.a[1]} x2={w.b[0]} y2={w.b[1]} stroke={WALL_INK[w.kind]} strokeWidth={Math.max(0.9, w.t)} />
    </g>
  ));
});
const Doors = memo(function Doors({ doors }: { doors: FloorModel["doors"] }) {
  return doors.map((d) => {
    const closed: Pt = [d.x + Math.cos(rad(d.turn)) * d.w, d.y + Math.sin(rad(d.turn)) * d.w];
    const open: Pt = [d.x + Math.cos(rad(d.turn + 90 * d.side)) * d.w, d.y + Math.sin(rad(d.turn + 90 * d.side)) * d.w];
    return (
      <g key={d.id} data-k="door" data-id={d.id}>
        <polygon points={points([[d.x, d.y], closed, open])} fill="#B45309" fillOpacity={0.15} />
        <path d={`M${d.x},${d.y}L${open[0]},${open[1]}A${d.w},${d.w} 0 0 ${d.side === 1 ? 0 : 1} ${closed[0]},${closed[1]}`} fill="none" stroke="#B45309" strokeWidth={1} />
      </g>
    );
  });
});
const BOX_INK = { column: "#64748B", stairs: "#7C3AED", lift: "#CA8A04", table: "#A16207" } as const;
const Boxes = memo(function Boxes({ k, list }: { k: keyof typeof BOX_INK; list: { id: string; x: number; y: number; w: number; d: number; round?: true }[] }) {
  return list.map((b) => (
    <rect key={b.id} data-k={k} data-id={b.id} x={b.x - b.w / 2} y={b.y - b.d / 2} width={b.w} height={b.d} rx={b.round ? Math.min(b.w, b.d) / 2 : 0.6} fill={BOX_INK[k]} fillOpacity={k === "table" ? 0.35 : 0.55} stroke={BOX_INK[k]} strokeWidth={0.6} />
  ));
});
const Seats = memo(function Seats({ k, list, size }: { k: "seat" | "person"; list: { id: string; x: number; y: number; face: number; person?: true }[]; size: number }) {
  return list.map((s) => (
    <g key={s.id} data-k={k} data-id={s.id}>
      <circle cx={s.x} cy={s.y} r={size * 0.42} fill={k === "person" || s.person ? "#2563EB" : "#E2E8F0"} fillOpacity={0.85} stroke="#1E3A8A" strokeWidth={0.4} />
      <line x1={s.x} y1={s.y} x2={s.x + Math.cos(rad(s.face)) * size * 0.6} y2={s.y + Math.sin(rad(s.face)) * size * 0.6} stroke="#1E3A8A" strokeWidth={0.7} />
    </g>
  ));
});
const Zones = memo(function Zones({ zones }: { zones: ModelZone[] }) {
  return zones.map((z) => (
    <g key={z.id} pointerEvents="none">
      <polygon points={points(z.shape)} fill={z.color} fillOpacity={0.07} stroke={z.color} strokeWidth={1.4} strokeDasharray={z.by === "drawn" ? undefined : "4 3"} />
      <text x={z.middle[0]} y={z.middle[1]} textAnchor="middle" fontSize={9} fontWeight={700} fill="#0F172A" stroke="#FFFFFF" strokeWidth={2} paintOrder="stroke">{z.name}</text>
    </g>
  ));
});

type Drag =
  | { how: "pan"; from: [number, number]; view: View }
  | { how: "move"; from: Pt; base: FloorModel; parts: Part[]; moved: boolean }
  | { how: "corner"; base: FloorModel; part: Part; index: number; moved: boolean }
  | { how: "end"; base: FloorModel; id: string; end: "a" | "b"; moved: boolean }
  | { how: "size"; base: FloorModel; part: Part; moved: boolean }
  | { how: "draw"; from: Pt }
  | { how: "frame"; from: Pt; add: boolean };
interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The floor's plan seen from above: its own picture with the model drawn over it, in the same proportions. Parts are
 * selected with a press or a drawn frame, moved by dragging, and reshaped by their handles; the wheel zooms.
 */
export function PlanCanvas({ model, image, tool, roomWalls, placing, selected, corner, zones, markers, shown, locked, onSelect, onCorner, onDraw, onDone, onAdd }: {
  model: FloorModel;
  image: string;
  tool: Tool;
  /** A drawn room gets partitions round it. */
  roomWalls: boolean;
  /** The piece of equipment whose place is being picked. */
  placing: string | null;
  selected: Part[];
  corner: number | null;
  zones: ModelZone[];
  /** Every piece of equipment with a place: where it was put, or the room its name gives (`sure` false). */
  markers: { id: string; label: string; short: string; at: Pt; sure: boolean }[];
  shown: Shown;
  locked: boolean;
  onSelect: (parts: Part[]) => void;
  onCorner: (index: number | null) => void;
  /** The model while something is dragged. */
  onDraw: (next: FloorModel) => void;
  /** A drag ended: `base` is the model before it, for Undo. */
  onDone: (base: FloorModel) => void;
  onAdd: (next: FloorModel, part: Part | null) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [view, setView] = useState<View>(() => ({ x: -20, y: -20, w: MODEL_W + 40, h: model.height + 40 }));
  const [line, setLine] = useState<{ a: Pt; b: Pt; box: boolean } | null>(null);
  const [scale, setScale] = useState(1);

  /** A place on the screen, in the model's units. */
  const at = useCallback((e: { clientX: number; clientY: number }): Pt => {
    const m = svg.current?.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  }, []);
  // Handles and lines keep their size on the screen at every zoom.
  useEffect(() => {
    const m = svg.current?.getScreenCTM();
    if (m && m.a > 0) setScale(1 / m.a);
  }, [view]);
  const zoom = useCallback((k: number, on?: Pt) => setView((v) => {
    const w = Math.min((MODEL_W + 40) * 1.5, Math.max(40, v.w * k));
    const f = w / v.w;
    const [cx, cy] = on ?? [v.x + v.w / 2, v.y + v.h / 2];
    return { x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f, w, h: v.h * f };
  }), []);
  // The wheel zooms the plan only, never the browser's page.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.004), at(e));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoom, at]);

  const down = (e: ReactPointerEvent<SVGSVGElement>) => {
    const p = at(e);
    const start = (d: Drag) => {
      drag.current = d;
      svg.current?.setPointerCapture(e.pointerId);
    };
    if (e.button === 1 || tool === "pan") return start({ how: "pan", from: [e.clientX, e.clientY], view });
    if (e.button !== 0 || locked) return;
    const hit = (e.target as Element).closest("[data-handle],[data-k]");
    const only = selected.length === 1 ? selected[0] : null;
    if (tool === "equipment") {
      if (placing) onAdd({ ...model, equipment: { ...model.equipment, [placing]: { ...model.equipment[placing], x: p[0], y: p[1] } } }, { k: "equipment", id: placing });
      return;
    }
    if (tool === "wall" || tool === "room") {
      const from = tool === "wall" ? snap(model, p, 7 * scale) : p;
      setLine({ a: from, b: from, box: tool === "room" });
      return start({ how: "draw", from });
    }
    if (tool !== "select") {
      const id = newId();
      const { seat } = model;
      if (tool === "door") return onAdd(addDoor(model, p, id), { k: "door", id });
      if (tool === "column") return onAdd({ ...model, columns: [...model.columns, { id, x: p[0], y: p[1], w: seat * 1.2, d: seat * 1.2 }] }, { k: "column", id });
      if (tool === "stairs") return onAdd({ ...model, stairs: [...model.stairs, { id, x: p[0], y: p[1], w: seat * 7, d: seat * 4, along: "x", steps: 11 }] }, { k: "stairs", id });
      if (tool === "lift") return onAdd({ ...model, lifts: [...model.lifts, { id, x: p[0], y: p[1], w: seat * 3, d: seat * 3 }] }, { k: "lift", id });
      if (tool === "seat") return onAdd({ ...model, seats: [...model.seats, { id, x: p[0], y: p[1], face: 270, table: null, person: true }] }, { k: "seat", id });
      if (tool === "person") return onAdd({ ...model, people: [...model.people, { id, x: p[0], y: p[1], face: 90 }] }, { k: "person", id });
      const made = addTable(model, tool, p);
      return onAdd(made.model, { k: "table", id: made.id });
    }
    const handle = hit?.getAttribute("data-handle");
    if (handle && only) {
      const index = Number(hit?.getAttribute("data-index") ?? 0);
      if (handle === "corner") {
        onCorner(index);
        return start({ how: "corner", base: model, part: only, index, moved: false });
      }
      if (handle === "add") {
        const next = addCorner(model, only, index);
        onAdd(next, only);
        onCorner(index + 1);
        return;
      }
      if (handle === "a" || handle === "b") return start({ how: "end", base: model, id: only.id, end: handle, moved: false });
      if (handle === "size") return start({ how: "size", base: model, part: only, moved: false });
    }
    onCorner(null);
    const k = hit?.getAttribute("data-k") as Part["k"] | null;
    const id = hit?.getAttribute("data-id");
    if (!k || !id) return start({ how: "frame", from: p, add: e.shiftKey });
    const already = selected.some((s) => s.k === k && s.id === id);
    if (e.shiftKey) return onSelect(already ? selected.filter((s) => !(s.k === k && s.id === id)) : [...selected, { k, id }]);
    const parts = already ? selected : [{ k, id }];
    if (!already) onSelect(parts);
    // The floor's boundary is changed by its corners; it is not dragged away as a whole. A room is dragged once it is selected.
    if (k === "boundary" || (k === "room" && !already)) return;
    start({ how: "move", from: p, base: model, parts, moved: false });
  };

  const go = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    if (d.how === "pan") {
      const k = scale;
      setView({ ...d.view, x: d.view.x - (e.clientX - d.from[0]) * k, y: d.view.y - (e.clientY - d.from[1]) * k });
      return;
    }
    const p = at(e);
    if (d.how === "draw") return setLine({ a: d.from, b: tool === "wall" ? snap(model, p, 7 * scale, d.from) : p, box: tool === "room" });
    if (d.how === "frame") return setLine({ a: d.from, b: p, box: true });
    if (d.how === "move") {
      const [dx, dy] = [p[0] - d.from[0], p[1] - d.from[1]];
      // A press that shakes a little is not a move.
      if (!d.moved && Math.hypot(dx, dy) < 3 * scale) return;
      d.moved = true;
      return onDraw(move(d.base, d.parts, dx, dy));
    }
    d.moved = true;
    if (d.how === "corner") return onDraw(moveCorner(d.base, d.part, d.index, snap(d.base, p, 5 * scale)));
    if (d.how === "end") {
      const wall = d.base.walls.find((w) => w.id === d.id);
      return onDraw(moveEnd(d.base, d.id, d.end, snap(d.base, p, 7 * scale, wall?.[d.end === "a" ? "b" : "a"], d.id)));
    }
    if (d.part.k === "column" || d.part.k === "stairs" || d.part.k === "lift" || d.part.k === "table") onDraw(sizeBox(d.base, d.part.k, d.part.id, p));
  };

  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.how === "draw") {
      const b = line?.b ?? d.from;
      setLine(null);
      const [w, h] = [Math.abs(b[0] - d.from[0]), Math.abs(b[1] - d.from[1])];
      if (tool === "wall" && Math.hypot(w, h) > 3) {
        const id = newId();
        onAdd({ ...model, walls: [...model.walls, { id, a: d.from, b, t: Math.max(1, model.seat * 0.25), kind: "solid" }] }, { k: "wall", id });
      } else if (tool === "room" && w > 5 && h > 5) {
        const made = addRoom(model, d.from, b, roomWalls);
        onAdd(made.model, { k: "room", id: made.id });
      }
    } else if (d.how === "frame") {
      const b = line?.b ?? d.from;
      setLine(null);
      const found = Math.hypot(b[0] - d.from[0], b[1] - d.from[1]) > 4 * scale ? partsIn(model, d.from, b, shown) : [];
      onSelect(d.add ? [...selected, ...found.filter((f) => !selected.some((s) => s.k === f.k && s.id === f.id))] : found);
    } else if (d.how !== "pan" && d.moved) onDone(d.base);
  };

  const only = selected.length === 1 ? selected[0] : null;
  const ring = only?.k === "boundary" ? model.outline : only?.k === "room" ? model.rooms.find((r) => r.id === only.id)?.outline : undefined;
  const wall = only?.k === "wall" ? model.walls.find((w) => w.id === only.id) : undefined;
  const box = only && (only.k === "column" || only.k === "stairs" || only.k === "lift" || only.k === "table") ? (partOf(model, only) as { x: number; y: number; w: number; d: number } | undefined) : undefined;
  const r = 5 * scale;
  /** The mark round a selected part. */
  const mark = (p: Part) => {
    const key = `${p.k}:${p.id}`;
    const look = { fill: "none", stroke: "#DC2626", strokeWidth: 1.8 * scale, pointerEvents: "none" as const };
    if (p.k === "boundary") return <polygon key={key} points={points(model.outline)} {...look} />;
    if (p.k === "equipment") {
      const m = markers.find((x) => x.id === p.id);
      return m ? <circle key={key} cx={m.at[0]} cy={m.at[1]} r={13 * scale} {...look} /> : null;
    }
    const e = partOf(model, p);
    if (!e) return null;
    if (p.k === "room") return <polygon key={key} points={points((e as FloorModel["rooms"][number]).outline)} {...look} />;
    if (p.k === "wall") {
      const w = e as FloorModel["walls"][number];
      return <line key={key} x1={w.a[0]} y1={w.a[1]} x2={w.b[0]} y2={w.b[1]} {...look} strokeWidth={Math.max(w.t, 3 * scale)} strokeOpacity={0.6} />;
    }
    const b = e as unknown as { x: number; y: number; w?: number; d?: number };
    if (p.k !== "door" && b.w && b.d) return <rect key={key} x={b.x - b.w / 2 - scale} y={b.y - b.d / 2 - scale} width={b.w + 2 * scale} height={b.d + 2 * scale} {...look} />;
    return <circle key={key} cx={b.x} cy={b.y} r={model.seat * 0.6 + scale} {...look} />;
  };

  return (
    <div className="me-plan" data-tool={tool}>
      <svg ref={svg} data-testid="me-canvas" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet" onPointerDown={down} onPointerMove={go} onPointerUp={up} onPointerCancel={up} role="application" aria-label="Plan of the floor">
        <rect x={0} y={0} width={MODEL_W} height={model.height} fill="#FFFFFF" />
        {shown.picture ? <image href={image} x={0} y={0} width={MODEL_W} height={model.height} preserveAspectRatio="none" opacity={0.45} /> : null}
        {shown.rooms ? <Rooms rooms={model.rooms} /> : null}
        {shown.zones ? <Zones zones={zones} /> : null}
        {shown.building ? (
          <>
            <g data-k="boundary" data-id="boundary">
              <polygon points={points(model.outline)} fill="none" stroke="transparent" strokeWidth={8} pointerEvents="stroke" />
              <polygon points={points(model.outline)} fill="none" stroke="#DB2777" strokeWidth={1.6} strokeDasharray="7 4" pointerEvents="stroke" />
            </g>
            <Walls walls={model.walls} />
            <Boxes k="stairs" list={model.stairs} />
            <Boxes k="lift" list={model.lifts} />
            <Boxes k="column" list={model.columns} />
            <Doors doors={model.doors} />
          </>
        ) : null}
        {shown.furniture ? (
          <>
            <Boxes k="table" list={model.tables} />
            <Seats k="seat" list={model.seats} size={model.seat} />
            <Seats k="person" list={model.people} size={model.seat} />
          </>
        ) : null}
        {selected.map(mark)}
        {shown.equipment ? markers.map((m) => (
          <g key={m.id} data-k="equipment" data-id={m.id} data-sure={m.sure} data-testid={`me-marker-${m.id}`}>
            <title>{m.label}{m.sure ? "" : " (in the room its name gives)"}</title>
            <circle cx={m.at[0]} cy={m.at[1]} r={9 * scale} fill={m.sure ? "#0F766E" : "#FFFFFF"} stroke="#0F766E" strokeWidth={1.6 * scale} strokeDasharray={m.sure ? undefined : `${2 * scale} ${2 * scale}`} />
            <text x={m.at[0]} y={m.at[1] + 3 * scale} textAnchor="middle" fontSize={8 * scale} fontWeight={700} fill={m.sure ? "#FFFFFF" : "#0F766E"} pointerEvents="none">{m.short}</text>
          </g>
        )) : null}
        {ring && tool === "select" ? (
          <>
            {ring.map((p, i) => {
              const q = ring[(i + 1) % ring.length];
              return Math.hypot(p[0] - q[0], p[1] - q[1]) > r * 5 ? <circle key={`add-${i}`} data-handle="add" data-index={i} cx={(p[0] + q[0]) / 2} cy={(p[1] + q[1]) / 2} r={r * 0.7} fill="#FFFFFF" stroke="#DC2626" strokeWidth={scale} className="me-handle"><title>Add a corner here</title></circle> : null;
            })}
            {ring.map((p, i) => <circle key={`corner-${i}`} data-handle="corner" data-index={i} data-testid={`me-corner-${i}`} cx={p[0]} cy={p[1]} r={r} fill={corner === i ? "#DC2626" : "#FFFFFF"} stroke="#DC2626" strokeWidth={1.6 * scale} className="me-handle" />)}
          </>
        ) : null}
        {wall && tool === "select" ? (["a", "b"] as const).map((end) => <circle key={end} data-handle={end} data-testid={`me-end-${end}`} cx={wall[end][0]} cy={wall[end][1]} r={r} fill="#FFFFFF" stroke="#DC2626" strokeWidth={1.6 * scale} className="me-handle" />) : null}
        {box && tool === "select" ? <rect data-handle="size" data-testid="me-size" x={box.x + box.w / 2 - r * 0.8} y={box.y + box.d / 2 - r * 0.8} width={r * 1.6} height={r * 1.6} fill="#FFFFFF" stroke="#DC2626" strokeWidth={1.6 * scale} className="me-handle" /> : null}
        {line ? line.box ? <rect x={Math.min(line.a[0], line.b[0])} y={Math.min(line.a[1], line.b[1])} width={Math.abs(line.b[0] - line.a[0])} height={Math.abs(line.b[1] - line.a[1])} fill="#2563EB" fillOpacity={0.1} stroke="#2563EB" strokeWidth={1.4 * scale} pointerEvents="none" /> : <line x1={line.a[0]} y1={line.a[1]} x2={line.b[0]} y2={line.b[1]} stroke="#2563EB" strokeWidth={2.4 * scale} pointerEvents="none" /> : null}
      </svg>
      <div className="me-zoom">
        <button type="button" onClick={() => zoom(0.75)} aria-label="Zoom in">+</button>
        <button type="button" onClick={() => zoom(1.34)} aria-label="Zoom out">−</button>
        <button type="button" data-testid="me-fit" onClick={() => { const b = boundsOf(model.outline); const pad = 20; setView({ x: b.x0 - pad, y: b.y0 - pad, w: b.x1 - b.x0 + 2 * pad, h: b.y1 - b.y0 + 2 * pad }); }}>Fit</button>
      </div>
    </div>
  );
}
