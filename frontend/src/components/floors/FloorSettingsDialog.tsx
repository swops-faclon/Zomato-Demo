"use client";

import { useState } from "react";
import { EditClose, useEditPanel } from "@/components/editing/EditPanel";
import { FLOOR_NAME_MAX, type FloorRecord } from "@/services/dashboard/floors";

/**
 * The settings of an added floor: its name, and taking the floor away. Everything else of the
 * floor (picture, zones, equipment, mapping) is changed with the floor's own EDIT buttons.
 * The name belongs to the Edit right and the removal to the Delete right: a part the person has not the
 * right for is not shown, and the server refuses it in any case.
 */
export function FloorSettingsDialog({ floor, taken, mayEdit = true, mayRemove = true, onRenamed, onRemoved, onClose }: { floor: FloorRecord; mayEdit?: boolean; mayRemove?: boolean; /** The names of the other floors, in small letters. */ taken: string[]; onRenamed: (floor: FloorRecord, floors: FloorRecord[]) => void; onRemoved: (floors: FloorRecord[]) => void; onClose: () => void }) {
  const [name, setName] = useState(floor.name);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Removing asks a second time: it cannot be undone.
  const [removing, setRemoving] = useState(!mayEdit);

  const send = async (init: RequestInit, fallback: string) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/floors/${floor.id}`, { cache: "no-store", ...init });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || fallback);
      return json.data as { floor?: FloorRecord; floors: FloorRecord[] };
    } catch (e) {
      setError((e as Error)?.message || fallback);
      setBusy(false);
      return null;
    }
  };
  const typed = name.replace(/\s+/g, " ").trim();
  const rename = async () => {
    if (!typed) return setError("Give the floor a name.");
    if (taken.includes(typed.toLowerCase())) return setError(`There is a floor named “${typed}” already. Give this floor another name.`);
    const done = await send({ method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: typed }) }, "The floor could not be changed.");
    if (done?.floor) onRenamed(done.floor, done.floors);
  };
  const remove = async () => {
    const done = await send({ method: "DELETE" }, "The floor could not be removed.");
    if (done) onRemoved(done.floors);
  };
  const { close, question } = useEditPanel({ dirty: typed !== floor.name, busy, onSave: rename, onClose });

  return (
    <div data-testid="floor-settings-overlay" className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(25,40,57,0.45)] p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="floor-settings-title" data-testid="floor-settings-panel" className="flex w-full max-w-[520px] flex-col overflow-hidden rounded-lg bg-white text-[#192839] shadow-[0_12px_40px_rgba(25,40,57,0.25)]">
        <header className="flex items-center gap-3 border-b border-[#CBD5E2] px-5 py-3.5">
          <div className="min-w-0">
            <h2 id="floor-settings-title" className="text-[17px] font-semibold leading-tight">{mayEdit ? "Floor settings" : "Delete floor"} · {floor.name}</h2>
            <p className="text-[12.5px] text-[#40566D]">Level {floor.number} of the building.</p>
          </div>
          <EditClose testId="floor-settings-close" onClose={close} disabled={busy} className="ml-auto" />
        </header>
        <div className="flex flex-col gap-4 p-5">
          {mayEdit ? <label className="block text-[12.5px] font-semibold text-[#40566D]">
            FLOOR NAME
            <input type="text" value={name} maxLength={FLOOR_NAME_MAX} data-testid="floor-settings-name" onChange={(e) => { setName(e.target.value); setError(""); }} onKeyDown={(e) => { if (e.key === "Enter") void rename(); }} className="mt-1.5 w-full rounded border border-[#CBD5E2] bg-white px-3 py-2 text-[14px] text-[#192839] outline-none focus:border-[#2F55D4] focus:shadow-[0_0_0_3px_rgba(47,85,212,0.15)]" />
          </label> : null}
          <div className="rounded border border-[#CBD5E2] bg-[#F1F5FA] px-3.5 py-3 text-[13px] leading-relaxed text-[#40566D]">
            {removing && mayRemove ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="min-w-0 flex-1">Remove <b>{floor.name}</b> with its picture, zones, equipment and mapping? This cannot be undone. No other floor is changed.</span>
                <button type="button" data-testid="floor-settings-remove-no" disabled={busy} onClick={() => (mayEdit ? setRemoving(false) : onClose())} className="cursor-pointer rounded border border-[#CBD5E2] bg-white px-3 py-1 text-[13px] font-semibold text-[#192839] hover:bg-white">Keep the floor</button>
                <button type="button" data-testid="floor-settings-remove-yes" disabled={busy} onClick={() => void remove()} className="cursor-pointer rounded border border-[#B42318] bg-[#B42318] px-3 py-1 text-[13px] font-semibold text-white disabled:opacity-50">Remove the floor</button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="min-w-0 flex-1">The picture, zones, equipment and mapping of this floor are changed with its own EDIT buttons.</span>
                {mayRemove ? <button type="button" data-testid="floor-settings-remove" disabled={busy} onClick={() => setRemoving(true)} className="cursor-pointer rounded border border-[#B42318] bg-white px-3 py-1 text-[13px] font-semibold text-[#B42318] hover:bg-[#FDF5F4]">Remove floor…</button> : null}
              </div>
            )}
          </div>
        </div>
        <footer className="flex flex-wrap items-center gap-3 border-t border-[#CBD5E2] px-5 py-3 text-[12.5px] text-[#40566D]">
          {error ? <p role="alert" data-testid="floor-settings-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p> : <p className="min-w-0 flex-1">Saved on the server for your organisation.</p>}
          <button type="button" data-testid="floor-settings-cancel" onClick={close} disabled={busy} className="cursor-pointer rounded border border-[#CBD5E2] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#192839] hover:bg-[#F1F5FA]">Cancel</button>
          {mayEdit ? <button type="button" data-testid="floor-settings-save" disabled={busy || typed === floor.name} onClick={() => void rename()} className="cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Saving…" : "Save name"}
          </button> : null}
        </footer>
      </section>
      {question}
    </div>
  );
}
