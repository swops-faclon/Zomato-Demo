"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePanelGuard } from "@/components/editing/EditPanel";
import { announceFloorChange } from "@/components/floorSync";
import { DesignZonesEdit } from "@/components/floor4/DesignZonesEdit";
import { Floor4PlanEdit } from "@/components/floor4/Floor4PlanEdit";
import { FLOOR4_PLAN_IMAGE } from "@/components/floor4/plan";
import { useFloor } from "@/components/floors/FloorContext";
import { useMayHere } from "@/components/floors/useMayHere";
import type { Floor4Layout, Floor4Mapping } from "@/services/dashboard/floor4";
import type { FloorModel, FloorModelView } from "@/services/dashboard/floorModel";
import { floorTree, modelZones, placesOf, planMap } from "@/services/dashboard/floorTree";
import { hasPart, move, remove, removeCorner, type Part, type Tool } from "./ops";
import { CheckPanel, EquipmentPanel, HistoryPanel, PartPanel, ZonesPanel } from "./Panels";
import { PlanCanvas, type Shown } from "./PlanCanvas";
import "./model-editor.css";

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: "select", label: "Select", hint: "Press a part to select it, or drag a frame round several. Drag what is selected to move it. Delete removes it." },
  { id: "pan", label: "Move view", hint: "Drag the plan. The wheel zooms." },
  { id: "wall", label: "Wall", hint: "Drag from one end to the other. An end near another wall joins it." },
  { id: "room", label: "Room", hint: "Drag from corner to corner." },
  { id: "door", label: "Door", hint: "Press on a wall." },
  { id: "column", label: "Column", hint: "Press on the plan." },
  { id: "stairs", label: "Stairs", hint: "Press on the plan." },
  { id: "lift", label: "Lift", hint: "Press on the plan." },
  { id: "desk", label: "Workstation", hint: "Press on the plan: a desk with its chairs and people." },
  { id: "meeting", label: "Meeting table", hint: "Press on the plan: a table with its chairs and people." },
  { id: "cafe", label: "Café table", hint: "Press on the plan." },
  { id: "cabinet", label: "Cabinet", hint: "Press on the plan." },
  { id: "seat", label: "Chair", hint: "Press on the plan: a chair with someone in it." },
  { id: "person", label: "Person", hint: "Press on the plan: someone standing." },
];
/** The same without the removal, for a person who may edit and not delete. */
const SELECT_HINT = "Press a part to select it, or drag a frame round several. Drag what is selected to move it.";
const TABS = [
  { id: "part", label: "Selected" },
  { id: "equipment", label: "Equipment" },
  { id: "zones", label: "Zones" },
  { id: "check", label: "Check" },
  { id: "history", label: "Versions" },
] as const;
type Tab = (typeof TABS)[number]["id"];
const LAYERS: { id: keyof Shown; label: string }[] = [{ id: "picture", label: "Picture" }, { id: "rooms", label: "Rooms" }, { id: "building", label: "Walls and doors" }, { id: "furniture", label: "Furniture and people" }, { id: "zones", label: "Zones" }, { id: "equipment", label: "Equipment" }];
const UNDO_MAX = 60;
/** Two or three letters for a marker on the plan. */
const short = (label: string) => {
  const n = label.match(/\d+(?!.*\d)/)?.[0] ?? "";
  return `${label.replace(/[^a-z]/gi, "").slice(0, n ? 1 : 2).toUpperCase()}${n}`.slice(0, 3) || "•";
};

/**
 * Edit 3D model: the administrator's editor of a floor's model, one for every floor of every location. The plan is
 * shown from above with the model drawn over the floor's own picture. Walls, rooms, doors, furniture and people are
 * changed here; zones are changed in the same zone editor as on the main dashboard, and equipment is only given its
 * place and zone. A draft is kept until it is published; only the published model is shown to everyone.
 * Edit does not delete: a person without the Delete right adds, moves and changes parts, and is offered nothing that
 * takes a saved one away (a part, the draft, an earlier version or a new reading in its place). The server refuses it as well.
 */
export function ModelEditor({ api, floor, layout, mapping, image, view, onView, onPreview, onFloorSaved, onClose }: {
  api: string;
  floor: number;
  layout: Floor4Layout;
  mapping: Floor4Mapping;
  image: string | null;
  view: FloorModelView;
  /** The server's newest answer about the model. */
  onView: (view: FloorModelView) => void;
  /** Shows a model in the 3D view before it is saved; null: back to the saved one. */
  onPreview: (model: FloorModel | null) => void;
  /** The zones or the picture were saved: the floor is read again. */
  onFloorSaved: () => void;
  onClose: () => void;
}) {
  const { name } = useFloor();
  const { remove: mayRemove } = useMayHere();
  // What the server last gave, and the model being changed. A newer one from the server is taken as long as nothing here was changed.
  const [base, setBase] = useState<{ stamp: number; model: FloorModel | null }>({ stamp: view.stamp, model: view.draft ?? view.model });
  const [model, setModel] = useState<FloorModel | null>(base.model);
  const dirty = model !== base.model;
  const newer = view.stamp > base.stamp && view.state !== "reading";
  const take = (next: FloorModelView) => {
    const given = next.draft ?? next.model;
    setBase({ stamp: next.stamp, model: given });
    setModel(given);
  };
  if (newer && !dirty) take(view);
  const [past, setPast] = useState<FloorModel[]>([]);
  const [ahead, setAhead] = useState<FloorModel[]>([]);
  const [tool, setTool] = useState<Tool>("select");
  const [roomWalls, setRoomWalls] = useState(true);
  const [placing, setPlacing] = useState<string | null>(null);
  const [picked, setPicked] = useState<Part[]>([]);
  const [corner, setCorner] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>(view.report?.questions.length ? "check" : "part");
  const [shown, setShown] = useState<Shown>({ picture: true, rooms: true, building: true, furniture: true, zones: true, equipment: true });
  const [doing, setDoing] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [zoning, setZoning] = useState(false);
  const [looking, setLooking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => dialog.current?.focus(), []);

  const busy = !!doing || view.state === "reading";
  const selected = useMemo(() => (model ? picked.filter((p) => hasPart(model, p)) : []), [model, picked]);
  const tree = useMemo(() => floorTree(layout, mapping), [layout, mapping]);
  const zones = useMemo(() => (model ? modelZones(tree, planMap(layout, model.height), model) : []), [tree, layout, model]);
  const places = useMemo(() => placesOf(tree, zones, model), [tree, zones, model]);
  const markers = useMemo(() => tree.equipment.flatMap((e) => {
    const p = places[e.id];
    return p?.at ? [{ id: e.id, label: e.label, short: short(e.label), at: p.at, sure: p.how === "given" }] : [];
  }), [tree, places]);
  /** Where each parameter's reading comes from, as it is set on the main dashboard. */
  const names = useMemo(() => Object.fromEntries(Object.entries(mapping).map(([id, s]) => [id, s.mode === "sensor" ? `${s.devID} · ${s.sensor}` : "a cluster"])), [mapping]);

  /** One step, which Undo takes back. */
  const record = useCallback((before: FloorModel) => {
    setPast((all) => [...all.slice(-(UNDO_MAX - 1)), before]);
    setAhead([]);
    setDone("");
  }, []);
  const set = useCallback((next: FloorModel) => {
    if (!model || next === model) return;
    record(model);
    setModel(next);
  }, [model, record]);
  const undo = useCallback(() => {
    const last = past.at(-1);
    if (!last || !model) return;
    setAhead((all) => [...all, model]);
    setPast(past.slice(0, -1));
    setModel(last);
  }, [past, model]);
  const redo = useCallback(() => {
    const next = ahead.at(-1);
    if (!next || !model) return;
    setPast((all) => [...all, model]);
    setAhead(ahead.slice(0, -1));
    setModel(next);
  }, [ahead, model]);
  const select = useCallback((parts: Part[]) => {
    setPicked(parts);
    setCorner(null);
    if (parts.length) setTab(parts.length === 1 && parts[0].k === "equipment" ? "equipment" : "part");
  }, []);
  // What may be taken off the plan: anything with the Delete right; otherwise a part drawn here and not saved yet, the corner of an
  // outline (its shape is changed, nothing is deleted) and the place given to a piece of equipment.
  const removable = useMemo(() => mayRemove || selected.every((p) => p.k === "equipment" || p.k === "boundary" || !base.model || !hasPart(base.model, p)), [mayRemove, selected, base.model]);
  const removeSelected = useCallback(() => {
    if (!model || !selected.length) return;
    const only = selected[0];
    // With a corner selected, Delete takes that corner, not the whole room.
    if (corner !== null && selected.length === 1 && (only.k === "room" || only.k === "boundary")) set(removeCorner(model, only, corner));
    else if (only.k !== "boundary") {
      if (!removable) return;
      set(remove(model, selected));
      setPicked([]);
    }
    setCorner(null);
  }, [model, selected, corner, removable, set]);

  /** Asks the server for something, and shows what came of it. */
  const ask = async (what: string, init: RequestInit, after: string): Promise<boolean> => {
    setDoing(what);
    setError("");
    setDone("");
    try {
      const res = await fetch(`${api}/model`, init);
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || "The server did not answer. Try again.");
      const next = json.data as FloorModelView;
      take(next);
      onView(next);
      setDone(after);
      announceFloorChange(floor);
      return true;
    } catch (e) {
      setError((e as Error)?.message || "It could not be done. Try again.");
      return false;
    } finally {
      setDoing("");
    }
  };
  const put = (action: "draft" | "publish" | "discard" | "restore", more: Record<string, unknown>, what: string, after: string) => ask(what, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, stamp: base.stamp, ...more }) }, after);
  const saveDraft = () => put("draft", { model }, "Saving the draft…", "Draft saved. It is not shown to others until you publish it.");
  const publish = async () => {
    if (!(await put("publish", { model }, "Publishing…", "Published. Everyone who can open this floor now sees this model."))) return false;
    onPreview(null);
    setLooking(false);
    return true;
  };
  const readAgain = () => ask("Reading the floor’s picture…", { method: "POST" }, "The picture was read again. Check the new draft, then publish it.");
  const addPicture = (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return ask("Reading the other picture…", { method: "POST", body: form }, "What the other picture shows was added to the draft.");
  };
  const look = () => {
    onPreview(model);
    setLooking(true);
  };
  const back = () => {
    onPreview(null);
    setLooking(false);
  };
  const leave = () => {
    if (dirty && !leaving) setLeaving(true);
    else onClose();
  };
  // The browser's Back does not take the editor away: it asks as the ✕ does.
  usePanelGuard({ dirty, onBack: () => setLeaving(dirty && !looking) });

  // Keys work on the plan, not while something is typed or chosen in a box.
  useEffect(() => {
    if (looking || zoning) return;
    const key = (e: KeyboardEvent) => {
      const { target } = e;
      if (target instanceof HTMLElement && (target.matches("input:not([type=checkbox]), select, textarea") || target.isContentEditable)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (ctrl && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removeSelected();
      } else if (e.key === "Escape") {
        setTool("select");
        setPlacing(null);
        setPicked([]);
        setCorner(null);
      } else if (e.key.startsWith("Arrow") && model && selected.length && selected[0].k !== "boundary") {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        set(move(model, selected, e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0, e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0));
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [looking, zoning, undo, redo, removeSelected, model, selected, set]);

  const pickTool = (next: Tool) => {
    setTool(next);
    setPlacing(null);
  };
  const { design } = layout;
  const zoneEditor = zoning ? (
    design?.plan ? (
      <DesignZonesEdit api={api} name={name} design={{ ...design, plan: design.plan }} image={image} onImage={() => { announceFloorChange(floor); onFloorSaved(); }} onSaved={() => { setZoning(false); announceFloorChange(floor); onFloorSaved(); }} onClose={() => setZoning(false)} />
    ) : !design ? (
      <Floor4PlanEdit layout={layout} equipment={layout} image={image} onImage={() => { announceFloorChange(floor); onFloorSaved(); }} onSaved={() => { setZoning(false); announceFloorChange(floor); onFloorSaved(); }} onClose={() => setZoning(false)} />
    ) : null
  ) : null;

  if (looking)
    return (
      <div className="me-look" role="status" data-testid="me-look">
        <span><b>Preview.</b> This is the model as you changed it. Others still see the published one.</span>
        <button type="button" className="me-plain" data-testid="me-look-back" onClick={back}>Back to the editor</button>
        <button type="button" className="me-strong" data-testid="me-look-publish" disabled={busy} onClick={() => void publish()}>{doing || "Publish"}</button>
        {error ? <p className="me-error" role="alert">{error}</p> : null}
      </div>
    );

  return (
    <>
      <div className="me" role="dialog" aria-modal="true" aria-labelledby="me-title" tabIndex={-1} ref={dialog} data-testid="model-editor" data-dirty={dirty} data-version={view.version} data-waiting={view.waiting} data-busy={busy}>
        <header className="me-head">
          <div>
            <h2 id="me-title">Edit 3D model · {name}</h2>
            <p>{view.state === "reading" ? "The picture of this floor is being read…" : view.version ? `Version ${view.version} is published${view.waiting ? "; a draft waits to be published" : ""}.` : model ? "Nothing is published yet." : "This floor has no 3D model yet."}</p>
          </div>
          <span className="me-grow" />
          <button type="button" className="me-plain" data-testid="me-undo" disabled={!past.length} onClick={undo} title="Undo (Ctrl+Z)">Undo</button>
          <button type="button" className="me-plain" data-testid="me-redo" disabled={!ahead.length} onClick={redo} title="Redo (Ctrl+Y)">Redo</button>
          {view.waiting && view.model && mayRemove ? <button type="button" className="me-plain" data-testid="me-discard" disabled={busy} onClick={() => void put("discard", {}, "Dropping the draft…", "The draft was dropped. The published model is shown.")}>Drop the draft</button> : null}
          <button type="button" className="me-plain" data-testid="me-preview" disabled={!model || busy} onClick={look}>Preview in 3D</button>
          <button type="button" className="me-plain" data-testid="me-save" disabled={!model || !dirty || busy} onClick={() => void saveDraft()}>Save draft</button>
          <button type="button" className="me-strong" data-testid="me-publish" disabled={!model || busy || (!dirty && !view.waiting && view.version > 0)} onClick={() => void publish()}>Publish</button>
          <button type="button" className="me-plain" data-testid="me-close" aria-label="Close" onClick={leave}>✕</button>
        </header>
        {leaving ? (
          <div className="me-ask" role="alertdialog" aria-label="Changes not saved" data-testid="me-leave">
            <span>Your last changes are not saved.</span>
            <button type="button" className="me-strong" disabled={busy} onClick={async () => { if (await saveDraft()) onClose(); }}>Save as a draft and close</button>
            <button type="button" className="me-danger" data-testid="me-leave-drop" onClick={onClose}>Close without saving</button>
            <button type="button" className="me-plain" onClick={() => setLeaving(false)}>Go on editing</button>
          </div>
        ) : null}
        {doing || error || done || (newer && dirty) ? (
          <p className={error ? "me-error" : "me-note"} role={error ? "alert" : "status"} data-testid="me-message">
            {doing || error || (newer && dirty ? "Someone else changed this model. Load the newest one to go on; your own changes since your last save are then lost." : done)}
            {newer && dirty ? <button type="button" className="me-plain" onClick={() => { take(view); setPast([]); setAhead([]); setError(""); }}>Load the newest</button> : null}
          </p>
        ) : null}
        {!model ? (
          <div className="me-start" data-testid="me-start">
            <h3>{view.state === "reading" ? "Building the 3D model…" : "Build the 3D model from this floor’s picture"}</h3>
            <p>{view.error ?? "The picture of the floor plan is read: its boundary, rooms, walls, doors, furniture and people. You check the result here and publish it. Until then the floor looks as it does now."}</p>
            <button type="button" className="me-strong" data-testid="me-create" disabled={busy} onClick={() => void readAgain()}>{busy ? "Reading the picture…" : "Read the picture"}</button>
          </div>
        ) : (
          <div className="me-body">
            <nav className="me-tools" aria-label="Tools">
              {TOOLS.map((t) => <button key={t.id} type="button" data-testid={`me-tool-${t.id}`} aria-pressed={tool === t.id} title={t.id === "select" && !mayRemove ? SELECT_HINT : t.hint} onClick={() => pickTool(t.id)}>{t.label}</button>)}
              {tool === "room" ? <label className="me-check"><input type="checkbox" checked={roomWalls} onChange={(e) => setRoomWalls(e.target.checked)} /> With partitions</label> : null}
              <fieldset>
                <legend>Show</legend>
                {LAYERS.map((l) => <label key={l.id} className="me-check"><input type="checkbox" data-testid={`me-layer-${l.id}`} checked={shown[l.id]} onChange={(e) => setShown((all) => ({ ...all, [l.id]: e.target.checked }))} /> {l.label}</label>)}
              </fieldset>
            </nav>
            <div className="me-middle">
              <PlanCanvas model={model} image={image ?? FLOOR4_PLAN_IMAGE} tool={placing ? "equipment" : tool} roomWalls={roomWalls} placing={placing} selected={selected} corner={corner} zones={zones} markers={markers} shown={shown} locked={busy} onSelect={select} onCorner={setCorner} onDraw={setModel} onDone={record}
                onAdd={(next, part) => {
                  set(next);
                  if (part) select([part]);
                  if (placing) setPlacing(null);
                }} />
              <p className="me-tip" data-testid="me-tip">{placing ? `Press on the plan where ${tree.equipment.find((e) => e.id === placing)?.label ?? "it"} stands. Esc cancels.` : tool === "select" && !mayRemove ? SELECT_HINT : TOOLS.find((t) => t.id === tool)?.hint}</p>
            </div>
            <aside className="me-side">
              <div className="me-tabs" role="tablist">
                {TABS.map((t) => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} data-testid={`me-tab-${t.id}`} onClick={() => setTab(t.id)}>{t.label}{t.id === "check" && view.report?.questions.length ? ` (${view.report.questions.length})` : ""}</button>)}
              </div>
              <div className="me-panel" role="tabpanel">
                {tab === "part" ? <PartPanel model={model} selected={selected.filter((p) => p.k !== "equipment" || selected.length > 1)} corner={corner} removable={removable} mayRemove={mayRemove} onSet={set} onRemove={removeSelected} onSelect={select} /> : null}
                {tab === "equipment" ? <EquipmentPanel tree={tree} zones={zones} places={places} model={model} names={names} placing={placing} selected={selected.find((p) => p.k === "equipment")?.id ?? null} onPlace={setPlacing} onSet={set} onSelect={(id) => setPicked([{ k: "equipment", id }])} /> : null}
                {tab === "zones" ? <ZonesPanel zones={zones} places={places} tree={tree} names={names} canEdit={!busy && (!design || !!design.plan)} mayRemove={mayRemove} onEdit={() => setZoning(true)} /> : null}
                {tab === "check" ? <CheckPanel model={model} zones={zones} view={view} busy={busy} mayRead={mayRemove || !!view.error} onReadAgain={() => void readAgain()} onPicture={(file) => void addPicture(file)} /> : null}
                {tab === "history" ? <HistoryPanel view={view} busy={busy} mayRestore={mayRemove} onRestore={(version) => void put("restore", { version }, "Bringing the version back…", `Version ${version} is the draft now. Publish it to show it to everyone.`)} /> : null}
              </div>
            </aside>
          </div>
        )}
      </div>
      {zoneEditor}
    </>
  );
}
