"use client";

import { useCallback, useEffect, useState } from "react";
import { EditClose, useEditPanel } from "@/components/editing/EditPanel";
import { sameDraft } from "@/components/editing/sameDraft";
import { FLOOR4_LABEL_MAX, FLOOR4_ZONE_NAME_MAX } from "@/services/dashboard/floor4";
import type { DetectCategory, Detected } from "@/services/dashboard/floorDetect";

/** What the user chose to put on the layout, with the names as corrected. */
export interface DetectChoice {
  zones: { name: string; x: number; y: number; width: number; height: number }[];
  equipment: { category: DetectCategory; name: string; x: number; y: number; zone: string }[];
}

const CATEGORIES: { id: DetectCategory; name: string }[] = [
  { id: "eb", name: "EB" },
  { id: "dg", name: "DG" },
  { id: "ahu", name: "AHU" },
  { id: "csu", name: "CSU" },
  { id: "vrv", name: "VRV" },
  { id: "yoga", name: "Yoga Air Purifier" },
  { id: "other", name: "Other" },
];

interface Row {
  use: boolean;
  name: string;
  review: boolean;
}

/** The lines as they were read, before anything is corrected. */
const rowsOf = (detected: Detected) => ({
  zones: detected.zones.map((z): Row => ({ use: !!z.name, name: z.name, review: z.review })),
  equipment: detected.equipment.map((e): Row & { category: DetectCategory } => ({ use: !!e.name, name: e.name, review: e.review, category: e.category })),
});

/**
 * The summary of what was read from the floor's picture: rooms and zones, and equipment by kind
 * with their counts. Each line can be corrected or left out; a line that could not be read is
 * marked "Needs review" and is not used until it has a name. Choosing "Add to the layout" puts
 * the lines into EDIT FLOOR LAYOUT, where they can still be changed; nothing is saved here, and
 * no device, sensor or mapping is read or changed.
 */
export function Floor4DetectDialog({ api, floorName, onApply, onClose }: { api: string; floorName: string; onApply: (choice: DetectChoice) => void; onClose: () => void }) {
  const [state, setState] = useState<"loading" | "reading" | "ready" | "off" | "error">("loading");
  const [error, setError] = useState("");
  const [found, setFound] = useState<Detected | null>(null);
  const [zones, setZones] = useState<Row[]>([]);
  const [equipment, setEquipment] = useState<(Row & { category: DetectCategory })[]>([]);

  const show = useCallback((detected: Detected) => {
    setFound(detected);
    const rows = rowsOf(detected);
    setZones(rows.zones);
    setEquipment(rows.equipment);
    setState("ready");
  }, []);

  const read = useCallback(
    async (signal?: AbortSignal) => {
      setState("reading");
      setError("");
      try {
        const res = await fetch(`${api}/detect`, { method: "POST", cache: "no-store", signal });
        const json = await res.json().catch(() => null);
        if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token first.");
        if (!res.ok || !json?.success) throw new Error(json?.error || "The picture could not be read.");
        show(json.data.detected as Detected);
      } catch (e) {
        if (signal?.aborted) return;
        setError((e as Error)?.message || "The picture could not be read.");
        setState("error");
      }
    },
    [api, show],
  );

  useEffect(() => {
    const controller = new AbortController();
    // The last reading is shown when there is one; else the picture is read now.
    fetch(`${api}/detect`, { cache: "no-store", signal: controller.signal })
      .then((res) => res.json())
      .then((json) => {
        if (!json?.success) throw new Error(json?.error || "The reading could not be opened.");
        if (json.data.detected) show(json.data.detected as Detected);
        else if (!json.data.configured) setState("off");
        else void read(controller.signal);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        setError((e as Error)?.message || "The reading could not be opened.");
        setState("error");
      });
    return () => controller.abort();
  }, [api, read, show]);

  const apply = () => {
    if (!found) return;
    onApply({
      zones: found.zones.flatMap((z, i) => (zones[i]?.use && zones[i].name.trim() ? [{ name: zones[i].name.trim(), x: z.x, y: z.y, width: z.width, height: z.height }] : [])),
      equipment: found.equipment.flatMap((e, i) => (equipment[i]?.use && equipment[i].name.trim() ? [{ category: equipment[i].category, name: equipment[i].name.trim(), x: e.x, y: e.y, zone: e.zone }] : [])),
    });
  };

  const { close, question } = useEditPanel({ dirty: state === "ready" && !!found && !sameDraft(rowsOf(found), { zones, equipment }), onSave: apply, onClose });

  const chosen = zones.filter((z) => z.use && z.name.trim()).length + equipment.filter((e) => e.use && e.name.trim()).length;
  const badge = (row: Row) =>
    !row.name.trim() ? (
      <span className="shrink-0 rounded-full bg-[#FEE4E2] px-2 py-0.5 text-[11.5px] font-bold text-[#B42318]">Unidentified</span>
    ) : row.review ? (
      <span className="shrink-0 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11.5px] font-bold text-[#92400E]">Needs review</span>
    ) : (
      <span className="shrink-0 rounded-full bg-[#E8F7EE] px-2 py-0.5 text-[11.5px] font-bold text-[#15803D]">Identified</span>
    );
  const input = "min-w-0 flex-1 rounded border border-[#CFD3D8] px-2.5 py-1.5 text-[13.5px] outline-none focus:border-[#2F55D4]";

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#141C26]/45 p-4" data-testid="f4-detect-overlay">
      <section role="dialog" aria-modal="true" aria-labelledby="f4-detect-title" data-testid="f4-detect-panel" data-state={state} className="flex max-h-full w-full max-w-[760px] flex-col overflow-hidden rounded-[10px] bg-white text-[#2B2B2B] shadow-2xl">
        <header className="flex shrink-0 items-center gap-3 border-b border-[#E5E5E5] px-5 py-3">
          <div className="min-w-0">
            <h2 id="f4-detect-title" className="text-[17px] font-semibold leading-tight">Read the layout from the picture · {floorName}</h2>
            <p className="text-[12.5px] text-[#646465]">Rooms, zones and equipment names found on the uploaded picture. Check each line before you use it.</p>
          </div>
          <EditClose testId="f4-detect-close" onClose={close} className="ml-auto" />
        </header>
        <div className="min-h-0 flex-1 overflow-auto px-5 py-4 text-[13.5px]">
          {state === "loading" || state === "reading" ? (
            <p role="status" data-testid="f4-detect-reading" className="py-8 text-center text-[#40566D]">{state === "reading" ? "Reading the picture… This can take up to a minute." : "Opening…"}</p>
          ) : state === "off" ? (
            <p role="status" data-testid="f4-detect-off" className="rounded border border-[#F2D58A] bg-[#FFF8E1] px-3 py-2.5 leading-relaxed text-[#7A5600]">
              Reading the picture is not set up on this server: it needs an Anthropic API key (<b>ANTHROPIC_API_KEY</b>) in the server’s configuration. Until then, add the zones and the equipment by hand in <b>EDIT FLOOR LAYOUT</b>. Nothing was guessed or added.
            </p>
          ) : state === "error" ? (
            <p role="alert" data-testid="f4-detect-error" className="rounded border border-red-200 bg-red-50 px-3 py-2.5 leading-relaxed text-red-700">{error}</p>
          ) : found ? (
            <>
              <ul data-testid="f4-detect-summary" className="mb-4 flex flex-wrap gap-2 text-[12.5px] font-semibold">
                <li className="rounded bg-[#F1F5FA] px-2.5 py-1">Rooms and zones: {found.zones.length}</li>
                {CATEGORIES.map((c) => (
                  <li key={c.id} data-testid={`f4-detect-count-${c.id}`} className="rounded bg-[#F1F5FA] px-2.5 py-1">{c.name}: {equipment.filter((e) => e.category === c.id).length}</li>
                ))}
              </ul>
              {found.notes ? <p data-testid="f4-detect-notes" className="mb-4 rounded border border-[#F2D58A] bg-[#FFF8E1] px-3 py-2 text-[13px] text-[#7A5600]">Not recognised: {found.notes}</p> : null}
              <h3 className="mb-2 text-[13.5px] font-semibold">Rooms and zones</h3>
              {found.zones.length === 0 ? <p className="mb-4 text-[#646465]">No room or zone could be read from the picture.</p> : null}
              <div className="mb-4 flex flex-col gap-1.5">
                {found.zones.map((z, i) => (
                  <label key={i} data-testid={`f4-detect-zone-${i}`} className="flex items-center gap-2">
                    <input type="checkbox" checked={zones[i].use && !!zones[i].name.trim()} disabled={!zones[i].name.trim()} onChange={(e) => setZones((all) => all.map((r, k) => (k === i ? { ...r, use: e.target.checked } : r)))} aria-label={`Use ${zones[i].name || "this zone"}`} />
                    <input type="text" value={zones[i].name} maxLength={FLOOR4_ZONE_NAME_MAX} placeholder="Name not readable: type it, or leave it out" aria-label={`Zone ${i + 1}: name`} onChange={(e) => setZones((all) => all.map((r, k) => (k === i ? { ...r, name: e.target.value, use: !!e.target.value.trim() } : r)))} className={input} />
                    <small className="w-[110px] shrink-0 truncate text-[#646465]">{z.kind}</small>
                    {badge(zones[i])}
                  </label>
                ))}
              </div>
              <h3 className="mb-2 text-[13.5px] font-semibold">Equipment</h3>
              {found.equipment.length === 0 ? <p className="text-[#646465]">No equipment is named or marked on the picture. None was added: add the equipment of this floor by hand.</p> : null}
              <div className="flex flex-col gap-1.5">
                {found.equipment.map((e, i) => (
                  <div key={i} data-testid={`f4-detect-equip-${i}`} className="flex items-center gap-2">
                    <input type="checkbox" checked={equipment[i].use && !!equipment[i].name.trim()} disabled={!equipment[i].name.trim()} onChange={(ev) => setEquipment((all) => all.map((r, k) => (k === i ? { ...r, use: ev.target.checked } : r)))} aria-label={`Use ${equipment[i].name || "this equipment"}`} />
                    <input type="text" value={equipment[i].name} maxLength={FLOOR4_LABEL_MAX} placeholder="Name not readable: type it, or leave it out" aria-label={`Equipment ${i + 1}: name`} onChange={(ev) => setEquipment((all) => all.map((r, k) => (k === i ? { ...r, name: ev.target.value, use: !!ev.target.value.trim() } : r)))} className={input} />
                    <select value={equipment[i].category} aria-label={`Equipment ${i + 1}: kind`} onChange={(ev) => setEquipment((all) => all.map((r, k) => (k === i ? { ...r, category: ev.target.value as DetectCategory } : r)))} className="w-[150px] shrink-0 rounded border border-[#CFD3D8] bg-white px-2 py-1.5 text-[13px]">
                      {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    {badge(equipment[i])}
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#E5E5E5] px-5 py-3 text-[12.5px] text-[#646465]">
          <p className="min-w-0 flex-1">Names and places only. No device ID, sensor ID or data mapping is read from the picture or changed.</p>
          {state === "ready" || state === "error" ? <button type="button" data-testid="f4-detect-again" onClick={() => void read()} className="cursor-pointer rounded border border-[#CFD3D8] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">Read again</button> : null}
          <button type="button" data-testid="f4-detect-cancel" onClick={close} className="cursor-pointer rounded border border-[#CFD3D8] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">{state === "ready" ? "Cancel" : "Close"}</button>
          {state === "ready" ? (
            <button type="button" data-testid="f4-detect-apply" disabled={!chosen} onClick={apply} className="cursor-pointer rounded border border-[#1F2933] bg-[#1F2933] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#111827] disabled:cursor-not-allowed disabled:opacity-50">Add {chosen} to the layout</button>
          ) : null}
        </footer>
      </section>
      {question}
    </div>
  );
}
