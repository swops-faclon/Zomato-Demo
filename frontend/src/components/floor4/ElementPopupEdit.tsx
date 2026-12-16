"use client";

import { useEffect, useRef, useState } from "react";
import { EditClose, useEditPanel } from "@/components/editing/EditPanel";
import { sameDraft } from "@/components/editing/sameDraft";
import { useMayHere } from "@/components/floors/useMayHere";
import { areaMapped, POPUP_AREAS_MAX, type ClusterPanel, type ElementPopup, type PopupArea } from "@/services/dashboard/elementConfig";
import { areaDraftOf, areaOf, areaStatus, type AreaDraft } from "./areaDraft";
import { AreaIconPicker } from "./AreaIconPicker";
import type { OutputsTime } from "./ClusterOutputsBox";
import { NO_DRAFT, unfinished, type ClusterStates, type Draft } from "./mappingDraft";
import type { MappingOptions } from "./MappingRow";
import { PopupAreaCard } from "./PopupAreaCard";

async function readJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const json = await res.json().catch(() => null);
  if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token, then try again.");
  if (!res.ok || !json?.success) throw new Error(json?.error || "The request failed.");
  return json.data as T;
}

const newId = () => `pa${Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(16).padStart(2, "0")).join("")}`;
type Box = PopupArea["box"];
/** What is being done with the pointer on the image: drawing a new area, moving one, or resizing one. */
type Drag = { kind: "draw"; x: number; y: number } | { kind: "move"; id: string; dx: number; dy: number } | { kind: "size"; id: string };

/**
 * Configure Pop-up of one element: the dashboard layout image of its pop-up, uploaded here, with the areas read on it
 * (its cards, tiles and names, on this server). Each area is named, placed and sized on the image (drawn by hand when
 * none was read), and shows what it is mapped to as a row of the EDIT table is: Direct (one or more devices and sensors
 * worked out by an operation), Cluster or Image. Each area has its own icon too (AreaIconPicker). Saved for the element
 * of this floor only.
 */
export function ElementPopupEdit({ api, element, popup, options, panel, clusters, time, onCluster, onUploaded, onSaved, onRemoved, onClose }: { api: string; element: { id: string; name: string }; popup: ElementPopup | undefined; options: MappingOptions; /** How a cluster is set up on this floor. */ panel: ClusterPanel; /** The clusters read so far. */ clusters: ClusterStates; /** The time the element reads over. */ time: OutputsTime; /** A cluster was picked: what it holds is read. */ onCluster: (clusterID: string) => void; /** A new image was saved (with the areas read on it); the window stays open. */ onUploaded?: (popup: ElementPopup) => void; onSaved: (popup: ElementPopup) => void; onRemoved: () => void; onClose: () => void }) {
  const [current, setCurrent] = useState<ElementPopup | undefined>(popup);
  const [areas, setAreas] = useState<AreaDraft[]>(() => (popup?.areas ?? []).map(areaDraftOf));
  const [selected, setSelected] = useState<string | null>(null);
  /** The area whose icon is being picked. */
  const [iconOf, setIconOf] = useState<string | null>(null);
  // Edit does not delete: the pop-up, and an area of it that shows a value, are taken away by a person with the Delete right only.
  const { remove: mayRemove } = useMayHere();
  const keeps = (id: string) => !mayRemove && !!current?.areas.some((a) => a.id === id && areaMapped(a));
  const [busy, setBusy] = useState<"" | "reading" | "saving" | "removing">("");
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [draft, setDraft] = useState<Box | null>(null);
  const size = current?.image ? current.size : null;

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [size]);
  // The image as large as its panel holds, never stretched.
  const k = size && width ? Math.min(1, width / size.w, 560 / size.h) : 1;

  const upload = async (picked: File | undefined) => {
    if (!picked) return;
    setBusy("reading");
    setError("");
    try {
      const form = new FormData();
      form.set("file", picked);
      const data = await readJson<{ popup: ElementPopup; notes: string[] }>(`${api}/element-popup?${new URLSearchParams({ element: element.id })}`, { method: "POST", body: form });
      setCurrent(data.popup);
      setAreas(data.popup.areas.map(areaDraftOf));
      setNotes(data.notes);
      setSelected(null);
      onUploaded?.(data.popup);
    } catch (e) {
      setError((e as Error)?.message || "The image could not be saved.");
    } finally {
      setBusy("");
      if (file.current) file.current.value = "";
    }
  };

  const change = (id: string, next: Partial<AreaDraft>) => setAreas((all) => all.map((a) => (a.id === id ? { ...a, ...next } : a)));
  const map = (id: string, next: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => setAreas((all) => all.map((a) => (a.id === id ? { ...a, map: { ...a.map, ...(typeof next === "function" ? next(a.map) : next) } } : a)));
  const forIcon = areas.find((a) => a.id === iconOf);
  const statusOf = (a: AreaDraft) => areaStatus(a, clusters, panel);
  const at = (e: React.PointerEvent) => {
    const r = frame.current!.querySelector<HTMLDivElement>("[data-canvas]")!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(size!.w, (e.clientX - r.left) / k)), y: Math.max(0, Math.min(size!.h, (e.clientY - r.top) / k)) };
  };
  const down = (e: React.PointerEvent) => {
    if (!size || e.button !== 0) return;
    const target = (e.target as HTMLElement).closest<HTMLElement>("[data-area],[data-handle]");
    const p = at(e);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (target?.dataset.handle) return setDrag({ kind: "size", id: target.dataset.handle });
    if (target?.dataset.area) {
      const a = areas.find((x) => x.id === target.dataset.area)!;
      setSelected(a.id);
      return setDrag({ kind: "move", id: a.id, dx: p.x - a.box.x, dy: p.y - a.box.y });
    }
    if (areas.length >= POPUP_AREAS_MAX) return setError(`A pop-up has at most ${POPUP_AREAS_MAX} areas.`);
    setDrag({ kind: "draw", x: p.x, y: p.y });
    setDraft({ x: p.x, y: p.y, w: 0, h: 0 });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag || !size) return;
    const p = at(e);
    if (drag.kind === "draw") setDraft({ x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) });
    else if (drag.kind === "move") {
      const a = areas.find((x) => x.id === drag.id)!;
      change(drag.id, { box: { ...a.box, x: Math.max(0, Math.min(size.w - a.box.w, p.x - drag.dx)), y: Math.max(0, Math.min(size.h - a.box.h, p.y - drag.dy)) } });
    } else {
      const a = areas.find((x) => x.id === drag.id)!;
      change(drag.id, { box: { ...a.box, w: Math.max(8, Math.min(size.w - a.box.x, p.x - a.box.x)), h: Math.max(8, Math.min(size.h - a.box.y, p.y - a.box.y)) } });
    }
  };
  const up = () => {
    if (drag?.kind === "draw" && draft && draft.w >= 8 && draft.h >= 8) {
      const id = newId();
      setAreas((all) => [...all, { id, label: `Area ${all.length + 1}`, box: draft, direct: null, map: NO_DRAFT }]);
      setSelected(id);
    }
    setDrag(null);
    setDraft(null);
  };

  const save = async () => {
    const open = unfinished(areas.map((a) => ({ name: a.label, status: statusOf(a) })));
    if (open) return setError(open);
    setBusy("saving");
    setError("");
    try {
      const data = await readJson<{ popup: ElementPopup }>(`${api}/element-popup`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ element: element.id, areas: areas.map(areaOf) }) });
      onSaved(data.popup);
    } catch (e) {
      setError((e as Error)?.message || "The pop-up could not be saved.");
      setBusy("");
    }
  };
  const remove = async () => {
    if (!window.confirm(`Take the pop-up of ${element.name} away? A press on it works as before.`)) return;
    setBusy("removing");
    setError("");
    try {
      await readJson(`${api}/element-popup?${new URLSearchParams({ element: element.id })}`, { method: "DELETE" });
      onRemoved();
    } catch (e) {
      setError((e as Error)?.message || "The pop-up could not be taken away.");
      setBusy("");
    }
  };

  // The image is saved when it is uploaded; the areas are not, until Save.
  const { close, question } = useEditPanel({ dirty: !sameDraft(areas, (current?.areas ?? []).map(areaDraftOf)), busy: busy === "saving" || busy === "removing", onSave: save, onClose });

  const button = "cursor-pointer rounded border border-[#CFD3D8] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5] disabled:cursor-not-allowed disabled:opacity-50";
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#141C26]/45 p-4" data-testid="pe-overlay">
      <section role="dialog" aria-modal="true" aria-labelledby="pe-title" data-testid="pe-panel" data-areas={areas.length} data-image={!!current?.image} data-busy={busy} className="flex max-h-full w-full max-w-[1240px] flex-col overflow-hidden rounded-[10px] bg-white text-[#2B2B2B] shadow-2xl">
        <header className="flex shrink-0 items-center gap-3 border-b border-[#E5E5E5] px-5 py-3">
          <div className="min-w-0 flex-1">
            <h2 id="pe-title" className="text-[17px] font-semibold leading-tight">Configure Pop-up · {element.name}</h2>
            <p className="text-[12.5px] text-[#646465]">The pop-up that opens on a press on the element, drawn on a dashboard layout image: each area shows the data or the image you map to it.</p>
          </div>
          <EditClose testId="pe-close" onClose={close} disabled={busy === "saving" || busy === "removing"} />
        </header>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/svg+xml" data-testid="pe-file" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
        {!current?.image ? (
          <div className="flex min-h-[320px] flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
            <p className="text-[15px] font-semibold">Select or upload a Dashboard Layout Image</p>
            <p className="max-w-[560px] text-[13px] text-[#646465]">A PNG, JPG or SVG of at most 5 MB. Its cards, tiles and names are read as the areas of the pop-up; you can draw others on it by hand.</p>
            <button type="button" data-testid="pe-upload" disabled={!!busy} onClick={() => file.current?.click()} className="cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-4 py-2 text-[14px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">
              {busy === "reading" ? "Reading the image…" : "Select image"}
            </button>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4 lg:flex-row lg:overflow-hidden">
            <div ref={frame} className="min-w-0 flex-1 lg:overflow-auto">
              <p className="mb-2 text-[12px] text-[#646465]">Drag on the image to draw an area; drag an area to move it, its corner to size it.</p>
              {size ? (
                <div
                  data-canvas
                  data-testid="pe-canvas"
                  data-scale={k}
                  onPointerDown={down}
                  onPointerMove={move}
                  onPointerUp={up}
                  onPointerCancel={up}
                  className="relative cursor-crosshair touch-none select-none border border-[#E3E8EF]"
                  style={{ width: size.w * k, height: size.h * k }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- the uploaded layout image, served by this app's API */}
                  <img src={current.image} alt={`Layout image of the pop-up of ${element.name}`} draggable={false} className="pointer-events-none block h-full w-full" />
                  {areas.map((a, n) => (
                    <div
                      key={a.id}
                      data-area={a.id}
                      data-testid={`pe-box-${a.id}`}
                      title={a.label}
                      className={`absolute cursor-move border-2 ${selected === a.id ? "border-[#2F55D4] bg-[#2F55D4]/15" : statusOf(a).tone !== "none" ? "border-[#15803D] bg-[#15803D]/10" : "border-[#F59E0B] bg-[#F59E0B]/10"}`}
                      style={{ left: a.box.x * k, top: a.box.y * k, width: a.box.w * k, height: a.box.h * k }}
                    >
                      <span className="pointer-events-none absolute left-0 top-0 rounded-br bg-[#1F2933] px-1 text-[10px] font-bold leading-[14px] text-white">{n + 1}</span>
                      {selected === a.id ? <span data-handle={a.id} data-testid={`pe-size-${a.id}`} className="absolute -bottom-1.5 -right-1.5 h-3 w-3 cursor-se-resize rounded-sm border border-white bg-[#2F55D4]" /> : null}
                    </div>
                  ))}
                  {draft ? <div className="pointer-events-none absolute border-2 border-dashed border-[#2F55D4]" style={{ left: draft.x * k, top: draft.y * k, width: draft.w * k, height: draft.h * k }} /> : null}
                </div>
              ) : null}
            </div>
            <div className="flex w-full shrink-0 flex-col gap-2 lg:w-[470px] lg:overflow-y-auto" data-testid="pe-areas">
              <p className="text-[12.5px] font-semibold text-[#40566D]">{areas.length ? `${areas.length} area${areas.length === 1 ? "" : "s"} on the image` : "No area yet: draw one on the image."}</p>
              {areas.map((a, n) => (
                <PopupAreaCard
                  key={a.id}
                  n={n + 1}
                  area={a}
                  element={element.id}
                  api={api}
                  options={options}
                  clusters={clusters}
                  panel={panel}
                  time={time}
                  status={statusOf(a)}
                  selected={selected === a.id}
                  removable={!keeps(a.id)}
                  onSelect={() => setSelected(a.id)}
                  onChange={(next) => change(a.id, next)}
                  onMap={(next) => map(a.id, next)}
                  onIcon={() => setIconOf(a.id)}
                  onCluster={(clusterID) => {
                    map(a.id, { clusterID });
                    onCluster(clusterID);
                  }}
                  onRemove={() => setAreas((all) => all.filter((x) => x.id !== a.id))}
                  onError={setError}
                />
              ))}
            </div>
          </div>
        )}
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#E5E5E5] px-5 py-3 text-[12.5px] text-[#646465]">
          {error ? (
            <p role="alert" data-testid="pe-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p>
          ) : (
            <p data-testid="pe-notice" className="min-w-0 flex-1">{busy === "reading" ? "Reading the image…" : notes.length ? notes.join(" ") : current?.image ? "The image is saved; the areas and their data are saved with “Save pop-up”." : "Nothing is saved until an image is uploaded."}</p>
          )}
          {current?.image ? (
            <>
              <button type="button" data-testid="pe-change" disabled={!!busy} onClick={() => file.current?.click()} className={button}>{busy === "reading" ? "Reading the image…" : "Change image"}</button>
              {mayRemove ? <button type="button" data-testid="pe-delete" disabled={!!busy} onClick={remove} className={button}>Remove pop-up</button> : null}
            </>
          ) : null}
          <button type="button" data-testid="pe-cancel" onClick={close} className={button}>Cancel</button>
          <button type="button" data-testid="pe-save" disabled={!current?.image || !!busy} onClick={save} className="cursor-pointer rounded border border-[#1F2933] bg-[#1F2933] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#111827] disabled:cursor-not-allowed disabled:opacity-50">
            {busy === "saving" ? "Saving…" : "Save pop-up"}
          </button>
        </footer>
      </section>
      {size && forIcon ? <AreaIconPicker key={forIcon.id} area={forIcon} size={size} api={api} onApply={(icon) => change(forIcon.id, icon)} onClose={() => setIconOf(null)} /> : null}
      {question}
    </div>
  );
}
