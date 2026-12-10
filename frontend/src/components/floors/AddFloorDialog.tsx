"use client";

import { useEffect, useRef, useState } from "react";
import { FLOOR_NAME_MAX, levelInName, type FloorRecord } from "@/services/dashboard/floors";
import { homeLocation, type LocationInfo } from "@/services/dashboard/locations";

const TYPES = /\.(png|jpe?g|svg)$/i;
const MAX = 5 * 1024 * 1024;
const BUILT_IN_NAMES = ["4th floor", "5th floor"];
const field = "w-full rounded border border-[#CBD5E2] bg-white px-3 py-2 text-[14px] text-[#192839] outline-none focus:border-[#2F55D4] focus:shadow-[0_0_0_3px_rgba(47,85,212,0.15)]";

/**
 * Add New Floor: the floor's name, its level in the building and the picture of its layout, with a
 * preview before it is saved. The picture is read on the server when the floor is saved: a picture of the
 * floor's dashboard design gives the floor its cards, tiles, plan and names in the design's places; a picture
 * of a floor plan alone gives the plan. Nothing of another floor is in it and no device is mapped.
 */
export function AddFloorDialog({ floors, location = homeLocation(), onAdded, onClose }: { /** The floors of this location. */ floors: FloorRecord[]; /** The location the floor is added to; left out, Gurgaon. */ location?: LocationInfo; onAdded: (floor: FloorRecord, floors: FloorRecord[]) => void; onClose: () => void }) {
  const free = location.levels.filter((n) => !floors.some((f) => f.number === n));
  const [name, setName] = useState("");
  // The level follows the number in the name ("6th Floor" is level 6) until the user picks one.
  const [picked, setPicked] = useState<number | null>(null);
  const asked = levelInName(name);
  const level = picked ?? (asked !== null && free.includes(asked) ? asked : (free[0] ?? null));
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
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
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const choose = (chosen: File | undefined) => {
    if (!chosen) return;
    if (!TYPES.test(chosen.name)) return setError("Use a PNG, JPG, JPEG or SVG image.");
    if (chosen.size > MAX) return setError("The image is larger than 5 MB.");
    setError("");
    URL.revokeObjectURL(made.current);
    made.current = URL.createObjectURL(chosen);
    setPreview(made.current);
    setFile(chosen);
  };

  const typed = name.replace(/\s+/g, " ").trim();
  const taken = BUILT_IN_NAMES.includes(typed.toLowerCase()) || floors.some((f) => f.name.toLowerCase() === typed.toLowerCase());
  const problem = !typed ? "Give the floor a name." : taken ? `There is a floor named “${typed}” already. Give this floor another name.` : level === null ? "Every free level of the building has a floor already." : !file ? "Upload the picture of the floor’s layout." : "";

  const save = async () => {
    if (problem) return setError(problem);
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("name", typed);
      form.append("number", String(level));
      form.append("location", location.id);
      form.append("image", file as File);
      const res = await fetch("/api/floors", { method: "POST", cache: "no-store", body: form });
      const json = await res.json().catch(() => null);
      if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token, then add the floor.");
      if (!res.ok || !json?.success) throw new Error(json?.error || "The floor could not be added.");
      onAdded(json.data.floor as FloorRecord, json.data.floors as FloorRecord[]);
    } catch (e) {
      setError((e as Error)?.message || "The floor could not be added.");
      setBusy(false);
    }
  };

  return (
    <div data-testid="floor-add-overlay" className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(25,40,57,0.45)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="floor-add-title" data-testid="floor-add-panel" data-level={level ?? ""} className="flex max-h-full w-full max-w-[860px] flex-col overflow-hidden rounded-lg bg-white text-[#192839] shadow-[0_12px_40px_rgba(25,40,57,0.25)]">
        <header className="flex shrink-0 items-center gap-3 border-b border-[#CBD5E2] px-5 py-3.5">
          <div className="min-w-0">
            <h2 id="floor-add-title" className="text-[17px] font-semibold leading-tight">Add New Floor{location.builtIn ? "" : ` · ${location.name}`}</h2>
            <p className="text-[12.5px] text-[#40566D]">The floor’s page is drawn from the picture you upload: its cards, tiles, floor plan and names, in the picture’s own layout.</p>
          </div>
          <button type="button" aria-label="Close" data-testid="floor-add-close" onClick={onClose} disabled={busy} className="ml-auto shrink-0 cursor-pointer rounded px-2 py-1 text-[16px] text-[#40566D] hover:bg-[#F1F5FA]">✕</button>
        </header>
        <div className="grid min-h-0 grid-cols-1 gap-5 overflow-auto p-5 md:grid-cols-[1fr_1.15fr]">
          <div className="flex min-w-0 flex-col gap-4">
            <label className="block text-[12.5px] font-semibold text-[#40566D]">
              FLOOR NAME
              <input ref={first} type="text" value={name} maxLength={FLOOR_NAME_MAX} placeholder="6th Floor" data-testid="floor-add-name" onChange={(e) => { setName(e.target.value); setError(""); }} onKeyDown={(e) => { if (e.key === "Enter") void save(); }} className={`mt-1.5 ${field}`} />
            </label>
            <label className="block text-[12.5px] font-semibold text-[#40566D]">
              LEVEL IN THE BUILDING
              <select value={level ?? ""} data-testid="floor-add-level" disabled={!free.length} onChange={(e) => { setPicked(Number(e.target.value)); setError(""); }} className={`mt-1.5 ${field}`}>
                {free.length ? free.map((n) => <option key={n} value={n}>Level {n}</option>) : <option value="">No free level</option>}
              </select>
              <span className="mt-1.5 block text-[12px] font-normal leading-relaxed text-[#40566D]">{location.builtIn ? "Where the floor stands in the 3D building. Level 1 is the reception; levels 4 and 5 are the existing floors." : `Where the floor stands in the 3D building of ${location.name}.`}</span>
            </label>
            <div>
              <p className="mb-1.5 text-[12.5px] font-semibold text-[#40566D]">DASHBOARD DESIGN OR FLOOR LAYOUT IMAGE</p>
              <div
                data-testid="floor-add-drop"
                onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files?.[0]); }}
                className={`flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[#2F55D4] px-3 py-5 text-center text-[14px] text-[#40566D] ${over ? "bg-[#E6EBFA]" : "bg-[#F7F9FF]"}`}
              >
                <b className="max-w-full truncate">{file ? file.name : "Drop the layout image here"}</b>
                <button type="button" data-testid="floor-add-choose" onClick={() => input.current?.click()} className="cursor-pointer rounded border border-[#2F55D4] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#2F55D4] hover:bg-[#E6EBFA]">
                  {file ? "Choose another file" : "Choose file"}
                </button>
                <span className="text-[12px]">PNG, JPG, JPEG or SVG · up to 5 MB</span>
                <input ref={input} type="file" accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml" data-testid="floor-add-file" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
              </div>
            </div>
          </div>
          <div className="min-w-0">
            <p className="mb-1.5 text-[12.5px] font-semibold text-[#40566D]">PREVIEW</p>
            <div className="flex h-[300px] items-center justify-center overflow-hidden rounded-lg border border-[#CBD5E2] bg-[#F1F5FA]">
              {file && preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- a preview of the user's own file, from a blob address
                <img data-testid="floor-add-preview" src={preview} alt="The layout image of the new floor" className="max-h-full max-w-full object-contain" />
              ) : (
                <span className="px-6 text-center text-[13px] text-[#40566D]">The layout image is shown here before the floor is saved.</span>
              )}
            </div>
            <ul className="mt-3 list-disc pl-5 text-[12.5px] leading-relaxed text-[#40566D]">
              <li>The picture is read when you save (a few seconds). A picture of the dashboard design gives the floor its cards with their tiles, colours and icons, the floor plan, its legend and the names on the plan, each in its place.</li>
              <li>A picture of a floor plan alone gives the plan and the names written on it.</li>
              <li>Nothing is mapped: map the devices and sensors with <b>EDIT</b>, and correct a name with <b>EDIT DESIGN</b>. No other floor is changed.</li>
            </ul>
          </div>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#CBD5E2] px-5 py-3 text-[12.5px] text-[#40566D]">
          {error ? <p role="alert" data-testid="floor-add-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p> : <p className="min-w-0 flex-1">The floor is saved on the server for your organisation.</p>}
          <button type="button" data-testid="floor-add-cancel" onClick={onClose} disabled={busy} className="cursor-pointer rounded border border-[#CBD5E2] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#192839] hover:bg-[#F1F5FA]">Cancel</button>
          <button type="button" data-testid="floor-add-save" disabled={busy} onClick={() => void save()} className="cursor-pointer rounded border border-[#2F55D4] bg-[#2F55D4] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#3E56F1] disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Reading the picture…" : "Save"}
          </button>
        </footer>
      </section>
    </div>
  );
}
