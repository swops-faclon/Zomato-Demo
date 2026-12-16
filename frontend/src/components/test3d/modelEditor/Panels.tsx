"use client";

import { useState, type ReactNode } from "react";
import { boundsOf, countModel, insidePoints, ROOM_KINDS, ROOM_NAME_MAX, TABLE_KINDS, type FloorModel, type FloorModelView, type ModelCounts, type ModelDoor, type ModelPerson, type ModelSeat, type ModelTable, type Pt, type RoomKind, type TableKind, type WallKind } from "@/services/dashboard/floorModel";
import type { EquipmentPlace, FloorTree, ModelZone } from "@/services/dashboard/floorTree";
import { change, chairsFor, clearRoom, metres, PART_LABEL, partOf, removeCorner, seatForWidth, sizeRoom, type Part, type PartKind } from "./ops";

/** A number typed by a person: it is used when the box is left or Enter is pressed, so a half-typed number changes nothing. */
function NumberBox({ label, value, unit = "m", min, max, step = 0.1, digits = 1, id, onSet }: { label: string; value: number; unit?: string; min: number; max: number; step?: number; digits?: number; id: string; onSet: (v: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const use = () => {
    const v = Number(typed);
    if (typed !== null && typed.trim() && Number.isFinite(v) && v.toFixed(digits) !== value.toFixed(digits)) onSet(Math.min(max, Math.max(min, v)));
    setTyped(null);
  };
  return (
    <label className="me-field">
      <span>{label}</span>
      <span className="me-number">
        <input type="number" data-testid={id} min={min} max={max} step={step} value={typed ?? value.toFixed(digits)} onChange={(e) => setTyped(e.target.value)} onBlur={use} onKeyDown={(e) => { if (e.key === "Enter") use(); }} />
        {unit}
      </span>
    </label>
  );
}
function Choice<T extends string>({ label, value, list, id, onSet }: { label: string; value: T; list: { id: T; label: string }[]; id: string; onSet: (v: T) => void }) {
  return (
    <label className="me-field">
      <span>{label}</span>
      <select data-testid={id} value={value} onChange={(e) => onSet(e.target.value as T)}>
        {list.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
  );
}
const WALLS: { id: WallKind; label: string }[] = [{ id: "outer", label: "Outer wall" }, { id: "solid", label: "Wall" }, { id: "glass", label: "Glass partition" }];
const kinds = <T extends string>(list: { kind: T; label: string }[]) => list.map((k) => ({ id: k.kind, label: k.label }));

/** The properties of what is selected on the plan. `set` records one step that Undo takes back. */
export function PartPanel({ model, selected, corner, removable, mayRemove, onSet, onRemove, onSelect }: { model: FloorModel; selected: Part[]; corner: number | null; /** What is selected may be taken away. */ removable: boolean; /** The person has the Delete right on this floor. */ mayRemove: boolean; onSet: (next: FloorModel) => void; onRemove: () => void; onSelect: (parts: Part[]) => void }) {
  const m = metres(model);
  if (selected.length > 1) {
    const count = new Map<string, number>();
    for (const p of selected) count.set(PART_LABEL[p.k], (count.get(PART_LABEL[p.k]) ?? 0) + 1);
    return (
      <section className="me-box" data-testid="me-part" data-count={selected.length}>
        <h3>{selected.length} things selected</h3>
        <p>{[...count].map(([name, n]) => `${name}: ${n}`).join(" · ")}</p>
        <p>Drag one of them to move them all.</p>
        {removable ? <button type="button" className="me-danger" data-testid="me-remove" onClick={onRemove}>Remove them</button> : null}
      </section>
    );
  }
  const part = selected[0];
  if (!part || part.k === "boundary") {
    const b = boundsOf(model.outline);
    return (
      <section className="me-box" data-testid="me-part" data-count={selected.length}>
        <h3>The floor</h3>
        <NumberBox label="Width of the floor (about)" id="me-floor-width" value={(b.x1 - b.x0) * m} min={4} max={400} onSet={(v) => onSet({ ...model, seat: seatForWidth(model, v) })} />
        <div className="me-field"><span>Depth of the floor (about)</span><b>{((b.y1 - b.y0) * m).toFixed(1)} m</b></div>
        <p>Sizes in metres are estimated from the chairs on the plan. Enter the true width, and every size and the people follow it.</p>
        <label className="me-check"><input type="checkbox" data-testid="me-lights" checked={model.lights} onChange={(e) => onSet({ ...model, lights: e.target.checked })} /> Ceiling lights</label>
        {part ? (
          <>
            <p>Drag a corner to change the boundary. A small circle on a side adds a corner.</p>
            {corner !== null && model.outline.length > 3 ? <button type="button" className="me-danger" onClick={() => onSet(removeCorner(model, part, corner))}>Remove this corner</button> : null}
          </>
        ) : (
          <button type="button" className="me-plain" data-testid="me-boundary" onClick={() => onSelect([{ k: "boundary", id: "boundary" }])}>Change the floor boundary</button>
        )}
      </section>
    );
  }
  const e = partOf(model, part);
  if (!e || part.k === "equipment") return null;
  const k = part.k as PartKind;
  const set = (next: Record<string, unknown>) => onSet(change(model, k, part.id, next as never));
  let fields: ReactNode = null;
  if (k === "room") {
    const room = e as FloorModel["rooms"][number];
    const b = boundsOf(room.outline);
    const [w, d] = [b.x1 - b.x0, b.y1 - b.y0];
    const inside = [...model.tables, ...model.seats, ...model.people].filter((t) => insidePoints(room.outline, t.x, t.y)).length;
    fields = (
      <>
        <label className="me-field"><span>Name</span><input key={room.id} type="text" data-testid="me-room-name" maxLength={ROOM_NAME_MAX} defaultValue={room.name} placeholder="Not named" onBlur={(ev) => { if (ev.target.value.trim() !== room.name) set({ name: ev.target.value.trim() }); }} onKeyDown={(ev) => { if (ev.key === "Enter") ev.currentTarget.blur(); }} /></label>
        <Choice<RoomKind> label="Use" id="me-room-kind" value={room.kind} list={kinds(ROOM_KINDS)} onSet={(v) => set({ kind: v })} />
        <NumberBox label="Width (about)" id="me-room-w" value={w * m} min={0.5} max={200} onSet={(v) => onSet(sizeRoom(model, part.id, v / m, d))} />
        <NumberBox label="Depth (about)" id="me-room-d" value={d * m} min={0.5} max={200} onSet={(v) => onSet(sizeRoom(model, part.id, w, v / m))} />
        {inside && mayRemove ? <button type="button" className="me-plain" data-testid="me-room-clear" onClick={() => onSet(clearRoom(model, part.id))}>Take its furniture and people out ({inside})</button> : null}
        {corner !== null && room.outline.length > 3 ? <button type="button" className="me-plain" onClick={() => onSet(removeCorner(model, part, corner))}>Remove this corner</button> : null}
      </>
    );
  } else if (k === "wall") {
    const wall = e as FloorModel["walls"][number];
    fields = (
      <>
        <Choice<WallKind> label="Type" id="me-wall-kind" value={wall.kind} list={WALLS} onSet={(v) => set({ kind: v })} />
        <div className="me-field"><span>Length (about)</span><b>{(Math.hypot(wall.a[0] - wall.b[0], wall.a[1] - wall.b[1]) * m).toFixed(1)} m</b></div>
        <NumberBox label="Thickness" id="me-wall-t" value={wall.t * m} min={0.03} max={2} step={0.01} digits={2} onSet={(v) => set({ t: v / m })} />
      </>
    );
  } else if (k === "door") {
    const door = e as ModelDoor;
    fields = (
      <>
        <NumberBox label="Width" id="me-door-w" value={door.w * m} min={0.4} max={8} onSet={(v) => set({ w: v / m })} />
        <NumberBox label="Direction" unit="°" id="me-turn" value={door.turn} min={0} max={359} step={15} digits={0} onSet={(v) => set({ turn: v })} />
        <button type="button" className="me-plain" onClick={() => set({ side: door.side === 1 ? -1 : 1 })}>Open to the other side</button>
      </>
    );
  } else if (k === "seat" || k === "person") {
    const seat = e as ModelSeat | ModelPerson;
    fields = (
      <>
        {k === "seat" ? <label className="me-check"><input type="checkbox" data-testid="me-seat-person" checked={!!(seat as ModelSeat).person} onChange={(ev) => set({ person: ev.target.checked ? true : undefined })} /> Someone sits here</label> : null}
        <NumberBox label="Looks to" unit="°" id="me-turn" value={seat.face} min={0} max={359} step={15} digits={0} onSet={(v) => set({ face: v })} />
      </>
    );
  } else {
    const box = e as ModelTable;
    fields = (
      <>
        {k === "table" ? (
          <>
            <Choice<TableKind> label="Type" id="me-table-kind" value={box.kind} list={kinds(TABLE_KINDS)} onSet={(v) => set({ kind: v })} />
            <label className="me-check"><input type="checkbox" checked={!!box.round} onChange={(ev) => set({ round: ev.target.checked ? true : undefined })} /> Round</label>
          </>
        ) : null}
        <NumberBox label="Width" id="me-box-w" value={box.w * m} min={0.2} max={60} onSet={(v) => set({ w: v / m })} />
        <NumberBox label="Depth" id="me-box-d" value={box.d * m} min={0.2} max={60} onSet={(v) => set({ d: v / m })} />
        {k === "stairs" ? <Choice<"x" | "y"> label="Steps lie" id="me-stairs-along" value={(e as FloorModel["stairs"][number]).along} list={[{ id: "x", label: "Left to right" }, { id: "y", label: "Top to bottom" }]} onSet={(v) => set({ along: v })} /> : null}
        {k === "table" && box.kind !== "cabinet" && mayRemove ? <button type="button" className="me-plain" onClick={() => onSet({ ...model, seats: [...model.seats.filter((s) => s.table !== box.id), ...chairsFor(model, box, true)] })}>Set its chairs again</button> : null}
      </>
    );
  }
  return (
    <section className="me-box" data-testid="me-part" data-count={1} data-kind={k}>
      <h3>{PART_LABEL[k]}</h3>
      {fields}
      {removable ? <button type="button" className="me-danger" data-testid="me-remove" onClick={onRemove}>Remove this {PART_LABEL[k].toLowerCase()}</button> : null}
    </section>
  );
}

/** The equipment of the floor's dashboard: where each stands, its zone, and the parameters it brings with it. */
export function EquipmentPanel({ tree, zones, places, model, names, placing, selected, onPlace, onSet, onSelect }: { tree: FloorTree; zones: ModelZone[]; places: Record<string, EquipmentPlace>; model: FloorModel; /** The device and sensor of each mapped parameter. */ names: Record<string, string>; placing: string | null; selected: string | null; onPlace: (id: string | null) => void; onSet: (next: FloorModel) => void; onSelect: (id: string) => void }) {
  const assign = (id: string, zone: string) => {
    const given = model.equipment[id];
    if (!zone) {
      if (!given) return;
      onSet({ ...model, equipment: { ...model.equipment, [id]: { x: given.x, y: given.y } } });
      return;
    }
    // Equipment with no place yet is put in the middle of the zone it is given to, beside what stands there already.
    const z = zones.find((x) => x.id === zone)!;
    const there = Object.values(model.equipment).filter((p) => p.zone === zone).length;
    const at: Pt = given ? [given.x, given.y] : places[id]?.at ?? [z.middle[0] + ((there % 4) - 1.5) * model.seat * 2.4, z.middle[1] + Math.floor(there / 4) * model.seat * 2.4];
    onSet({ ...model, equipment: { ...model.equipment, [id]: { x: at[0], y: at[1], zone } } });
  };
  if (!tree.equipment.length) return <p className="me-empty">The dashboard of this floor has no equipment yet. Add it on the main dashboard: it is then listed here.</p>;
  return (
    <>
      <p className="me-hint">This is the equipment of the floor’s main dashboard, with its own devices and sensors. Here you only say where it stands.</p>
      {tree.cards.map((card) => (
        <section key={card.id} className="me-card">
          <h3>{card.title}</h3>
          {tree.equipment.filter((e) => e.card === card.id).map((e) => {
            const place = places[e.id];
            const given = model.equipment[e.id];
            return (
              <div key={e.id} className="me-eq" data-testid={`me-eq-${e.id}`} data-how={place?.how} data-zone={place?.zone ?? ""} aria-current={selected === e.id}>
                <button type="button" className="me-eq-name" disabled={!place?.at} onClick={() => onSelect(e.id)} title={place?.at ? "Show it on the plan" : undefined}>{e.label}</button>
                <small>{place?.how === "given" ? "Placed" : place?.how === "named" ? "In the room its name gives" : "No place yet"}</small>
                <ul>
                  {e.parameters.map((p) => <li key={p.id}>{p.name}: {names[p.id] ?? "not mapped"}</li>)}
                </ul>
                <div className="me-row">
                  <select aria-label={`Zone of ${e.label}`} data-testid={`me-eq-zone-${e.id}`} value={given?.zone ?? ""} onChange={(ev) => assign(e.id, ev.target.value)}>
                    <option value="">{place?.zone && !given?.zone ? `${zones.find((z) => z.id === place.zone)?.name ?? "Zone"} (where it stands)` : "No zone chosen"}</option>
                    {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                  </select>
                  <button type="button" className="me-plain" data-testid={`me-eq-place-${e.id}`} aria-pressed={placing === e.id} onClick={() => onPlace(placing === e.id ? null : e.id)}>{placing === e.id ? "Click on the plan…" : given ? "Move" : "Place"}</button>
                  {given ? <button type="button" className="me-plain" aria-label={`Take the place of ${e.label} away`} onClick={() => onSet({ ...model, equipment: Object.fromEntries(Object.entries(model.equipment).filter(([id]) => id !== e.id)) })}>✕</button> : null}
                </div>
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}

export function ZonesPanel({ zones, places, tree, names, canEdit, mayRemove, onEdit }: { zones: ModelZone[]; places: Record<string, EquipmentPlace>; tree: FloorTree; names: Record<string, string>; canEdit: boolean; mayRemove: boolean; onEdit: () => void }) {
  return (
    <>
      <p className="me-hint">The zones are those of the floor’s main dashboard, so both pages always have the same ones.</p>
      <button type="button" className="me-strong" data-testid="me-edit-zones" disabled={!canEdit} onClick={onEdit}>{mayRemove ? "Draw, rename, add or remove zones" : "Draw, rename or add zones"}</button>
      {zones.length ? null : <p className="me-empty">No zone yet. Draw the zones of this floor before you publish its model.</p>}
      {zones.map((z) => {
        const mine = tree.equipment.filter((e) => places[e.id]?.zone === z.id);
        return (
          <div key={z.id} className="me-zone" data-testid={`me-zone-${z.id}`} data-by={z.by} style={{ borderLeftColor: z.color }}>
            <b>{z.name}</b>
            {z.by === "drawn" ? null : <small className="me-warn">{z.by === "room" ? "No boundary drawn: the room under its name is used" : "No boundary yet: draw it"}</small>}
            <ul>{z.parameters.map((p) => <li key={p.id}>{p.name}: {names[p.id] ?? "not mapped"}</li>)}</ul>
            {mine.length ? <small>Equipment: {mine.map((e) => e.label).join(", ")}</small> : null}
          </div>
        );
      })}
    </>
  );
}

const COUNT_LABEL: [keyof ModelCounts, string][] = [["zones", "Zones"], ["rooms", "Rooms"], ["walls", "Walls and partitions"], ["doors", "Doors"], ["columns", "Columns"], ["stairs", "Stairs"], ["lifts", "Lifts"], ["tables", "Tables and desks"], ["seats", "Chairs"], ["people", "People"]];
export function CheckPanel({ model, zones, view, busy, mayRead, onReadAgain, onPicture }: { model: FloorModel; zones: ModelZone[]; view: FloorModelView; busy: boolean; /** Reading again takes the place of the draft, so it is the Delete right's. */ mayRead: boolean; onReadAgain: () => void; onPicture: (file: File) => void }) {
  const counts = countModel(model, zones.length);
  const [sure, setSure] = useState(false);
  const { report } = view;
  return (
    <>
      <section className="me-card" data-testid="me-found">
        <h3>On this floor</h3>
        {COUNT_LABEL.map(([key, label]) => <div key={key} className="me-field"><span>{label}</span><b data-testid={`me-count-${key}`}>{counts[key]}</b></div>)}
      </section>
      {report?.questions.length ? (
        <section className="me-card me-questions" data-testid="me-questions">
          <h3>Please check</h3>
          <ul>{report.questions.map((q) => <li key={q}>{q}</li>)}</ul>
        </section>
      ) : null}
      {report?.notes.length ? <section className="me-card"><h3>Good to know</h3><ul>{report.notes.map((q) => <li key={q}>{q}</li>)}</ul></section> : null}
      <section className="me-card">
        <h3>Pictures of this floor</h3>
        <p>{view.pictures === 1 || !view.pictures ? "The model was read from one picture." : `The model was read from ${view.pictures} pictures.`} Another picture of the same floor adds the rooms, walls and furniture that this one does not show.</p>
        <label className="me-file me-plain" aria-disabled={busy}>
          Add another picture
          <input type="file" data-testid="me-picture" accept="image/png,image/jpeg,image/svg+xml" disabled={busy} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onPicture(file); }} />
        </label>
        {!mayRead ? null : sure ? (
          <div className="me-row">
            <button type="button" className="me-danger" data-testid="me-read-yes" disabled={busy} onClick={() => { setSure(false); onReadAgain(); }}>Yes, read it again</button>
            <button type="button" className="me-plain" onClick={() => setSure(false)}>No</button>
          </div>
        ) : <button type="button" className="me-plain" data-testid="me-read" disabled={busy} onClick={() => setSure(true)}>Read the floor’s picture again</button>}
        {mayRead && sure ? <p className="me-warn">The new reading takes the place of the draft. The published model and the places of the equipment stay.</p> : null}
      </section>
    </>
  );
}

export function HistoryPanel({ view, busy, mayRestore, onRestore }: { view: FloorModelView; busy: boolean; /** An earlier version takes the place of the draft and of what was added since, so it is the Delete right's. */ mayRestore: boolean; onRestore: (version: number) => void }) {
  if (!view.history?.length) return <p className="me-empty">Nothing is published yet. Every published version is kept here, the last ten.</p>;
  return view.history.map((h) => (
    <div key={h.version} className="me-zone" data-testid={`me-version-${h.version}`}>
      <b>Version {h.version}{h.version === view.version ? " · published" : ""}</b>
      <small>{new Date(h.at).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} · {h.how === "read" ? "read from the picture" : `edited${h.by ? ` by ${h.by}` : ""}`}</small>
      <small>{h.counts.zones} zones · {h.counts.rooms} rooms · {h.counts.walls} walls · {h.counts.tables} tables · {h.counts.people} people</small>
      {!mayRestore || (h.version === view.version && !view.waiting) ? null : h.earlier ? <small>Of an earlier picture of the floor</small> : <button type="button" className="me-plain" disabled={busy} data-testid={`me-restore-${h.version}`} onClick={() => onRestore(h.version)}>Bring this version back as a draft</button>}
    </div>
  ));
}
