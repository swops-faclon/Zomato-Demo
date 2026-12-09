"use client";

import { useFloor } from "@/components/floors/FloorContext";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { FLOOR4_AREA_MAX, FLOOR4_LAYOUT, FLOOR4_PLAN_VIEW as VIEW, FLOOR4_ZONE_BOX as BOX, FLOOR4_ZONE_COLORS, FLOOR4_ZONE_MAX, FLOOR4_ZONE_NAME_MAX, type Floor4Layout, type Floor4Mapping } from "@/services/dashboard/floor4";
import { Floor4ImageEdit } from "./Floor4ImageEdit";
import { FLOOR4_PLAN_IMAGE } from "./plan";

/** One zone while the window is open. `id` is empty for a zone that was added here. */
interface Draft {
  key: string;
  id: string;
  title: string;
  color: string;
  x: number;
  y: number;
  /** The corners of the zone's boundary; none when it has no boundary. */
  area: [number, number][];
}

const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const place = (x: number, y: number) => ({ x: Math.round(within(x, VIEW.x, VIEW.x + VIEW.width - BOX.width)), y: Math.round(within(y, VIEW.y, VIEW.y + VIEW.height - BOX.height)) });
/** A zone as the window reads it (any floor's). */
export type PlanEditZone = Omit<Draft, "key">;
const draftsOf = (zones: PlanEditZone[]): Draft[] => zones.map((z) => ({ key: z.id, id: z.id, title: z.title, color: z.color, x: z.x, y: z.y, area: z.area.map((p) => [p[0], p[1]]) }));
/** A corner of a boundary, kept inside the drawing. */
const corner = (x: number, y: number): [number, number] => [Math.round(within(x, VIEW.x, VIEW.x + VIEW.width)), Math.round(within(y, VIEW.y, VIEW.y + VIEW.height))];

/**
 * EDIT of the 4th-floor plan: for when the floor itself changes. The picture can be changed, and
 * each zone's box can be moved (drag it, or use the arrow keys), renamed, given another colour,
 * added or removed. The boundary of a zone can be set by hand: drawn corner by corner, and then
 * each corner dragged, a corner added on a side, or a corner taken away. A zone that stays keeps its id, and so the mapping of its two readings.
 */
export interface PlanEditFloor {
  name: string;
  planApi: string;
  imageApi: string;
  /** The built-in picture and zones of that floor (Reset brings the zones back). */
  firstImage: string;
  firstZones: PlanEditZone[];
  maxZones: number;
}

export function Floor4PlanEdit({ layout, image, onImage, onSaved, onClose, floor: given }: { layout: { zones: PlanEditZone[] }; image: string | null; onImage: (image: string | null) => void; onSaved: (layout: Floor4Layout, mapping: Floor4Mapping) => void; onClose: () => void; /** Another floor that uses this window. Left out, the 4th floor. */ floor?: PlanEditFloor }) {
  // An added floor: its own addresses, and no first-drawn zones to go back to.
  const here = useFloor();
  const floor: PlanEditFloor | undefined = given ?? (here.record ? { name: here.name, planApi: `${here.api}/plan`, imageApi: `${here.api}/image`, firstImage: "", firstZones: [], maxZones: FLOOR4_ZONE_MAX } : undefined);
  const noFirst = !given && !!here.record;
  const maxZones = floor?.maxZones ?? FLOOR4_ZONE_MAX;
  const [zones, setZones] = useState<Draft[]>(() => draftsOf(layout.zones));
  const [selected, setSelected] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const [picture, setPicture] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ key: string; dx: number; dy: number; corner?: number } | null>(null);
  const pressed = useRef<{ key: string; index: number; at: number } | null>(null);
  // The zone whose boundary is being drawn corner by corner: each press on the plan adds a corner.
  const [drawing, setDrawing] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const change = (key: string, next: Partial<Draft>) => {
    setError("");
    setZones((all) => all.map((z) => (z.key === key ? { ...z, ...next } : z)));
  };
  /** Where the pointer is, in the drawing's own units. */
  const point = (e: ReactPointerEvent) => {
    const matrix = svg.current?.getScreenCTM();
    return matrix ? new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()) : null;
  };
  const start = (e: ReactPointerEvent<SVGGElement>, zone: Draft) => {
    const p = point(e);
    if (!p) return;
    drag.current = { key: zone.key, dx: p.x - zone.x, dy: p.y - zone.y };
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelected(zone.key);
  };
  const move = (e: ReactPointerEvent) => {
    const held = drag.current;
    const p = held ? point(e) : null;
    if (!held || !p) return;
    if (held.corner === undefined) return change(held.key, place(p.x - held.dx, p.y - held.dy));
    const index = held.corner;
    setZones((all) => all.map((z) => (z.key === held.key ? { ...z, area: z.area.map((c, i) => (i === index ? corner(p.x, p.y) : c)) } : z)));
  };
  /** A corner is held: it follows the pointer. With `insert`, a new corner is first made after that place. */
  const hold = (e: ReactPointerEvent<SVGElement>, zone: Draft, index: number, insert?: [number, number]) => {
    e.stopPropagation();
    setError("");
    // The same corner pressed twice, one press soon after the other: the corner is taken away (three always stay).
    const before = pressed.current;
    pressed.current = insert ? null : { key: zone.key, index, at: e.timeStamp };
    if (!insert && before && before.key === zone.key && before.index === index && e.timeStamp - before.at < 450) {
      pressed.current = null;
      if (zone.area.length > 3) change(zone.key, { area: zone.area.filter((_, k) => k !== index) });
      return;
    }
    if (insert) {
      if (zone.area.length >= FLOOR4_AREA_MAX) return;
      change(zone.key, { area: [...zone.area.slice(0, index), insert, ...zone.area.slice(index)] });
    }
    drag.current = { key: zone.key, dx: 0, dy: 0, corner: index };
    svg.current?.setPointerCapture(e.pointerId);
  };
  /** Drawing: a press on the plan adds the next corner. */
  const press = (e: ReactPointerEvent) => {
    const p = drawing ? point(e) : null;
    const zone = zones.find((z) => z.key === drawing);
    if (!p || !zone || zone.area.length >= FLOOR4_AREA_MAX) return;
    change(zone.key, { area: [...zone.area, corner(p.x, p.y)] });
  };
  const draw = (key: string) => {
    setSelected(key);
    setDrawing(key);
    change(key, { area: [] });
  };
  const finish = () => {
    // Fewer than three corners make no boundary.
    setZones((all) => all.map((z) => (z.key === drawing && z.area.length < 3 ? { ...z, area: [] } : z)));
    setDrawing(null);
  };
  const add = () => {
    const key = `new-${count}`;
    setCount(count + 1);
    setError("");
    const color = FLOOR4_ZONE_COLORS.find((c) => !zones.some((z) => z.color === c)) ?? FLOOR4_ZONE_COLORS[zones.length % FLOOR4_ZONE_COLORS.length];
    // In the middle of the plan, a little lower for each one added, so two new boxes do not hide each other.
    setZones((all) => [...all, { key, id: "", title: "", color, area: [], ...place(VIEW.x + VIEW.width / 2 - BOX.width / 2 + count * 16, VIEW.y + VIEW.height / 2 - BOX.height / 2 + count * 16) }]);
    setSelected(key);
  };

  const save = async () => {
    if (zones.some((z) => !z.title.trim())) return setError("Give every zone a name, or remove the empty one.");
    if (drawing) return setError("Finish the boundary you are drawing first.");
    setSaving(true);
    setError("");
    try {
      const res = await fetch(floor?.planApi ?? "/api/floor4/plan", { method: "PUT", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ zones: zones.map((z) => ({ id: z.id || undefined, title: z.title, color: z.color, x: z.x, y: z.y, area: z.area })) }) });
      const json = await res.json().catch(() => null);
      if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token, then edit the floor plan.");
      if (!res.ok || !json?.success) throw new Error(json?.error || "The floor plan could not be saved.");
      onSaved(json.data.layout as Floor4Layout, json.data.mapping as Floor4Mapping);
    } catch (e) {
      setError((e as Error)?.message || "The floor plan could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141C26]/45 p-4" data-testid="f4-plan-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="f4-plan-title" data-testid="f4-plan-panel" data-zones={zones.length} className="flex max-h-full w-full max-w-[1500px] flex-col overflow-hidden rounded-[10px] bg-white text-[#2B2B2B] shadow-2xl">
        <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[#E5E5E5] px-5 py-3">
          <div className="min-w-0">
            <h2 id="f4-plan-title" className="text-[17px] font-semibold leading-tight">Edit floor layout · {floor?.name ?? "4th Floor"}</h2>
            <p className="text-[12.5px] text-[#646465]">Change the picture, drag each zone’s box to its place, set each zone’s boundary, and add, rename or remove zones.</p>
          </div>
          <button type="button" data-testid="f4-plan-image" aria-haspopup="dialog" onClick={() => setPicture(true)} className="ml-auto shrink-0 cursor-pointer rounded border border-[#2F55D4] bg-white px-3 py-1.5 text-[13px] font-semibold text-[#2F55D4] hover:bg-[#EEF2FF]">Change image</button>
          <button type="button" aria-label="Close" data-testid="f4-plan-close" onClick={onClose} className="shrink-0 cursor-pointer rounded px-2 py-1 text-[16px] text-[#646465] hover:bg-[#F3F4F5]">✕</button>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-auto p-5 lg:grid-cols-[1fr_340px]">
          <div className="min-w-0 self-start rounded-lg border border-[#E5E5E5] bg-white p-2 lg:sticky lg:top-0">
            <svg ref={svg} viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`} preserveAspectRatio="xMidYMid meet" data-testid="f4-plan-canvas" data-drawing={drawing ?? ""} className={`block w-full touch-none select-none ${drawing ? "cursor-crosshair" : ""}`} role="group" aria-label="The floor plan with the box of each zone" onPointerDown={press} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
              <image href={image ?? floor?.firstImage ?? FLOOR4_PLAN_IMAGE} x={VIEW.x} y={VIEW.y} width={VIEW.width} height={VIEW.height} />
              {zones.map((z) =>
                z.area.length === 0 ? null : drawing === z.key ? (
                  <polyline key={`area-${z.key}`} data-testid={`f4-plan-area-${z.key}`} data-corners={z.area.length} points={z.area.map((p) => p.join(",")).join(" ")} fill="none" stroke={z.color} strokeWidth={2.5} strokeDasharray="6 4" pointerEvents="none" />
                ) : (
                  <polygon key={`area-${z.key}`} data-testid={`f4-plan-area-${z.key}`} data-corners={z.area.length} points={z.area.map((p) => p.join(",")).join(" ")} fill={z.color} fillOpacity={selected === z.key ? 0.2 : 0.08} stroke={z.color} strokeWidth={selected === z.key ? 2.5 : 1.2} pointerEvents="none" />
                ),
              )}
              {zones.map((z) => (
                <g
                  key={z.key}
                  pointerEvents={drawing ? "none" : undefined}
                  data-testid={`f4-plan-box-${z.key}`}
                  data-x={z.x}
                  data-y={z.y}
                  tabIndex={0}
                  role="button"
                  aria-label={`${z.title || "New zone"}: drag to move, or use the arrow keys`}
                  className="cursor-move outline-none"
                  onPointerDown={(e) => start(e, z)}
                  onFocus={() => setSelected(z.key)}
                  onKeyDown={(e) => {
                    const step = e.shiftKey ? 20 : 4;
                    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
                    if (!by) return;
                    e.preventDefault();
                    change(z.key, place(z.x + by[0], z.y + by[1]));
                  }}
                >
                  <rect x={z.x + 0.5} y={z.y + 0.5} width={BOX.width - 1} height={BOX.height - 1} rx={3.5} fill="white" stroke={z.color} strokeWidth={selected === z.key ? 3 : 1} />
                  <text x={z.x + 13} y={z.y + 25} fontSize={13} fontWeight={700} fill={z.color}>{z.title || "New zone"}</text>
                  <text x={z.x + 13} y={z.y + 52} fontSize={11} fill="#98A2B3">Humidity</text>
                  <text x={z.x + 13} y={z.y + 76} fontSize={11} fill="#98A2B3">Temperature</text>
                </g>
              ))}
              {/* The corners of the selected zone's boundary: drag one to move it, press a small ring on a side to add one, press twice to take one away. */}
              {zones.filter((z) => z.key === selected).map((z) => (
                <g key={`corners-${z.key}`} data-testid="f4-plan-corners">
                  {drawing
                    ? null
                    : z.area.map((p, i) => {
                        const q = z.area[(i + 1) % z.area.length];
                        const mid: [number, number] = [Math.round((p[0] + q[0]) / 2), Math.round((p[1] + q[1]) / 2)];
                        return <circle key={`mid-${i}`} data-testid={`f4-plan-mid-${i}`} cx={mid[0]} cy={mid[1]} r={4.5} fill="white" stroke={z.color} strokeWidth={1.5} strokeDasharray="2 2" className="cursor-copy" onPointerDown={(e) => hold(e, z, i + 1, mid)}><title>Add a corner here</title></circle>;
                      })}
                  {z.area.map((p, i) => (
                    <circle
                      key={`corner-${i}`}
                      data-testid={`f4-plan-corner-${i}`}
                      cx={p[0]}
                      cy={p[1]}
                      r={6.5}
                      fill={z.color}
                      stroke="white"
                      strokeWidth={2}
                      pointerEvents={drawing ? "none" : undefined}
                      className="cursor-grab"
                      onPointerDown={(e) => hold(e, z, i)}
                    >
                      <title>Drag to move this corner. Press twice to take it away.</title>
                    </circle>
                  ))}
                </g>
              ))}
            </svg>
            <p data-testid="f4-plan-hint" className="px-1 pt-2 text-[12.5px] text-[#646465]">
              {drawing
                ? "Drawing a boundary: press on the plan for each corner, one after the other, then press “Finish boundary”."
                : "Drag a box to move it. Select a zone to see its boundary: drag a corner to move it, press a small ring on a side to add a corner, press a corner twice to take it away."}
            </p>
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center gap-2 text-[13.5px] font-semibold">
              <span>Zones</span>
              <small className="font-medium text-[#646465]">{zones.length} of {maxZones}</small>
              <button type="button" data-testid="f4-plan-add" disabled={zones.length >= maxZones} onClick={add} className="ml-auto cursor-pointer rounded border border-[#2F55D4] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#2F55D4] hover:bg-[#EEF2FF] disabled:cursor-not-allowed disabled:opacity-40">+ Add zone</button>
            </div>
            {zones.map((z, i) => (
              <div key={z.key} data-testid={`f4-plan-zone-${i}`} data-key={z.key} onFocus={() => setSelected(z.key)} className={`rounded-lg border px-2.5 py-2 ${selected === z.key ? "border-[#2F55D4] bg-[#F7F9FF]" : "border-[#E5E5E5]"}`}>
                <div className="flex items-center gap-2">
                  <input type="text" value={z.title} maxLength={FLOOR4_ZONE_NAME_MAX} autoFocus={!z.id && selected === z.key} placeholder="Type the name of the new zone…" aria-label={`Zone ${i + 1}: name`} data-testid={`f4-plan-name-${i}`} onChange={(e) => change(z.key, { title: e.target.value })} className="min-w-0 flex-1 rounded border border-[#CFD3D8] px-2.5 py-1.5 text-[13.5px] outline-none focus:border-[#2F55D4]" />
                  {z.id ? null : <span className="shrink-0 rounded-full bg-[#E8F7EE] px-2 py-0.5 text-[11.5px] font-bold text-[#15803D]">NEW</span>}
                  <button type="button" data-testid={`f4-plan-remove-${i}`} disabled={zones.length <= (noFirst ? 0 : 1)} onClick={() => { setError(""); if (drawing === z.key) setDrawing(null); setZones((all) => all.filter((o) => o.key !== z.key)); }} className="shrink-0 cursor-pointer rounded border border-[#F3C4BF] bg-white px-2 py-1 text-[12.5px] font-semibold text-[#B42318] hover:bg-[#FEF3F2] disabled:cursor-not-allowed disabled:opacity-40">Remove</button>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-[#646465]">
                  <span data-testid={`f4-plan-boundary-${i}`} className="mr-auto">{drawing === z.key ? `Boundary: ${z.area.length} corners so far` : z.area.length ? `Boundary: ${z.area.length} corners` : "No boundary"}</span>
                  {drawing === z.key ? (
                    <button type="button" data-testid="f4-plan-finish" onClick={finish} className="cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-2 py-1 font-semibold text-white hover:bg-[#3E56F1]">Finish boundary</button>
                  ) : (
                    <>
                      <button type="button" data-testid={`f4-plan-draw-${i}`} disabled={!!drawing} onClick={() => draw(z.key)} className="cursor-pointer rounded border border-[#2F55D4] bg-white px-2 py-1 font-semibold text-[#2F55D4] hover:bg-[#EEF2FF] disabled:cursor-not-allowed disabled:opacity-40">{z.area.length ? "Draw again" : "Draw boundary"}</button>
                      {z.area.length ? <button type="button" data-testid={`f4-plan-clear-${i}`} disabled={!!drawing} onClick={() => change(z.key, { area: [] })} className="cursor-pointer rounded border border-[#CFD3D8] bg-white px-2 py-1 font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5] disabled:cursor-not-allowed disabled:opacity-40">Remove boundary</button> : null}
                    </>
                  )}
                </div>
                <div className="mt-2 flex items-center gap-1.5" role="radiogroup" aria-label={`Zone ${i + 1}: colour`}>
                  {FLOOR4_ZONE_COLORS.map((c) => (
                    <button key={c} type="button" role="radio" aria-checked={z.color === c} aria-label={`Colour ${c}`} data-testid={`f4-plan-color-${i}-${c.slice(1)}`} onClick={() => change(z.key, { color: c })} className={`h-[18px] w-[18px] cursor-pointer rounded-full border-2 ${z.color === c ? "border-[#192839]" : "border-white"}`} style={{ background: c, boxShadow: "0 0 0 1px #CFD3D8" }} />
                  ))}
                </div>
              </div>
            ))}
            {noFirst ? null : <button type="button" data-testid="f4-plan-reset" onClick={() => { setError(""); setDrawing(null); setZones(draftsOf(floor?.firstZones ?? FLOOR4_LAYOUT.zones)); }} className="mt-1 cursor-pointer self-start rounded border border-[#CFD3D8] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">Back to the first zones</button>}
          </div>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#E5E5E5] px-5 py-3 text-[12.5px] text-[#646465]">
          {error ? <p role="alert" data-testid="f4-plan-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p> : <p className="min-w-0 flex-1">A new zone gets two rows in the EDIT table: Temperature and Humidity. Removing a zone also removes its saved mapping.</p>}
          <button type="button" data-testid="f4-plan-cancel" onClick={onClose} className="cursor-pointer rounded border border-[#CFD3D8] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">Cancel</button>
          <button type="button" data-testid="f4-plan-save" disabled={saving} onClick={save} className="cursor-pointer rounded border border-[#1F2933] bg-[#1F2933] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#111827] disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? "Saving…" : "Save floor layout"}
          </button>
        </footer>
      </section>
      {picture ? <Floor4ImageEdit image={image} floor={given} onSaved={(next) => { onImage(next); setPicture(false); }} onClose={() => setPicture(false)} /> : null}
    </div>
  );
}
