"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LOCATION_IMAGE_MAX, LOCATION_NAME_MAX, STOREYS_MAX } from "@/services/dashboard/locations";

/** What the dialog needs of a location that is changed. */
export interface EditedLocation {
  id: string;
  name: string;
  storeys: number;
  /** The fewest floors it may be changed to. */
  minStoreys: number;
  image: string | null;
  builtIn: boolean;
}

const TYPES = /\.(png|jpe?g|webp)$/i;
const field = "mt-1.5 w-full rounded border border-[#CBD5E2] bg-white px-3 py-2 text-[14px] font-normal text-[#192839] outline-none focus:border-[#2F55D4] focus:shadow-[0_0_0_3px_rgba(47,85,212,0.15)]";

/** The blank picture of a location that has none. */
export function NoPicture({ small = false }: { small?: boolean }) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-[#F1F5FA] text-[#8A9BB0]">
      <svg width={small ? 28 : 34} height={small ? 28 : 34} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <circle cx="9" cy="10" r="1.8" />
        <path d="M3 17l5-5 4 4 3-3 6 6" />
      </svg>
      <span className="text-[12px]">No picture</span>
    </div>
  );
}

/**
 * Add a location, or change one: its name, the total number of floors of its building and (not
 * required) its picture, with a preview before it is saved. Saved on the server for the organisation.
 */
function LocationDialog({ location, onClose }: { location: EditedLocation | null; onClose: () => void }) {
  const router = useRouter();
  const editing = location !== null;
  const min = location?.minStoreys ?? 1;
  const [name, setName] = useState(location?.name ?? "");
  const [storeys, setStoreys] = useState(location ? String(location.storeys) : "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  // Editing: the picture saved now, until it is taken away or another one is chosen.
  const [kept, setKept] = useState(location?.image ?? null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const first = useRef<HTMLInputElement>(null);

  // The address of the preview is given back to the browser when another file is picked or the window closes.
  const made = useRef("");
  useEffect(() => () => URL.revokeObjectURL(made.current), []);
  useEffect(() => first.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  const choose = (chosen: File | undefined) => {
    if (!chosen) return;
    if (!TYPES.test(chosen.name)) return setError("Use a PNG, JPG or WebP image.");
    if (chosen.size > LOCATION_IMAGE_MAX) return setError("The image is larger than 5 MB.");
    setError("");
    URL.revokeObjectURL(made.current);
    made.current = URL.createObjectURL(chosen);
    setPreview(made.current);
    setFile(chosen);
  };
  const dropPicture = () => {
    URL.revokeObjectURL(made.current);
    made.current = "";
    setPreview("");
    setFile(null);
    setKept(null);
  };

  const typed = name.replace(/\s+/g, " ").trim();
  const count = Number(storeys);
  const problem = !typed
    ? "Give the location a name."
    : !storeys.trim() || !Number.isInteger(count) || count < 1
      ? "Give the total number of floors as a whole number, 1 or more."
      : count > STOREYS_MAX
        ? `A location can have at most ${STOREYS_MAX} floors.`
        : count < min
          ? `${location?.name} needs at least ${min} floors.`
          : "";

  const save = async () => {
    if (busy) return;
    if (problem) return setError(problem);
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("name", typed);
      form.append("storeys", String(count));
      if (file) form.append("image", file);
      else if (editing && location.image && !kept) form.append("removeImage", "1");
      const res = await fetch(editing ? `/api/locations/${location.id}` : "/api/locations", { method: editing ? "PATCH" : "POST", cache: "no-store", body: form });
      const json = await res.json().catch(() => null);
      if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token, then try again.");
      if (!res.ok || !json?.success) throw new Error(json?.error || (editing ? "The location could not be changed." : "The location could not be added."));
      router.refresh();
      onClose();
    } catch (e) {
      setError((e as Error)?.message || "The location could not be saved.");
      setBusy(false);
    }
  };

  const shown = preview || kept;
  const floorsHint = !editing
    ? "All floors of the building, the ground floor counted. Each floor gets its dashboard when you add it on the location's page."
    : min > 1
      ? location.builtIn && min === 5
        ? "At least 5: level 1 is the reception and the 4th and 5th floor have their dashboards."
        : `At least ${min}: level ${min} has a floor with a dashboard.`
      : "All floors of the building, the ground floor counted.";

  return (
    <div data-testid="location-form-overlay" className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(25,40,57,0.45)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="location-form-title" data-testid="location-form" data-mode={editing ? "edit" : "add"} className="flex max-h-full w-full max-w-[560px] flex-col overflow-hidden rounded-lg bg-white text-[#192839] shadow-[0_12px_40px_rgba(25,40,57,0.25)]">
        <header className="flex shrink-0 items-center gap-3 border-b border-[#CBD5E2] px-5 py-3.5">
          <div className="min-w-0">
            <h2 id="location-form-title" className="text-[17px] font-semibold leading-tight">{editing ? `Edit ${location.name}` : "Add location"}</h2>
            <p className="text-[12.5px] text-[#40566D]">{editing ? "The location keeps its floors, dashboards and access." : "The new location starts with no floor. Add its floors on its page."}</p>
          </div>
          <button type="button" aria-label="Close" data-testid="location-form-close" onClick={onClose} disabled={busy} className="ml-auto shrink-0 cursor-pointer rounded px-2 py-1 text-[16px] text-[#40566D] hover:bg-[#F1F5FA]">✕</button>
        </header>
        <form className="flex min-h-0 flex-col gap-4 overflow-auto p-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label className="block text-[12.5px] font-semibold text-[#40566D]">
            LOCATION NAME
            <input ref={first} type="text" value={name} maxLength={LOCATION_NAME_MAX} placeholder="Pune" data-testid="location-form-name" onChange={(e) => { setName(e.target.value); setError(""); }} className={field} />
          </label>
          <label className="block text-[12.5px] font-semibold text-[#40566D]">
            TOTAL FLOORS
            <input type="number" inputMode="numeric" min={min} max={STOREYS_MAX} step={1} value={storeys} placeholder="5" data-testid="location-form-storeys" onChange={(e) => { setStoreys(e.target.value); setError(""); }} className={field} />
            <span className="mt-1.5 block text-[12px] font-normal leading-relaxed">{floorsHint}</span>
          </label>
          <div>
            <p className="mb-1.5 text-[12.5px] font-semibold text-[#40566D]">
              LOCATION IMAGE <span className="font-normal">(not required)</span>
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="h-[140px] overflow-hidden rounded-md border border-[#CBD5E2] sm:w-[200px] sm:shrink-0">
                {shown ? (
                  // eslint-disable-next-line @next/next/no-img-element -- the user's own file (a blob address) or the saved picture
                  <img data-testid="location-form-preview" src={shown} alt="The picture of the location" className="h-full w-full object-cover" />
                ) : (
                  <NoPicture small />
                )}
              </div>
              <div
                data-testid="location-form-drop"
                onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files?.[0]); }}
                className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-[#2F55D4] px-3 py-4 text-center text-[13px] text-[#40566D] ${over ? "bg-[#E6EBFA]" : "bg-[#F7F9FF]"}`}
              >
                <b className="max-w-full truncate">{file ? file.name : "Drop a picture here"}</b>
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" data-testid="location-form-choose" onClick={() => input.current?.click()} className="cursor-pointer rounded border border-[#2F55D4] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#2F55D4] hover:bg-[#E6EBFA]">
                    {shown ? "Choose another" : "Choose file"}
                  </button>
                  {shown ? (
                    <button type="button" data-testid="location-form-remove-image" onClick={dropPicture} className="cursor-pointer rounded border border-[#CBD5E2] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#B42318] hover:bg-[#FDF5F4]">
                      Remove picture
                    </button>
                  ) : null}
                </div>
                <span className="text-[12px]">PNG, JPG or WebP · up to 5 MB</span>
                <input ref={input} type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" data-testid="location-form-file" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
              </div>
            </div>
            <span className="mt-1.5 block text-[12px] leading-relaxed text-[#40566D]">Without a picture the card shows a blank one.</span>
          </div>
          {/* Enter in a field saves the form. */}
          <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
        </form>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#CBD5E2] px-5 py-3 text-[12.5px] text-[#40566D]">
          {error ? <p role="alert" data-testid="location-form-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p> : <p className="min-w-0 flex-1">Saved on the server for your organisation.</p>}
          <button type="button" data-testid="location-form-cancel" onClick={onClose} disabled={busy} className="cursor-pointer rounded border border-[#CBD5E2] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#192839] hover:bg-[#F1F5FA]">Cancel</button>
          <button type="button" data-testid="location-form-save" disabled={busy} onClick={() => void save()} className="cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Saving…" : editing ? "Save changes" : "Add location"}
          </button>
        </footer>
      </section>
    </div>
  );
}

/** The column on the right of the location cards: it opens Add location. */
export function AddLocationCard() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-testid="location-add"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-[140px] shrink-0 cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-[#9DB0E8] bg-white/60 p-4 text-center text-[#2F55D4] hover:border-[#2F55D4] hover:bg-[#F7F9FF] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_rgba(47,85,212,0.25)] sm:w-[150px]"
      >
        <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-[#E6EBFA] text-[28px] font-semibold leading-none">+</span>
        <span className="text-[16px] font-bold">Add location</span>
        <span className="max-w-[220px] text-[12.5px] leading-relaxed text-[#40566D]">Name, total floors and a picture</span>
      </button>
      {open ? <LocationDialog location={null} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** The pencil after a location's status: it opens the location's name, floors and picture. */
export function EditLocationButton({ location }: { location: EditedLocation }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-testid={`location-edit-${location.id}`}
        aria-haspopup="dialog"
        aria-label={`Edit ${location.name}`}
        title="Edit name, floors and picture"
        onClick={() => setOpen(true)}
        className="flex h-[30px] w-[30px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#CBD5E2] bg-white text-[#40566D] hover:border-[#2F55D4] hover:bg-[#E6EBFA] hover:text-[#2F55D4]"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </button>
      {open ? <LocationDialog location={location} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
