"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { EditClose, useEditPanel } from "@/components/editing/EditPanel";
import { sameDraft } from "@/components/editing/sameDraft";
import { useMayHere } from "@/components/floors/useMayHere";
import { DESIGN_AREA_MAX, DESIGN_LABEL_MAX, DESIGN_OUTLINE_MAX, DESIGN_READINGS, type DesignArea, type DesignBox, type DesignReading, type DesignSlot, type FloorDesign } from "@/services/dashboard/design";
import { FLOOR4_ZONE_COLORS, type Floor4Layout, type Floor4Mapping } from "@/services/dashboard/floor4";
import { zoneAccent } from "@/services/dashboard/zoneColors";
import { Floor4ImageEdit } from "./Floor4ImageEdit";

type Point = [number, number];
/** One zone (or name on the plan) while the window is open. `id` is empty for a zone that was added here. */
interface Draft {
  key: string;
  id: string;
  name: string;
  color: string;
  /** Where its name is on the plan. */
  box: DesignBox;
  /** The corners of its boundary; none when it has no boundary. */
  outline: Point[];
  slots: Partial<Record<DesignReading, DesignSlot>>;
  showName: boolean;
}
type Held =
  | { kind: "corner"; key: string; index: number }
  | { kind: "name"; key: string; dx: number; dy: number }
  | { kind: "slot"; key: string; reading: DesignReading; dx: number; dy: number }
  | { kind: "size"; key: string; reading: DesignReading };

const READING_NAME: Record<DesignReading, string> = { temperature: "Temperature", humidity: "Humidity" };
const tenth = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);
const freeColor = (drafts: Draft[]) => FLOOR4_ZONE_COLORS.find((c) => !drafts.some((d) => d.color === c)) ?? FLOOR4_ZONE_COLORS[drafts.length % FLOOR4_ZONE_COLORS.length];
function draftsOf(areas: DesignArea[]): Draft[] {
  const drafts: Draft[] = [];
  for (const a of areas)
    drafts.push({
      key: a.id,
      id: a.id,
      name: a.name,
      // A light tint read from a picture is shown in the palette's colour of its hue, as the page shows it.
      color: a.zone ? zoneAccent(a.zone.color) : freeColor(drafts),
      box: { ...a.box },
      outline: a.zone ? a.zone.outline.map((p) => [p[0], p[1]] as Point) : [],
      slots: JSON.parse(JSON.stringify(a.slots ?? {})) as Draft["slots"],
      showName: !!a.showName,
    });
  return drafts;
}

/**
 * EDIT FLOOR LAYOUT of a floor drawn from its design, with the 5th floor's functions: the picture can be changed, and
 * each zone added, renamed, given another colour or removed; its boundary drawn corner by corner, then each corner
 * dragged, a corner added on a side or taken away. The zones, their names and the boxes in which their temperature
 * and humidity are written are read from the picture (at once when the floor has no zone yet), to be checked here;
 * a zone's name and boxes are dragged (or moved with the arrow keys), and a box resized, added or removed. A zone that
 * stays keeps its id, and so the mapping of its two readings. Saved for this floor only.
 */
export function DesignZonesEdit({ api, name, design, image: firstImage, onImage, onSaved, onClose }: { api: string; name: string; design: FloorDesign & { plan: DesignBox }; image: string | null; onImage: (image: string | null) => void; onSaved: (layout: Floor4Layout, mapping: Floor4Mapping) => void; onClose: () => void }) {
  const plan = design.plan;
  // The zones as the window opened with them.
  const [opened] = useState(() => draftsOf(design.areas));
  const [drafts, setDrafts] = useState<Draft[]>(opened);
  // Edit does not delete: without the Delete right, what the floor has already cannot be taken away here; what is only drawn in this window can.
  const { remove: mayRemove } = useMayHere();
  const savedZone = (key: string) => opened.find((o) => o.key === key);
  const [selected, setSelected] = useState<string | null>(null);
  const [drawing, setDrawing] = useState<string | null>(null);
  const [image, setImage] = useState(firstImage);
  const [picture, setPicture] = useState(false);
  const [busy, setBusy] = useState<"" | "reading" | "saving">("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [count, setCount] = useState(0);
  // Design units per pixel of the screen: handles of one size on any screen.
  const [unit, setUnit] = useState(1);
  const svg = useRef<SVGSVGElement>(null);
  const held = useRef<Held | null>(null);
  const pressed = useRef<{ key: string; index: number; at: number } | null>(null);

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

  const change = (key: string, next: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => {
    setError("");
    setDrafts((all) => all.map((d) => (d.key === key ? { ...d, ...(typeof next === "function" ? next(d) : next) } : d)));
  };
  const setSlot = (key: string, reading: DesignReading, slot: DesignSlot | null) =>
    change(key, (d) => {
      const slots = { ...d.slots };
      if (slot) slots[reading] = slot;
      else delete slots[reading];
      return { slots };
    });
  /** Where the pointer is on the plan, in the design's units. */
  const point = (e: { clientX: number; clientY: number }): Point | null => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    return [tenth(clamp(p.x, plan.x, plan.x + plan.w)), tenth(clamp(p.y, plan.y, plan.y + plan.h))];
  };

  const read = useCallback(async () => {
    setBusy("reading");
    setError("");
    setNotice("");
    try {
      const res = await fetch(`${api}/design-zones`, { method: "POST", cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token, then edit the floor layout.");
      if (!res.ok || !json?.success) throw new Error(json?.error || `The zones could not be read (HTTP ${res.status}).`);
      const found = json.data.areas as DesignArea[];
      setDrafts(draftsOf(found));
      setSelected(null);
      setDrawing(null);
      const zones = found.filter((a) => a.zone).length;
      const boxes = found.reduce((n, a) => n + Object.keys(a.slots ?? {}).length, 0);
      const notes = (json.data.notes as string[] | undefined) ?? [];
      setNotice(zones ? `${zones} zones and ${boxes} reading boxes were found on the plan. Check them, then press “Save floor layout”.${notes.length ? ` ${notes.join(" ")}` : ""}` : "No coloured zone was found on the picture: add the zones with “+ Add zone” and draw their boundaries.");
    } catch (e) {
      setError((e as Error).message || "The zones could not be read.");
    } finally {
      setBusy("");
    }
  }, [api]);

  // A plan with no zone yet is read at once: the layout is made from the picture.
  const autoRead = useRef(false);
  useEffect(() => {
    if (autoRead.current || !firstImage || design.areas.some((a) => a.zone)) return;
    const timer = setTimeout(() => {
      autoRead.current = true;
      void read();
    }, 0);
    return () => clearTimeout(timer);
  }, [firstImage, design.areas, read]);

  const finish = useCallback(() => {
    // Fewer than three corners make no boundary.
    setDrafts((all) => all.map((d) => (d.key === drawing && d.outline.length < 3 ? { ...d, outline: [] } : d)));
    setDrawing(null);
  }, [drawing]);

  /** A name or a box is held: it follows the pointer. */
  const grab = (e: ReactPointerEvent, d: Draft, h: Held) => {
    if (drawing) return;
    e.stopPropagation();
    held.current = h;
    svg.current?.setPointerCapture(e.pointerId);
    setSelected(d.key);
  };
  /** A corner is held: it follows the pointer. With `insert`, a new corner is first made at that place. */
  const hold = (e: ReactPointerEvent, d: Draft, index: number, insert?: Point) => {
    e.stopPropagation();
    setError("");
    // The same corner pressed twice, one press soon after the other: the corner is taken away (three always stay).
    const before = pressed.current;
    pressed.current = insert ? null : { key: d.key, index, at: e.timeStamp };
    if (!insert && before && before.key === d.key && before.index === index && e.timeStamp - before.at < 450) {
      pressed.current = null;
      if (d.outline.length > 3) change(d.key, { outline: d.outline.filter((_, k) => k !== index) });
      return;
    }
    if (insert) {
      if (d.outline.length >= DESIGN_OUTLINE_MAX) return;
      change(d.key, { outline: [...d.outline.slice(0, index), insert, ...d.outline.slice(index)] });
    }
    held.current = { kind: "corner", key: d.key, index };
    svg.current?.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent) => {
    const h = held.current;
    const p = h ? point(e) : null;
    if (!h || !p) return;
    const [x, y] = p;
    if (h.kind === "corner") return change(h.key, (d) => ({ outline: d.outline.map((c, i) => (i === h.index ? p : c)) }));
    if (h.kind === "name") return change(h.key, (d) => ({ box: { ...d.box, x: tenth(x - h.dx), y: tenth(y - h.dy) } }));
    change(h.key, (d) => {
      const s = d.slots[h.reading];
      if (!s) return {};
      const box = h.kind === "slot" ? { ...s.box, x: tenth(x - h.dx), y: tenth(y - h.dy) } : { ...s.box, w: tenth(Math.max(24 * unit, x - s.box.x)), h: tenth(Math.max(12 * unit, y - s.box.y)) };
      return { slots: { ...d.slots, [h.reading]: { ...s, box, textX: tenth(Math.min(s.textX, box.w - 12 * unit)) } } };
    });
  };
  /** The arrow keys move a name or a box: a little, or more with Shift. */
  const nudge = (e: ReactKeyboardEvent, d: Draft, reading?: DesignReading) => {
    const step = (e.shiftKey ? 20 : 4) * unit;
    const by = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key];
    if (!by) return;
    e.preventDefault();
    if (!reading) return change(d.key, { box: { ...d.box, x: tenth(d.box.x + by[0]), y: tenth(d.box.y + by[1]) } });
    const s = d.slots[reading];
    if (s) setSlot(d.key, reading, { ...s, box: { ...s.box, x: tenth(s.box.x + by[0]), y: tenth(s.box.y + by[1]) } });
  };
  /** Drawing: a press on the plan adds the next corner. */
  const press = (e: ReactPointerEvent) => {
    const p = drawing ? point(e) : null;
    const d = drafts.find((o) => o.key === drawing);
    if (!p || !d || d.outline.length >= DESIGN_OUTLINE_MAX) return;
    change(d.key, { outline: [...d.outline, p] });
  };
  const draw = (key: string) => {
    setSelected(key);
    setDrawing(key);
    change(key, { outline: [] });
  };

  /** The size of the plan's reading boxes: as the others on it, else one of the plan's own size. */
  const slotSize = () => {
    const like = drafts.flatMap((d) => DESIGN_READINGS.flatMap((k) => (d.slots[k] ? [d.slots[k]!.box] : [])));
    const w = like[0]?.w ?? tenth(Math.max(plan.w * 0.075, 60));
    const h = like[0]?.h ?? tenth(Math.max(w * 0.34, 20));
    return { w, h };
  };
  /** A reading box placed by hand: drawn by the page, with its icon, under the zone's name. */
  const newSlot = (d: Pick<Draft, "box" | "slots">, reading: DesignReading): DesignSlot => {
    const { w, h } = slotSize();
    const below = d.box.y + d.box.h + h * 0.3;
    const y = reading === "humidity" ? below : below + (d.slots.humidity && !d.slots.humidity.drawn ? 0 : h * 1.15);
    return { box: { x: tenth(clamp(d.box.x, plan.x, plan.x + plan.w - w)), y: tenth(clamp(y, plan.y, plan.y + plan.h - h)), w, h }, textX: tenth(Math.min(h * 0.62, 18) + Math.min(8, w * 0.08) + 6), drawn: true };
  };
  const add = () => {
    if (drafts.length >= DESIGN_AREA_MAX) return setError(`A floor can have at most ${DESIGN_AREA_MAX} zones and names.`);
    const key = `new-${count}`;
    setCount(count + 1);
    setError("");
    const h = drafts[0]?.box.h ?? tenth(Math.max(10, plan.h * 0.022));
    // In the middle of the plan, a little lower for each one added, so two new zones do not hide each other.
    const box = { x: tenth(plan.x + plan.w / 2 - h * 3 + count * 16 * unit), y: tenth(plan.y + plan.h / 2 - h * 3 + count * 16 * unit), w: tenth(h * 6 * 0.6), h };
    const humidity = newSlot({ box, slots: {} }, "humidity");
    const temperature = newSlot({ box, slots: { humidity } }, "temperature");
    setDrafts((all) => [...all, { key, id: "", name: "", color: freeColor(all), box, outline: [], slots: { humidity, temperature }, showName: true }]);
    setSelected(key);
  };

  const save = async () => {
    if (drafts.some((d) => !d.name.trim())) return setError("Give every zone a name, or remove the empty one.");
    if (drawing) return setError("Finish the boundary you are drawing first.");
    setBusy("saving");
    setError("");
    try {
      const areas = drafts.map((d) => ({
        id: d.id || undefined,
        name: d.name.trim(),
        box: d.box,
        zone: d.outline.length >= 3 ? { color: d.color, outline: d.outline } : undefined,
        slots: Object.keys(d.slots).length ? d.slots : undefined,
        showName: d.showName,
      }));
      const res = await fetch(`${api}/design-zones`, { method: "PUT", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ areas }) });
      const json = await res.json().catch(() => null);
      if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token, then edit the floor layout.");
      if (!res.ok || !json?.success) throw new Error(json?.error || "The floor layout could not be saved.");
      onSaved(json.data.layout as Floor4Layout, json.data.mapping as Floor4Mapping);
      onClose();
    } catch (e) {
      setError((e as Error).message || "The floor layout could not be saved.");
      setBusy("");
    }
  };

  const { close, question } = useEditPanel({
    dirty: !sameDraft(opened, drafts),
    busy: !!busy,
    onSave: save,
    onClose,
    // Escape ends the boundary being drawn first.
    onEscape: () => {
      if (!drawing) return false;
      finish();
      return true;
    },
  });

  const r = (px: number) => px * unit;
  const zones = drafts.filter((d) => d.outline.length >= 3 && drawing !== d.key).length;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141C26]/45 p-4" data-testid="design-zones-overlay">
      <section role="dialog" aria-modal="true" aria-labelledby="design-zones-title" data-testid="design-zones-edit" data-zones={zones} data-areas={drafts.length} className="flex max-h-full w-full max-w-[1500px] flex-col overflow-hidden rounded-[10px] bg-white text-[#2B2B2B] shadow-2xl">
        <header className="relative flex shrink-0 flex-wrap items-center gap-3 border-b border-[#E5E5E5] py-3 pl-5 pr-[64px]">
          <div className="min-w-0">
            <h2 id="design-zones-title" className="text-[17px] font-semibold leading-tight">Edit floor layout · {name}</h2>
            <p className="text-[12.5px] text-[#646465]">Change the picture, set each zone’s boundary, place its name and its temperature and humidity boxes, and add, rename or remove zones.</p>
          </div>
          <button type="button" data-testid="design-zones-read" disabled={!!busy || !image} onClick={() => void read()} title={image ? "Find the coloured zones, their names and their temperature and humidity boxes on the picture" : "This floor has no picture of its plan"} className="ml-auto shrink-0 cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">
            {busy === "reading" ? "Reading the picture…" : "Read zones from picture"}
          </button>
          <button type="button" data-testid="design-zones-image" aria-haspopup="dialog" disabled={!!busy} onClick={() => setPicture(true)} className="shrink-0 cursor-pointer rounded border border-[#2F55D4] bg-white px-3 py-1.5 text-[13px] font-semibold text-[#2F55D4] hover:bg-[#EEF2FF] disabled:cursor-not-allowed disabled:opacity-50">Change image</button>
          <EditClose testId="design-zones-close" onClose={close} disabled={!!busy} corner />
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-auto p-5 lg:grid-cols-[1fr_340px]">
          <div className="min-w-0 self-start rounded-lg border border-[#E5E5E5] bg-white p-2 lg:sticky lg:top-0">
            <svg
              ref={svg}
              viewBox={`${plan.x} ${plan.y} ${plan.w} ${plan.h}`}
              preserveAspectRatio="xMidYMid meet"
              data-testid="design-zones-canvas"
              data-drawing={drawing ?? ""}
              className={`block w-full touch-none select-none ${drawing ? "cursor-crosshair" : ""}`}
              role="group"
              aria-label="The floor plan with each zone, its name and its reading boxes"
              onPointerDown={press}
              onPointerMove={move}
              onPointerUp={() => (held.current = null)}
              onPointerCancel={() => (held.current = null)}
            >
              {image ? <image href={image} x={plan.x} y={plan.y} width={plan.w} height={plan.h} preserveAspectRatio="none" /> : <rect x={plan.x} y={plan.y} width={plan.w} height={plan.h} fill="#F1F5FA" />}
              {drafts.map((d) =>
                d.outline.length === 0 ? null : drawing === d.key ? (
                  <polyline key={`area-${d.key}`} data-testid={`design-zones-zone-${d.key}`} data-corners={d.outline.length} points={d.outline.map((p) => p.join(",")).join(" ")} fill="none" stroke={d.color} strokeWidth={2.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" pointerEvents="none" />
                ) : (
                  <polygon key={`area-${d.key}`} data-testid={`design-zones-zone-${d.key}`} data-corners={d.outline.length} points={d.outline.map((p) => p.join(",")).join(" ")} fill={d.color} fillOpacity={selected === d.key ? 0.2 : 0.08} stroke={d.color} strokeWidth={selected === d.key ? 2.5 : 1.2} vectorEffect="non-scaling-stroke" pointerEvents={drawing ? "none" : "fill"} className="cursor-pointer" onPointerDown={() => setSelected(d.key)}>
                    <title>{d.name || "New zone"}</title>
                  </polygon>
                ),
              )}
              {drafts.map((d) => (
                <g key={d.key} data-testid={`design-zones-area-${d.key}`} data-selected={selected === d.key} pointerEvents={drawing ? "none" : undefined}>
                  {/* Its name: drag to move, or the arrow keys. */}
                  <g
                    data-testid={`design-zones-label-${d.key}`}
                    data-x={d.box.x}
                    data-y={d.box.y}
                    tabIndex={0}
                    role="button"
                    aria-label={`${d.name || "New zone"}: name; drag to move, or use the arrow keys`}
                    className="cursor-move outline-none"
                    onPointerDown={(e) => {
                      const p = point(e);
                      if (p) grab(e, d, { kind: "name", key: d.key, dx: p[0] - d.box.x, dy: p[1] - d.box.y });
                    }}
                    onFocus={() => setSelected(d.key)}
                    onKeyDown={(e) => nudge(e, d)}
                  >
                    <rect x={d.box.x - r(3)} y={d.box.y - r(3)} width={d.box.w + r(6)} height={d.box.h + r(6)} rx={r(3)} fill={d.showName ? "white" : "transparent"} stroke={d.color} strokeWidth={selected === d.key ? 2 : 1} strokeDasharray={d.showName ? undefined : "4 3"} vectorEffect="non-scaling-stroke" />
                    {d.showName ? <text x={d.box.x} y={d.box.y + d.box.h * 0.82} fontSize={d.box.h} fontWeight={700} fill={d.color}>{d.name || "New zone"}</text> : null}
                  </g>
                  {DESIGN_READINGS.map((k) => {
                    const s = d.slots[k];
                    if (!s) return null;
                    return (
                      <g
                        key={k}
                        data-testid={`design-zones-slot-${d.key}-${k}`}
                        data-x={s.box.x}
                        data-y={s.box.y}
                        tabIndex={0}
                        role="button"
                        aria-label={`${d.name || "New zone"}: ${READING_NAME[k].toLowerCase()} box; drag to move, or use the arrow keys`}
                        className="cursor-move outline-none"
                        onPointerDown={(e) => {
                          const p = point(e);
                          if (p) grab(e, d, { kind: "slot", key: d.key, reading: k, dx: p[0] - s.box.x, dy: p[1] - s.box.y });
                        }}
                        onFocus={() => setSelected(d.key)}
                        onKeyDown={(e) => nudge(e, d, k)}
                      >
                        <rect x={s.box.x} y={s.box.y} width={s.box.w} height={s.box.h} rx={r(3)} fill="white" fillOpacity={s.drawn ? 1 : 0.55} stroke={d.color} strokeWidth={selected === d.key ? 2 : 1} vectorEffect="non-scaling-stroke" />
                        <text x={s.box.x + s.textX} y={s.box.y + s.box.h / 2} dominantBaseline="central" fontSize={Math.min(s.box.h * 0.4, 11 * unit)} fill="#646465" pointerEvents="none">{READING_NAME[k]}</text>
                        {selected === d.key && !drawing ? <rect data-testid={`design-zones-size-${d.key}-${k}`} x={s.box.x + s.box.w - r(5)} y={s.box.y + s.box.h - r(5)} width={r(10)} height={r(10)} fill="white" stroke={d.color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" className="cursor-nwse-resize" onPointerDown={(e) => grab(e, d, { kind: "size", key: d.key, reading: k })}><title>Drag to change the size of this box</title></rect> : null}
                      </g>
                    );
                  })}
                </g>
              ))}
              {/* The corners of the selected zone's boundary: drag one to move it, press a small ring on a side to add one, press twice to take one away. */}
              {drafts.filter((d) => d.key === selected).map((d) => (
                <g key={`corners-${d.key}`} data-testid="design-zones-corners">
                  {drawing
                    ? null
                    : d.outline.map((p, i) => {
                        const q = d.outline[(i + 1) % d.outline.length];
                        const mid: Point = [tenth((p[0] + q[0]) / 2), tenth((p[1] + q[1]) / 2)];
                        return <circle key={`mid-${i}`} data-testid={`design-zones-mid-${d.key}-${i}`} cx={mid[0]} cy={mid[1]} r={r(4.5)} fill="white" stroke={d.color} strokeWidth={1.5} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" className="cursor-copy" onPointerDown={(e) => hold(e, d, i + 1, mid)}><title>Add a corner here</title></circle>;
                      })}
                  {d.outline.map((p, i) => (
                    <circle key={`corner-${i}`} data-testid={`design-zones-corner-${d.key}-${i}`} cx={p[0]} cy={p[1]} r={r(6.5)} fill={d.color} stroke="white" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents={drawing ? "none" : undefined} className="cursor-grab" onPointerDown={(e) => hold(e, d, i)}>
                      <title>Drag to move this corner. Press twice to take it away.</title>
                    </circle>
                  ))}
                </g>
              ))}
            </svg>
            <p data-testid="design-zones-hint" className="px-1 pt-2 text-[12.5px] text-[#646465]">
              {drawing
                ? "Drawing a boundary: press on the plan for each corner, one after the other, then press “Finish boundary”."
                : "Drag a zone’s name or box to move it. Select a zone to see its boundary: drag a corner to move it, press a small ring on a side to add a corner, press a corner twice to take it away."}
            </p>
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center gap-2 text-[13.5px] font-semibold">
              <span>Zones</span>
              <small className="font-medium text-[#646465]">{drafts.length} of {DESIGN_AREA_MAX}</small>
              <button type="button" data-testid="design-zones-add" disabled={drafts.length >= DESIGN_AREA_MAX || !!drawing || !!busy} onClick={add} className="ml-auto cursor-pointer rounded border border-[#2F55D4] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#2F55D4] hover:bg-[#EEF2FF] disabled:cursor-not-allowed disabled:opacity-40">+ Add zone</button>
            </div>
            {drafts.length === 0 ? <p className="rounded border border-dashed border-[#CBD5E2] px-2.5 py-2 text-[12.5px] text-[#98A2B3]">{busy === "reading" ? "Reading the picture…" : "No zone yet. Read them from the picture, or add one."}</p> : null}
            {drafts.map((d, i) => (
              <div key={d.key} data-testid={`design-zones-row-${d.key}`} data-name={d.name} data-zone={d.outline.length >= 3} data-color={d.color} data-slots={DESIGN_READINGS.filter((k) => d.slots[k]).join(",")} onFocus={() => setSelected(d.key)} onPointerDown={() => setSelected(d.key)} className={`rounded-lg border px-2.5 py-2 ${selected === d.key ? "border-[#2F55D4] bg-[#F7F9FF]" : "border-[#E5E5E5]"}`}>
                <div className="flex items-center gap-2">
                  <input type="text" value={d.name} maxLength={DESIGN_LABEL_MAX} autoFocus={!d.id && selected === d.key} placeholder="Type the name of the new zone…" aria-label={`Zone ${i + 1}: name`} data-testid={`design-zones-name-${d.key}`} onChange={(e) => { const next = e.target.value; change(d.key, (o) => ({ name: next, box: o.showName ? { ...o.box, w: tenth(Math.max(next.length, 2) * o.box.h * 0.6) } : o.box })); }} className="min-w-0 flex-1 rounded border border-[#CFD3D8] px-2.5 py-1.5 text-[13.5px] outline-none focus:border-[#2F55D4]" />
                  {d.id ? null : <span className="shrink-0 rounded-full bg-[#E8F7EE] px-2 py-0.5 text-[11.5px] font-bold text-[#15803D]">NEW</span>}
                  {mayRemove || !savedZone(d.key) ? <button type="button" data-testid={`design-zones-remove-${d.key}`} onClick={() => { setError(""); if (drawing === d.key) setDrawing(null); setDrafts((all) => all.filter((o) => o.key !== d.key)); }} className="shrink-0 cursor-pointer rounded border border-[#F3C4BF] bg-white px-2 py-1 text-[12.5px] font-semibold text-[#B42318] hover:bg-[#FEF3F2]">Remove</button> : null}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-[#646465]">
                  <span data-testid={`design-zones-boundary-${d.key}`} className="mr-auto">{drawing === d.key ? `Boundary: ${d.outline.length} corners so far` : d.outline.length ? `Boundary: ${d.outline.length} corners` : "No boundary"}</span>
                  {drawing === d.key ? (
                    <button type="button" data-testid="design-zones-finish" onClick={finish} className="cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-2 py-1 font-semibold text-white hover:bg-[#3E56F1]">Finish boundary</button>
                  ) : (
                    <>
                      <button type="button" data-testid={`design-zones-draw-${d.key}`} disabled={!!drawing || !!busy} onClick={() => draw(d.key)} className="cursor-pointer rounded border border-[#2F55D4] bg-white px-2 py-1 font-semibold text-[#2F55D4] hover:bg-[#EEF2FF] disabled:cursor-not-allowed disabled:opacity-40">{d.outline.length ? "Draw again" : "Draw boundary"}</button>
                      {d.outline.length ? <button type="button" data-testid={`design-zones-clear-${d.key}`} disabled={!!drawing} onClick={() => change(d.key, { outline: [] })} className="cursor-pointer rounded border border-[#CFD3D8] bg-white px-2 py-1 font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5] disabled:cursor-not-allowed disabled:opacity-40">Remove boundary</button> : null}
                    </>
                  )}
                </div>
                <div className="mt-2 flex items-center gap-1.5" role="radiogroup" aria-label={`Zone ${i + 1}: colour`}>
                  {FLOOR4_ZONE_COLORS.map((c) => (
                    <button key={c} type="button" role="radio" aria-checked={d.color === c} aria-label={`Colour ${c}`} data-testid={`design-zones-color-${d.key}-${c.slice(1)}`} onClick={() => change(d.key, { color: c })} className={`h-[18px] w-[18px] cursor-pointer rounded-full border-2 ${d.color === c ? "border-[#192839]" : "border-white"}`} style={{ background: c, boxShadow: "0 0 0 1px #CFD3D8" }} />
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]">
                  {DESIGN_READINGS.map((k) =>
                    d.slots[k] ? (
                      <span key={k} className="inline-flex items-center gap-1 rounded border border-[#CFD3D8] bg-white px-2 py-0.5 font-semibold text-[#2B2B2B]">
                        {READING_NAME[k]} box
                        {mayRemove || !savedZone(d.key)?.slots[k] ? <button type="button" aria-label={`Remove the ${READING_NAME[k].toLowerCase()} box of ${d.name || "the new zone"}`} data-testid={`design-zones-slot-remove-${d.key}-${k}`} onClick={() => setSlot(d.key, k, null)} className="cursor-pointer px-0.5 text-[#B42318] hover:text-[#7A271A]">✕</button> : null}
                      </span>
                    ) : (
                      <button key={k} type="button" data-testid={`design-zones-add-slot-${d.key}-${k}`} disabled={!!drawing} onClick={() => { setSlot(d.key, k, newSlot(d, k)); setSelected(d.key); }} className="cursor-pointer rounded border border-[#2F55D4] bg-white px-2 py-0.5 font-semibold text-[#2F55D4] hover:bg-[#EEF2FF] disabled:cursor-not-allowed disabled:opacity-40">+ {READING_NAME[k]} box</button>
                    ),
                  )}
                </div>
                <label className="mt-2 flex items-center gap-1.5 text-[12px] text-[#646465]">
                  <input type="checkbox" data-testid={`design-zones-show-name-${d.key}`} checked={d.showName} onChange={(e) => { const show = e.target.checked; change(d.key, { showName: show }); }} />
                  Write the name on the page (it is not on the picture)
                </label>
              </div>
            ))}
          </div>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#E5E5E5] px-5 py-3 text-[12.5px] text-[#646465]">
          {error ? <p role="alert" data-testid="design-zones-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p> : notice ? <p role="status" data-testid="design-zones-notice" className="min-w-0 flex-1 font-semibold text-[#15803D]">{notice}</p> : <p className="min-w-0 flex-1">Each zone has two rows in the EDIT table: Temperature and Humidity. Removing a zone also removes its saved mapping.</p>}
          <button type="button" data-testid="design-zones-cancel" disabled={!!busy} onClick={close} className="cursor-pointer rounded border border-[#CFD3D8] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">Cancel</button>
          <button type="button" data-testid="design-zones-save" disabled={!!busy} onClick={() => void save()} className="cursor-pointer rounded border border-[#1F2933] bg-[#1F2933] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#111827] disabled:cursor-not-allowed disabled:opacity-50">
            {busy === "saving" ? "Saving…" : "Save floor layout"}
          </button>
        </footer>
      </section>
      {question}
      {picture ? (
        <Floor4ImageEdit
          image={image}
          onSaved={(next) => {
            // A new picture: its zones are read at once, to be checked and saved.
            onImage(next);
            setImage(next);
            setPicture(false);
            if (next) void read();
          }}
          onClose={() => setPicture(false)}
        />
      ) : null}
    </div>
  );
}
