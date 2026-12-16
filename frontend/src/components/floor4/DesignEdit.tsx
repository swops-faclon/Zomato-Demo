"use client";

import { useEffect, useRef, useState } from "react";
import { EditClose, useEditPanel } from "@/components/editing/EditPanel";
import { useMayHere } from "@/components/floors/useMayHere";
import { DESIGN_KINDS, DESIGN_LABEL_MAX, itemName, type DesignKind, type FloorDesign } from "@/services/dashboard/design";
import type { Floor4Layout, Floor4Mapping } from "@/services/dashboard/floor4";

const TYPES = /\.(png|jpe?g|svg)$/i;
const MAX = 5 * 1024 * 1024;
const field = "w-full rounded border border-[#CBD5E2] bg-white px-2.5 py-1.5 text-[13.5px] text-[#192839] outline-none focus:border-[#2F55D4] focus:shadow-[0_0_0_3px_rgba(47,85,212,0.15)]";
const small = "shrink-0 cursor-pointer rounded border border-[#CBD5E2] bg-white px-2 py-1 text-[12.5px] font-semibold text-[#B42318] hover:bg-[#FEF3F2]";

interface Draft {
  sections: { id: string; title: string; kind: DesignKind; items: { id: string; label: string; group?: string; bare?: true }[]; notes: { id: string; text: string }[] }[];
  areas: { id: string; name: string }[];
}
const draftOf = (design: FloorDesign | null): Draft => ({
  sections: (design?.sections ?? []).map((s) => ({ id: s.id, title: s.title, kind: s.kind, items: s.items.map((i) => ({ id: i.id, label: i.label, ...(i.group ? { group: i.group } : {}), ...(i.bare ? { bare: i.bare } : {}) })), notes: (s.notes ?? []).map((n) => ({ id: n.id, text: n.text })) })),
  areas: (design?.areas ?? []).map((a) => ({ id: a.id, name: a.name })),
});

/**
 * UPLOAD / EDIT DESIGN of an added floor. A picture of the floor's dashboard design (or of its floor plan)
 * is read on the server at once, and the floor's page is drawn from it. What was read is listed here to
 * be checked: the names of the cards, tiles and names on the plan can be corrected, what a card's tiles are
 * can be changed, and what should not be on the page can be taken away. Places and colours are the design's.
 */
export function DesignEdit({ api, name, design, onSaved, onClose }: { api: string; name: string; design: FloorDesign | null; onSaved: (layout: Floor4Layout, mapping: Floor4Mapping, image?: string | null) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(design));
  // Edit does not delete: cards, tiles and names are taken off the page by a person with the Delete right only.
  const { remove: mayRemove } = useMayHere();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<"" | "reading" | "saving">("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const shown = useRef(design);
  // A design that was just read is listed at once.
  useEffect(() => {
    if (shown.current === design) return;
    shown.current = design;
    setDraft(draftOf(design));
  }, [design]);

  const choose = (chosen: File | undefined) => {
    if (!chosen) return;
    if (!TYPES.test(chosen.name)) return setError("Use a PNG, JPG, JPEG or SVG image.");
    if (chosen.size > MAX) return setError("The image is larger than 5 MB.");
    setError("");
    setFile(chosen);
  };

  /** Reads the chosen picture into the floor's design. True when it was read. */
  const read = async () => {
    if (!file) {
      setError("Choose the picture of the design first.");
      return false;
    }
    setBusy("reading");
    setError("");
    setDone("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${api}/design`, { method: "POST", cache: "no-store", body: form });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || "The design could not be read.");
      const layout = json.data.layout as Floor4Layout;
      const d = layout.design;
      setDone(d ? `Read: ${d.sections.length} card${d.sections.length === 1 ? "" : "s"}, ${d.sections.reduce((n, s) => n + s.items.length, 0)} tiles, ${d.areas.length} name${d.areas.length === 1 ? "" : "s"} on the plan${d.plan ? ", the floor plan" : ""}${d.legend ? " and its legend" : ""}. Check the names below.` : "Read.");
      setFile(null);
      onSaved(layout, json.data.mapping as Floor4Mapping, json.data.image as string | null);
      return true;
    } catch (e) {
      setError((e as Error)?.message || "The design could not be read.");
      return false;
    } finally {
      setBusy("");
    }
  };

  const save = async () => {
    setBusy("saving");
    setError("");
    try {
      const res = await fetch(`${api}/design`, { method: "PUT", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || "The design could not be saved.");
      onSaved(json.data.layout as Floor4Layout, json.data.mapping as Floor4Mapping);
      onClose();
    } catch (e) {
      setError((e as Error)?.message || "The design could not be saved.");
      setBusy("");
    }
  };

  const setSection = (id: string, change: Partial<Draft["sections"][number]>) => setDraft((d) => ({ ...d, sections: d.sections.map((s) => (s.id === id ? { ...s, ...change } : s)) }));
  const changed = JSON.stringify(draft) !== JSON.stringify(draftOf(design));
  const { close, question } = useEditPanel({
    dirty: changed || !!file,
    busy: !!busy,
    // A picture that is chosen and not read yet is read: it gives the whole design.
    onSave: async () => {
      if (!file) await save();
      else if (await read()) onClose();
    },
    onClose,
  });

  return (
    <div data-testid="design-edit-overlay" className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(25,40,57,0.45)] p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="design-edit-title" data-testid="design-edit" className="flex max-h-full w-full max-w-[960px] flex-col overflow-hidden rounded-lg bg-white text-[#192839] shadow-[0_12px_40px_rgba(25,40,57,0.25)]">
        <header className="flex shrink-0 items-center gap-3 border-b border-[#CBD5E2] px-5 py-3.5">
          <div className="min-w-0">
            <h2 id="design-edit-title" className="text-[17px] font-semibold leading-tight">{design ? "Edit design" : "Upload design"} · {name}</h2>
            <p className="text-[12.5px] text-[#40566D]">The page of this floor is drawn from the picture of its dashboard design: its cards, tiles, floor plan and names on the plan, in the design’s places.</p>
          </div>
          <EditClose testId="design-edit-close" onClose={close} disabled={!!busy} className="ml-auto" />
        </header>
        <div className="min-h-0 flex-1 overflow-auto px-5 py-4 text-[13.5px]">
          <div
            data-testid="design-edit-drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files?.[0]); }}
            className="flex flex-wrap items-center gap-3 rounded-lg border-2 border-dashed border-[#2F55D4] bg-[#F7F9FF] px-4 py-3"
          >
            <div className="min-w-0 flex-1">
              <b className="block truncate">{file ? file.name : design ? "Upload another design" : "Drop the picture of the dashboard design here"}</b>
              <span className="text-[12px] text-[#40566D]">PNG, JPG, JPEG or SVG · up to 5 MB. It is read at once and takes the place of this floor’s layout; a card or tile with the same name keeps its mapping.</span>
            </div>
            <button type="button" data-testid="design-edit-choose" onClick={() => input.current?.click()} disabled={!!busy} className="cursor-pointer rounded border border-[#2F55D4] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#2F55D4] hover:bg-[#E6EBFA]">{file ? "Choose another file" : "Choose file"}</button>
            <button type="button" data-testid="design-edit-read" onClick={() => void read()} disabled={!file || !!busy} className="cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-3 py-1 text-[12.5px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">{busy === "reading" ? "Reading the design…" : "Read the design"}</button>
            <input ref={input} type="file" accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml" data-testid="design-edit-file" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          {done ? <p role="status" data-testid="design-edit-done" className="mt-3 rounded border border-[#B7E4C7] bg-[#ECFDF3] px-3 py-2 text-[#067647]">{done}</p> : null}
          {design?.notes.length ? (
            <ul data-testid="design-edit-notes" className="mt-3 list-disc rounded border border-[#F2D58A] bg-[#FFF8E1] py-2 pl-8 pr-3 text-[12.5px] text-[#7A5600]">
              {design.notes.map((n) => <li key={n}>{n}</li>)}
            </ul>
          ) : null}
          {!design ? null : (
            <>
              <h3 className="mb-2 mt-5 text-[14px] font-semibold text-[#2F55D4]">Cards ({draft.sections.length})</h3>
              {draft.sections.length === 0 ? <p className="text-[#646465]">No card was found in the picture: the page shows the floor plan.</p> : null}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {draft.sections.map((s) => (
                  <div key={s.id} data-testid={`design-edit-card-${s.id}`} className="rounded border border-[#CBD5E2] p-3">
                    <div className="flex items-center gap-2">
                      <input aria-label="Card title" data-testid={`design-edit-title-${s.id}`} value={s.title} maxLength={DESIGN_LABEL_MAX} onChange={(e) => setSection(s.id, { title: e.target.value })} className={`${field} font-semibold`} />
                      {mayRemove ? <button type="button" data-testid={`design-edit-drop-card-${s.id}`} onClick={() => setDraft((d) => ({ ...d, sections: d.sections.filter((x) => x.id !== s.id) }))} className={small} title="Take this card off the page">Remove</button> : null}
                    </div>
                    <select aria-label="What the tiles are" data-testid={`design-edit-kind-${s.id}`} value={s.kind} onChange={(e) => setSection(s.id, { kind: e.target.value as DesignKind })} className={`${field} mt-2 text-[12.5px]`}>
                      {DESIGN_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
                    </select>
                    {s.notes.length ? (
                      // The headings of a table or a unit: the places under one are called by it.
                      <div className="mt-2 rounded bg-[#F7F9FF] p-2" data-testid={`design-edit-notes-${s.id}`}>
                        <span className="mb-1.5 block text-[12px] text-[#40566D]">Headings (a place under a heading takes its name)</span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {s.notes.map((n) => (
                            <input key={n.id} aria-label="Heading" data-testid={`design-edit-note-${n.id}`} value={n.text} maxLength={DESIGN_LABEL_MAX} onChange={(e) => setSection(s.id, { notes: s.notes.map((x) => (x.id === n.id ? { ...x, text: e.target.value } : x)) })} className={field} />
                          ))}
                        </div>
                      </div>
                    ) : null}
                    <ul className="mt-2 flex flex-col gap-1.5">
                      {s.items.map((i) => (
                        <li key={i.id} className="flex items-center gap-2">
                          {i.group && !i.bare ? <span className="shrink-0 text-[12.5px] text-[#40566D]">{i.group} ·</span> : null}
                          {i.bare ? <span data-testid={`design-edit-item-${i.id}`} className="min-w-0 flex-1 truncate px-1 text-[13px]">{itemName(i)}</span> : <input aria-label="Tile name" data-testid={`design-edit-item-${i.id}`} value={i.label} maxLength={DESIGN_LABEL_MAX} onChange={(e) => setSection(s.id, { items: s.items.map((x) => (x.id === i.id ? { ...x, label: e.target.value } : x)) })} className={field} />}
                          {mayRemove ? <button type="button" aria-label={`Remove ${itemName(i)}`} onClick={() => setSection(s.id, { items: s.items.filter((x) => x.id !== i.id) })} className={small}>✕</button> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <h3 className="mb-2 mt-5 text-[14px] font-semibold text-[#2F55D4]">Names on the floor plan ({draft.areas.length})</h3>
              <p className="mb-2 text-[12.5px] text-[#40566D]">Each name shows the temperature status of its area{design.legend ? ` (${design.legend.items.map((i) => i.label).join(", ")})` : ""} once its temperature sensor is mapped with EDIT.</p>
              {draft.areas.length === 0 ? <p className="text-[#646465]">No name was read on the plan.</p> : null}
              <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 md:grid-cols-3">
                {draft.areas.map((a) => (
                  <li key={a.id} className="flex items-center gap-2">
                    <input aria-label="Name on the plan" data-testid={`design-edit-area-${a.id}`} value={a.name} maxLength={DESIGN_LABEL_MAX} onChange={(e) => setDraft((d) => ({ ...d, areas: d.areas.map((x) => (x.id === a.id ? { ...x, name: e.target.value } : x)) }))} className={field} />
                    {mayRemove ? <button type="button" aria-label={`Remove ${a.name}`} onClick={() => setDraft((d) => ({ ...d, areas: d.areas.filter((x) => x.id !== a.id) }))} className={small}>✕</button> : null}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#CBD5E2] px-5 py-3 text-[12.5px] text-[#40566D]">
          {error ? <p role="alert" data-testid="design-edit-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p> : <p className="min-w-0 flex-1">Saved on the server for this floor only. The devices and sensors are mapped with EDIT.</p>}
          <button type="button" data-testid="design-edit-cancel" onClick={close} disabled={!!busy} className="cursor-pointer rounded border border-[#CBD5E2] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#192839] hover:bg-[#F1F5FA]">{changed ? "Cancel" : "Close"}</button>
          {design ? (
            <button type="button" data-testid="design-edit-save" disabled={!!busy || !changed} onClick={() => void save()} className="cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">
              {busy === "saving" ? "Saving…" : "Save"}
            </button>
          ) : null}
        </footer>
      </section>
      {question}
    </div>
  );
}
