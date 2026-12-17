"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { usePanelGuard } from "@/components/editing/EditPanel";
import { FLOOR_LIST } from "@/components/floors/useFloors";
import { FLOOR_SETTINGS } from "@/components/floors/useFloorSettings";
import { announceFloorChange } from "@/components/floorSync";
import { BUILT_IN_FLOORS } from "@/services/dashboard/locations";

/** What the question names of the location. */
export interface DeletedLocation {
  id: string;
  name: string;
  /** The names of its floors that have a dashboard. */
  floors: string[];
  builtIn: boolean;
}

/** Asked before a location is deleted: what goes with it, by name. Nothing is deleted before Confirm Delete. */
function DeleteQuestion({ location, onCancel, onDeleted }: { location: DeletedLocation; onCancel: () => void; onDeleted: () => void }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const { floors } = location;
  // The floors that no new location can have again.
  const builtIn = location.builtIn ? BUILT_IN_FLOORS.map((f) => f.name).filter((name) => floors.includes(name)) : [];
  // Escape and Back close this question only, not the panel under it, and wait while the location is being deleted.
  const close = () => {
    if (!busy) onCancel();
  };
  usePanelGuard({ dirty: false, onEscape: close, onBack: close });
  useEffect(() => cancel.current?.focus({ preventScroll: true }), []);

  const confirm = async () => {
    // One request only: the button is shut while it is on its way.
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/locations/${location.id}`, { method: "DELETE", cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (res.status === 401) throw new Error(json?.error || "Not signed in to IOsense. Open the dashboard with your SSO token, then try again.");
      // Deleted already (in another window): the list is read again, without it.
      if (!res.ok && res.status !== 404) throw new Error(json?.error || "The location could not be deleted.");
      // Every open page of this browser (the tabs, the 3D page) reads its floors again.
      announceFloorChange(FLOOR_SETTINGS);
      announceFloorChange(FLOOR_LIST);
      router.refresh();
      onDeleted();
    } catch (e) {
      setError((e as Error)?.message || "The location could not be deleted.");
      setBusy(false);
    }
  };

  return (
    <div data-testid="location-delete-overlay" className="fixed inset-0 z-[80] flex items-center justify-center bg-[rgba(25,40,57,0.45)] p-4">
      <section role="alertdialog" aria-modal="true" aria-labelledby="location-delete-title" aria-describedby="location-delete-text" data-testid="location-delete-panel" className="flex max-h-full w-full max-w-[520px] flex-col overflow-hidden rounded-lg bg-white text-[#192839] shadow-[0_12px_40px_rgba(25,40,57,0.25)]">
        <header className="shrink-0 border-b border-[#CBD5E2] px-5 py-3.5">
          <h2 id="location-delete-title" className="text-[17px] font-semibold leading-tight">Delete location</h2>
        </header>
        <div id="location-delete-text" className="flex min-h-0 flex-col gap-3 overflow-y-auto p-5 text-[14px] leading-relaxed">
          <p>
            Delete the location <b data-testid="location-delete-name">{location.name}</b>?
          </p>
          <ul className="list-disc space-y-1 pl-5 text-[13.5px] text-[#40566D]">
            <li>It is removed from the whole application: its card, its pages and its 3D view.</li>
            <li data-testid="location-delete-floors">
              {floors.length ? (
                <>
                  {floors.length === 1 ? "Its floor with a dashboard is deleted with it: " : `Its ${floors.length} floors with a dashboard are deleted with it: `}
                  <b className="text-[#192839]">{floors.join(", ")}</b>. Their layouts, pictures, data mapping and pop-up settings are deleted from the server.
                </>
              ) : (
                "It has no floor with a dashboard."
              )}
            </li>
            {builtIn.length ? <li data-testid="location-delete-built-in">{`The ${builtIn.length === 1 ? "dashboard" : "dashboards"} of the ${builtIn.join(" and the ")} came with the application. A new location cannot bring ${builtIn.length === 1 ? "it" : "them"} back, even with the same name.`}</li> : null}
            <li>The access that sub-users have to it is removed.</li>
            <li>No other location is changed, and no device, sensor or cluster is changed in IOsense.</li>
            <li>This cannot be undone.</li>
          </ul>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#CBD5E2] px-5 py-3 text-[12.5px]">
          {error ? <p role="alert" data-testid="location-delete-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p> : <span className="min-w-0 flex-1" />}
          <button ref={cancel} type="button" data-testid="location-delete-cancel" onClick={close} disabled={busy} className="cursor-pointer rounded border border-[#CBD5E2] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#192839] hover:bg-[#F1F5FA] disabled:cursor-not-allowed disabled:opacity-50">Cancel</button>
          <button type="button" data-testid="location-delete-confirm" disabled={busy} onClick={() => void confirm()} className="cursor-pointer rounded border border-[#B42318] bg-[#B42318] px-3.5 py-1.5 text-[14px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Deleting…" : "Confirm Delete"}
          </button>
        </footer>
      </section>
    </div>
  );
}

/**
 * Delete location, in the foot of a location's edit panel. Only the master user has that panel, and the server refuses
 * the deletion to anybody else in any case.
 */
export function DeleteLocation({ location, disabled, onDeleted }: { location: DeletedLocation; disabled: boolean; onDeleted: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button type="button" data-testid="location-form-delete" aria-haspopup="dialog" disabled={disabled} onClick={() => setAsking(true)} className="shrink-0 cursor-pointer max-sm:order-last max-sm:w-full rounded border border-[#B42318] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#B42318] hover:bg-[#FDF5F4] disabled:cursor-not-allowed disabled:opacity-50">
        Delete location
      </button>
      {asking ? <DeleteQuestion location={location} onCancel={() => setAsking(false)} onDeleted={onDeleted} /> : null}
    </>
  );
}
