"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { DESIGN_AREA_MAX, DESIGN_LABEL_MAX, DESIGN_OUTLINE_MAX, DESIGN_READINGS, type DesignArea, type DesignBox, type DesignReading, type DesignSlot, type FloorDesign } from "@/services/dashboard/design";
import type { Floor4Layout, Floor4Mapping } from "@/services/dashboard/floor4";

type Point = [number, number];
type Drag =
  | { kind: "corner"; id: string; index: number }
  | { kind: "name"; id: string; dx: number; dy: number }
  | { kind: "slot"; id: string; reading: DesignReading; dx: number; dy: number }
  | { kind: "size"; id: string; reading: DesignReading }
  | { kind: "zone"; id: string; from: Point };

const READING_NAME: Record<DesignReading, string> = { temperature: "Temperature", humidity: "Humidity" };
const READING_COLOR: Record<DesignReading, string> = { temperature: "#D92D20", humidity: "#1570EF" };
const NEW_ZONE_COLOR = "#E5F0FE";
const field = "min-w-0 flex-1 rounded border border-[#CBD5E2] bg-white px-2 py-1 text-[13.5px] text-[#192839] outline-none focus:border-[#2F55D4] focus:shadow-[0_0_0_3px_rgba(47,85,212,0.15)]";
const chip = "cursor-pointer rounded border border-[#CBD5E2] bg-white px-2 py-0.5 font-semibold text-[#2F55D4] hover:bg-[#E6EBFA] disabled:cursor-not-allowed disabled:opacity-50";
const tenth = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);
const clone = (areas: DesignArea[]): DesignArea[] => JSON.parse(JSON.stringify(areas)) as DesignArea[];

/** A strong colour of a zone's light tint, to draw its boundary in: the tint's hue, darker. */
function strong(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d < 6) return "#475467";
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `hsl(${Math.round(h * 60)} 72% 40%)`;
}

/** The smallest box around a boundary. */
function boundsOf(points: Point[]): DesignBox {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** An area moved as one: its name, its boundary and its reading boxes. */
function moved(a: DesignArea, dx: number, dy: number): DesignArea {
  const box = (b: DesignBox) => ({ ...b, x: tenth(b.x + dx), y: tenth(b.y + dy) });
  return {
    ...a,
    box: box(a.box),
    ...(a.zone ? { zone: { ...a.zone, outline: a.zone.outline.map(([x, y]) => [tenth(x + dx), tenth(y + dy)] as Point) } } : {}),
    ...(a.slots ? { slots: Object.fromEntries(Object.entries(a.slots).map(([k, s]) => [k, { ...s, box: box(s.box) }])) } : {}),
  };
}

/**
 * EDIT FLOOR LAYOUT of a floor drawn from its design: the zones of its plan. The picture is read on the server for
 * its coloured zones, the name of each and the boxes drawn in it for its temperature and humidity (at once when no
 * zone was read yet); the user checks them, moves a corner of a boundary, draws a zone again or adds one, renames it
 * and places, moves, resizes or removes its reading boxes. The page writes each value in its box and opens a zone's
 * pop-up from anywhere in it. Saved for this floor only; the devices and sensors are mapped with EDIT.
 */
export function DesignZonesEdit({ api, name, design, image, onSaved, onClose }: { api: string; name: string; design: FloorDesign & { plan: DesignBox }; image: string | null; onSaved: (layout: Floor4Layout, mapping: Floor4Mapping) => void; onClose: () => void }) {
  const plan = design.plan;
  const [areas, setAreas] = useState<DesignArea[]>(() => clone(design.areas));
  const [selected, setSelected] = useState<string | null>(null);
  const [drawing, setDrawing] = useState<{ id: string; points: Point[] } | null>(null);
  const [busy, setBusy] = useState<"" | "reading" | "saving">("");
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const [changed, setChanged] = useState(false);
  // Design units per pixel of the screen, for handles of one size on any screen.
  const [unit, setUnit] = useState(1);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const added = useRef(0);
  const fresh = useRef(new Set<string>());

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setUnit(plan.w / w);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [plan.w]);

  const change = (fn: (list: DesignArea[]) => DesignArea[]) => {
    setAreas(fn);
    setChanged(true);
    setError("");
  };
  const update = (id: string, fn: (a: DesignArea) => DesignArea) => change((list) => list.map((a) => (a.id === id ? fn(a) : a)));
  const setSlot = (id: string, reading: DesignReading, slot: DesignSlot | null) =>
    update(id, (a) => {
      const slots = { ...a.slots };
      if (slot) slots[reading] = slot;
      else delete slots[reading];
      return { ...a, slots: Object.keys(slots).length ? slots : undefined };
    });

  /** Where the pointer is on the plan, in the design's units. */
  const at = (e: { clientX: number; clientY: number }): Point => {
    const rect = svg.current!.getBoundingClientRect();
    return [tenth(clamp(plan.x + ((e.clientX - rect.left) / rect.width) * plan.w, plan.x, plan.x + plan.w)), tenth(clamp(plan.y + ((e.clientY - rect.top) / rect.height) * plan.h, plan.y, plan.y + plan.h))];
  };

  const read = useCallback(async () => {
    setBusy("reading");
    setError("");
    setNotes([]);
    try {
      const res = await fetch(`${api}/design-zones`, { method: "POST", cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || `The zones could not be read (HTTP ${res.status}).`);
      const found = json.data.areas as DesignArea[];
      setAreas(found);
      setChanged(true);
      setSelected(null);
      setDrawing(null);
      const slots = found.reduce((n, a) => n + Object.keys(a.slots ?? {}).length, 0);
      setNotes([
        found.some((a) => a.zone) ? `${found.filter((a) => a.zone).length} zones and ${slots} reading boxes were found on the plan. Check them, then save.` : "No coloured zone was found on the plan: add the zones with “Add zone”.",
        ...((json.data.notes as string[] | undefined) ?? []),
      ]);
    } catch (e) {
      setError((e as Error).message || "The zones could not be read.");
    } finally {
      setBusy("");
    }
  }, [api]);

  // A plan with no zone yet is read at once.
  const autoRead = useRef(false);
  useEffect(() => {
    if (autoRead.current || !image || design.areas.some((a) => a.zone)) return;
    const timer = setTimeout(() => {
      autoRead.current = true;
      void read();
    }, 0);
    return () => clearTimeout(timer);
  }, [image, design.areas, read]);

  const finish = useCallback(() => {
    if (!drawing || drawing.points.length < 3) return;
    const { id, points } = drawing;
    const outline = points.slice(0, DESIGN_OUTLINE_MAX);
    change((list) =>
      list.map((a) => {
        if (a.id !== id) return a;
        const zone = { color: a.zone?.color ?? NEW_ZONE_COLOR, outline };
        if (!fresh.current.has(id)) return { ...a, zone };
        // A new zone's name is written at its top left corner.
        const b = boundsOf(outline);
        return { ...a, zone, box: { x: tenth(b.x + Math.min(12, b.w * 0.05)), y: tenth(b.y + Math.min(10, b.h * 0.05)), w: a.box.w, h: a.box.h } };
      }),
    );
    setDrawing(null);
  }, [drawing]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (drawing) setDrawing(null);
        else if (!busy) onClose();
      } else if (e.key === "Enter" && drawing && (e.target as HTMLElement | null)?.tagName !== "INPUT") finish();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, busy, drawing, finish]);

  const start = (e: ReactPointerEvent, d: Drag) => {
    if (drawing || busy) return;
    e.stopPropagation();
    svg.current?.setPointerCapture(e.pointerId);
    drag.current = d;
    setSelected(d.id);
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = at(e);
    if (d.kind === "corner") update(d.id, (a) => (a.zone ? { ...a, zone: { ...a.zone, outline: a.zone.outline.map((p, i) => (i === d.index ? [x, y] : p)) } } : a));
    else if (d.kind === "name") update(d.id, (a) => ({ ...a, box: { ...a.box, x: tenth(x - d.dx), y: tenth(y - d.dy) } }));
    else if (d.kind === "zone") {
      const [dx, dy] = [x - d.from[0], y - d.from[1]];
      if (!dx && !dy) return;
      d.from = [x, y];
      update(d.id, (a) => moved(a, dx, dy));
    } else
      update(d.id, (a) => {
        const s = a.slots?.[d.reading];
        if (!s) return a;
        const box = d.kind === "slot" ? { ...s.box, x: tenth(x - d.dx), y: tenth(y - d.dy) } : { ...s.box, w: tenth(Math.max(12 * unit, x - s.box.x)), h: tenth(Math.max(8 * unit, y - s.box.y)) };
        return { ...a, slots: { ...a.slots, [d.reading]: { box, textX: tenth(Math.min(s.textX, box.w - 8 * unit)) } } };
      });
  };
  const end = () => {
    drag.current = null;
  };

  const addZone = () => {
    if (areas.length >= DESIGN_AREA_MAX) return setError(`A floor can have at most ${DESIGN_AREA_MAX} zones and names.`);
    const id = `new-${++added.current}`;
    fresh.current.add(id);
    const taken = new Set(areas.map((a) => a.name.toLowerCase()));
    let n = areas.filter((a) => a.zone).length + 1;
    while (taken.has(`zone ${n}`)) n++;
    const h = areas[0]?.box.h ?? Math.max(10, plan.h * 0.02);
    const zoneName = `Zone ${n}`;
    change((list) => [...list, { id, name: zoneName, box: { x: plan.x + plan.w / 2, y: plan.y + plan.h / 2, w: tenth(zoneName.length * h * 0.6), h }, showName: true }]);
    setSelected(id);
    setDrawing({ id, points: [] });
  };

  const addSlot = (a: DesignArea, reading: DesignReading) => {
    // The size of the plan's other boxes; else a box of the plan's own size.
    const like = areas.flatMap((o) => DESIGN_READINGS.flatMap((k) => (o.slots?.[k] ? [{ k, s: o.slots[k]! }] : [])));
    const model = like.find((l) => l.k === reading)?.s ?? like[0]?.s;
    const w = model?.box.w ?? tenth(plan.w * 0.075);
    const h = model?.box.h ?? tenth(plan.w * 0.026);
    const where = a.zone ? boundsOf(a.zone.outline) : { x: a.box.x, y: a.box.y + a.box.h * 2, w: a.box.w, h: h * 3 };
    const cx = where.x + where.w / 2;
    const cy = where.y + where.h / 2;
    setSlot(a.id, reading, { box: { x: tenth(cx - w / 2), y: tenth(reading === "humidity" ? cy - h - 3 : cy + 3), w, h }, textX: model?.textX ?? tenth(Math.min(6, w * 0.1)) });
    setSelected(a.id);
  };

  const save = async () => {
    const unnamed = areas.find((a) => !a.name.trim());
    if (unnamed) return setError("Give every zone a name.");
    if (drawing) return setError("Finish the boundary you are drawing first, or press Esc.");
    setBusy("saving");
    setError("");
    try {
      const res = await fetch(`${api}/design-zones`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ areas: areas.map(({ id, name: n, box, zone, slots, showName }) => ({ id, name: n.trim(), box, zone, slots, showName: !!showName })) }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || `The zones could not be saved (HTTP ${res.status}).`);
      onSaved(json.data.layout as Floor4Layout, json.data.mapping as Floor4Mapping);
      onClose();
    } catch (e) {
      setError((e as Error).message || "The zones could not be saved.");
      setBusy("");
    }
  };

  const handle = 5 * unit;
  const zones = areas.filter((a) => a.zone).length;
  return (
    <div data-testid="design-zones-overlay" className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(25,40,57,0.45)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy && !drawing) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="design-zones-title" data-testid="design-zones-edit" data-zones={zones} data-areas={areas.length} className="flex max-h-full w-full max-w-[1320px] flex-col overflow-hidden rounded-lg bg-white text-[#192839] shadow-[0_12px_40px_rgba(25,40,57,0.25)]">
        <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[#CBD5E2] px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <h2 id="design-zones-title" className="text-[17px] font-semibold leading-tight">Edit floor layout · {name}</h2>
            <p className="text-[12.5px] text-[#40566D]">The zones of the floor plan and the boxes in which their temperature and humidity are written. A press anywhere in a zone opens its pop-up.</p>
          </div>
          <button type="button" data-testid="design-zones-read" onClick={() => void read()} disabled={!!busy || !image} title={image ? "Find the coloured zones, their names and their reading boxes on the picture" : "This floor has no picture of its plan"} className="cursor-pointer rounded border border-[#2F55D4] bg-white px-3 py-1.5 text-[13px] font-semibold text-[#2F55D4] hover:bg-[#E6EBFA] disabled:cursor-not-allowed disabled:opacity-50">
            {busy === "reading" ? "Reading the picture…" : "Read zones from the picture"}
          </button>
          <button type="button" aria-label="Close" data-testid="design-zones-close" onClick={onClose} disabled={!!busy} className="shrink-0 cursor-pointer rounded px-2 py-1 text-[16px] text-[#40566D] hover:bg-[#F1F5FA]">✕</button>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-auto lg:grid-cols-[minmax(0,1fr)_340px] lg:overflow-hidden">
          <div className="min-h-0 min-w-0 overflow-auto p-4">
            {drawing ? (
              <div role="status" data-testid="design-zones-drawing" className="mb-2 flex flex-wrap items-center gap-2 rounded border border-[#B2CCFF] bg-[#EFF4FF] px-3 py-1.5 text-[12.5px] text-[#1E3A8A]">
                <span className="min-w-0 flex-1">Press each corner of the zone on the plan ({drawing.points.length} so far). Press the first corner, or Finish, to close it; Esc stops.</span>
                <button type="button" data-testid="design-zones-undo" disabled={!drawing.points.length} onClick={() => setDrawing({ ...drawing, points: drawing.points.slice(0, -1) })} className={chip}>Undo corner</button>
                <button type="button" data-testid="design-zones-finish" disabled={drawing.points.length < 3} onClick={finish} className={chip}>Finish</button>
                <button type="button" onClick={() => setDrawing(null)} className={chip}>Stop</button>
              </div>
            ) : (
              <p className="mb-2 text-[12.5px] text-[#40566D]">Press a zone to choose it, then drag its corners, its name or its boxes; drag inside it to move it all. Double-press a corner to remove it; press a small dot on a side to add one.</p>
            )}
            <div className="relative w-full overflow-hidden rounded border border-[#CBD5E2] bg-[#F1F5FA]" style={{ aspectRatio: `${plan.w} / ${plan.h}` }}>
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element -- the floor's own picture, served by this app's API
                <img src={image} alt={`Floor plan of ${name}`} draggable={false} className="absolute inset-0 block h-full w-full select-none" />
              ) : null}
              <svg
                ref={svg}
                data-testid="design-zones-canvas"
                viewBox={`${plan.x} ${plan.y} ${plan.w} ${plan.h}`}
                preserveAspectRatio="none"
                className="absolute inset-0 h-full w-full touch-none select-none"
                onPointerMove={onMove}
                onPointerUp={end}
                onPointerCancel={end}
              >
                <rect x={plan.x} y={plan.y} width={plan.w} height={plan.h} fill="transparent" onPointerDown={() => setSelected(null)} />
                {areas.map((a) => {
                  const on = selected === a.id;
                  const color = a.zone ? strong(a.zone.color) : "#475467";
                  return (
                    <g key={a.id} data-testid={`design-zones-area-${a.id}`} data-selected={on}>
                      {a.zone ? (
                        <polygon
                          data-testid={`design-zones-zone-${a.id}`}
                          points={a.zone.outline.map(([x, y]) => `${x},${y}`).join(" ")}
                          fill={color}
                          fillOpacity={on ? 0.16 : 0.03}
                          stroke={color}
                          strokeWidth={on ? 2.5 : 1.5}
                          strokeDasharray={on ? undefined : "6 3"}
                          vectorEffect="non-scaling-stroke"
                          style={{ cursor: on ? "move" : "pointer" }}
                          onPointerDown={(e) => start(e, { kind: "zone", id: a.id, from: at(e) })}
                        >
                          <title>{a.name}</title>
                        </polygon>
                      ) : null}
                      <rect
                        data-testid={`design-zones-label-${a.id}`}
                        x={a.box.x - 2 * unit}
                        y={a.box.y - 2 * unit}
                        width={a.box.w + 4 * unit}
                        height={a.box.h + 4 * unit}
                        fill={on ? "rgba(47,85,212,0.12)" : "transparent"}
                        stroke={on ? "#2F55D4" : color}
                        strokeWidth={1}
                        strokeDasharray="3 2"
                        vectorEffect="non-scaling-stroke"
                        style={{ cursor: "move" }}
                        onPointerDown={(e) => {
                          const [x, y] = at(e);
                          start(e, { kind: "name", id: a.id, dx: x - a.box.x, dy: y - a.box.y });
                        }}
                      >
                        <title>{`${a.name}: drag to move the name`}</title>
                      </rect>
                      {a.showName ? (
                        <text x={a.box.x} y={a.box.y + a.box.h * 0.82} fontSize={a.box.h} fontWeight={600} fill="#344054" pointerEvents="none">
                          {a.name}
                        </text>
                      ) : null}
                      {DESIGN_READINGS.map((k) => {
                        const s = a.slots?.[k];
                        if (!s) return null;
                        return (
                          <g key={k}>
                            <rect
                              data-testid={`design-zones-slot-${a.id}-${k}`}
                              x={s.box.x}
                              y={s.box.y}
                              width={s.box.w}
                              height={s.box.h}
                              fill={READING_COLOR[k]}
                              fillOpacity={on ? 0.16 : 0.08}
                              stroke={READING_COLOR[k]}
                              strokeWidth={on ? 2 : 1.5}
                              vectorEffect="non-scaling-stroke"
                              style={{ cursor: "move" }}
                              onPointerDown={(e) => {
                                const [x, y] = at(e);
                                start(e, { kind: "slot", id: a.id, reading: k, dx: x - s.box.x, dy: y - s.box.y });
                              }}
                            >
                              <title>{`${a.name} · ${READING_NAME[k]}: its value is written in this box`}</title>
                            </rect>
                            <line x1={s.box.x + s.textX} x2={s.box.x + s.textX} y1={s.box.y + s.box.h * 0.2} y2={s.box.y + s.box.h * 0.8} stroke={READING_COLOR[k]} strokeWidth={1} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" pointerEvents="none" />
                            {on ? <rect data-testid={`design-zones-size-${a.id}-${k}`} x={s.box.x + s.box.w - handle} y={s.box.y + s.box.h - handle} width={handle * 2} height={handle * 2} fill="#fff" stroke={READING_COLOR[k]} strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ cursor: "nwse-resize" }} onPointerDown={(e) => start(e, { kind: "size", id: a.id, reading: k })} /> : null}
                          </g>
                        );
                      })}
                      {on && a.zone && !drawing
                        ? a.zone.outline.map(([x, y], i) => {
                            const [nx, ny] = a.zone!.outline[(i + 1) % a.zone!.outline.length];
                            return (
                              <g key={i}>
                                {a.zone!.outline.length < DESIGN_OUTLINE_MAX ? (
                                  <circle
                                    data-testid={`design-zones-mid-${a.id}-${i}`}
                                    cx={(x + nx) / 2}
                                    cy={(y + ny) / 2}
                                    r={handle * 0.6}
                                    fill={color}
                                    fillOpacity={0.7}
                                    style={{ cursor: "copy" }}
                                    onPointerDown={(e) => {
                                      update(a.id, (o) => (o.zone ? { ...o, zone: { ...o.zone, outline: [...o.zone.outline.slice(0, i + 1), [tenth((x + nx) / 2), tenth((y + ny) / 2)], ...o.zone.outline.slice(i + 1)] } } : o));
                                      start(e, { kind: "corner", id: a.id, index: i + 1 });
                                    }}
                                  />
                                ) : null}
                                <circle
                                  data-testid={`design-zones-corner-${a.id}-${i}`}
                                  cx={x}
                                  cy={y}
                                  r={handle}
                                  fill="#fff"
                                  stroke={color}
                                  strokeWidth={2}
                                  vectorEffect="non-scaling-stroke"
                                  style={{ cursor: "grab" }}
                                  onPointerDown={(e) => start(e, { kind: "corner", id: a.id, index: i })}
                                  onDoubleClick={() => update(a.id, (o) => (o.zone && o.zone.outline.length > 3 ? { ...o, zone: { ...o.zone, outline: o.zone.outline.filter((_, j) => j !== i) } } : o))}
                                />
                              </g>
                            );
                          })
                        : null}
                    </g>
                  );
                })}
                {drawing ? (
                  <g data-testid="design-zones-draft">
                    <rect
                      x={plan.x}
                      y={plan.y}
                      width={plan.w}
                      height={plan.h}
                      fill="rgba(25,40,57,0.06)"
                      style={{ cursor: "crosshair" }}
                      onPointerDown={(e) => {
                        const p = at(e);
                        if (drawing.points.length < DESIGN_OUTLINE_MAX) setDrawing({ ...drawing, points: [...drawing.points, p] });
                      }}
                    />
                    <polyline points={drawing.points.map(([x, y]) => `${x},${y}`).join(" ")} fill="rgba(47,85,212,0.12)" stroke="#2F55D4" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" />
                    {drawing.points.map(([x, y], i) => (
                      <circle key={i} cx={x} cy={y} r={i === 0 && drawing.points.length >= 3 ? handle * 1.4 : handle * 0.8} fill={i === 0 ? "#2F55D4" : "#fff"} stroke="#2F55D4" strokeWidth={2} vectorEffect="non-scaling-stroke" style={{ cursor: i === 0 ? "pointer" : "crosshair" }} onPointerDown={i === 0 ? (e) => { e.stopPropagation(); finish(); } : undefined} />
                    ))}
                  </g>
                ) : null}
              </svg>
            </div>
          </div>
          <aside className="flex min-h-0 flex-col border-t border-[#CBD5E2] lg:border-l lg:border-t-0">
            <div className="flex shrink-0 items-center gap-2 px-4 pb-2 pt-3">
              <h3 className="min-w-0 flex-1 text-[14px] font-semibold text-[#2F55D4]">Zones and names ({areas.length})</h3>
              <button type="button" data-testid="design-zones-add" onClick={addZone} disabled={!!busy || !!drawing || areas.length >= DESIGN_AREA_MAX} className="cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-2.5 py-1 text-[12.5px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">+ Add zone</button>
            </div>
            {notes.length ? (
              <ul data-testid="design-zones-notes" className="mx-4 mb-2 list-disc rounded border border-[#B7E4C7] bg-[#ECFDF3] py-1.5 pl-7 pr-3 text-[12px] text-[#067647]">
                {notes.map((n) => <li key={n}>{n}</li>)}
              </ul>
            ) : null}
            <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto px-4 pb-4 text-[12.5px]">
              {areas.length === 0 ? <li className="text-[#646465]">{busy === "reading" ? "Reading the picture…" : "No zone yet. Read them from the picture, or add one."}</li> : null}
              {areas.map((a) => {
                const on = selected === a.id;
                return (
                  <li key={a.id} data-testid={`design-zones-row-${a.id}`} data-name={a.name} data-zone={!!a.zone} data-slots={DESIGN_READINGS.filter((k) => a.slots?.[k]).join(",")} onClick={() => setSelected(a.id)} className={`rounded border p-2.5 ${on ? "border-[#2F55D4] bg-[#F7F9FF]" : "border-[#CBD5E2]"}`}>
                    <div className="flex items-center gap-2">
                      <span aria-hidden className="h-4 w-4 shrink-0 rounded-sm" style={{ background: a.zone?.color ?? "transparent", border: `2px ${a.zone ? "solid" : "dashed"} ${a.zone ? strong(a.zone.color) : "#98A2B3"}` }} />
                      <input aria-label="Name of the zone" data-testid={`design-zones-name-${a.id}`} value={a.name} maxLength={DESIGN_LABEL_MAX} onChange={(e) => { const next = e.target.value; update(a.id, (o) => ({ ...o, name: next, box: o.showName ? { ...o.box, w: tenth(Math.max(next.length, 2) * o.box.h * 0.6) } : o.box })); }} className={field} />
                      <button type="button" aria-label={`Remove ${a.name}`} title="Remove this zone (its mapping goes with it when you save)" data-testid={`design-zones-remove-${a.id}`} onClick={(e) => { e.stopPropagation(); change((list) => list.filter((o) => o.id !== a.id)); if (drawing?.id === a.id) setDrawing(null); }} className="shrink-0 cursor-pointer rounded border border-[#CBD5E2] bg-white px-2 py-0.5 font-semibold text-[#B42318] hover:bg-[#FEF3F2]">✕</button>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[#40566D]">
                      <span className="min-w-0">{a.zone ? `Zone · ${a.zone.outline.length} corners` : "Name only (no zone)"}</span>
                      <button type="button" data-testid={`design-zones-draw-${a.id}`} disabled={!!busy || !!drawing} onClick={() => { setSelected(a.id); setDrawing({ id: a.id, points: [] }); }} className={chip}>{a.zone ? "Draw again" : "Draw zone"}</button>
                      {a.zone ? <input type="color" aria-label={`Colour of ${a.name}`} title="The colour of the zone on the picture" value={a.zone.color.toLowerCase()} onChange={(e) => { const c = e.target.value.toUpperCase(); update(a.id, (o) => (o.zone ? { ...o, zone: { ...o.zone, color: c } } : o)); }} className="h-5 w-7 cursor-pointer rounded border border-[#CBD5E2] bg-white p-0" /> : null}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {DESIGN_READINGS.map((k) =>
                        a.slots?.[k] ? (
                          <span key={k} className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5" style={{ borderColor: READING_COLOR[k], color: READING_COLOR[k] }}>
                            {READING_NAME[k]} box
                            <button type="button" aria-label={`Remove the ${READING_NAME[k].toLowerCase()} box of ${a.name}`} data-testid={`design-zones-slot-remove-${a.id}-${k}`} onClick={() => setSlot(a.id, k, null)} className="cursor-pointer px-0.5 font-semibold hover:text-[#B42318]">✕</button>
                          </span>
                        ) : (
                          <button key={k} type="button" data-testid={`design-zones-add-slot-${a.id}-${k}`} disabled={!!drawing} onClick={() => addSlot(a, k)} className={chip}>+ {READING_NAME[k]} box</button>
                        ),
                      )}
                    </div>
                    <label className="mt-1.5 flex items-center gap-1.5 text-[#40566D]">
                      <input type="checkbox" data-testid={`design-zones-show-name-${a.id}`} checked={!!a.showName} onChange={(e) => { const show = e.target.checked; update(a.id, (o) => ({ ...o, showName: show || undefined })); }} />
                      The page writes the name (it is not on the picture)
                    </label>
                  </li>
                );
              })}
            </ul>
          </aside>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#CBD5E2] px-5 py-3 text-[12.5px] text-[#40566D]">
          {error ? <p role="alert" data-testid="design-zones-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p> : <p className="min-w-0 flex-1">Saved on the server for this floor only. Map each zone’s temperature and humidity sensors with EDIT.</p>}
          <button type="button" data-testid="design-zones-cancel" onClick={onClose} disabled={!!busy} className="cursor-pointer rounded border border-[#CBD5E2] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#192839] hover:bg-[#F1F5FA]">{changed ? "Cancel" : "Close"}</button>
          <button type="button" data-testid="design-zones-save" disabled={!!busy || !changed} onClick={() => void save()} className="cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">
            {busy === "saving" ? "Saving…" : "Save"}
          </button>
        </footer>
      </section>
    </div>
  );
}
