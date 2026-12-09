"use client";

import { useFloor } from "@/components/floors/FloorContext";
import { useEffect, useRef, useState } from "react";
import { FLOOR4_PLAN_IMAGE } from "./plan";

const MAX = 5 * 1024 * 1024;
const TYPES = /\.(png|jpe?g|svg)$/i;

/**
 * LAYOUT of the 4th floor (opened from the EDIT table): the picture behind the zones of the floor
 * plan. A PNG, JPG or SVG can be given; it is shown before it is saved, and the first-drawn picture
 * can be brought back. It changes the picture only: no mapping and no other floor.
 */
export function Floor4ImageEdit({ image, onSaved, onClose, floor: given }: { image: string | null; onSaved: (image: string | null) => void; onClose: () => void; /** Another floor that uses this window: its name, its picture API and its built-in picture. Left out, the 4th floor. */ floor?: { name: string; imageApi: string; firstImage: string } }) {
  // An added floor has only the picture it was made with: there is no first one to go back to.
  const here = useFloor();
  const floor = given ?? (here.record ? { name: here.name, imageApi: `${here.api}/image`, firstImage: "" } : undefined);
  const noFirst = !given && !!here.record;
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // The address of the preview is given back to the browser when another file is picked or the window closes.
  const made = useRef("");
  useEffect(() => () => URL.revokeObjectURL(made.current), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Only this window closes; the EDIT table under it stays.
      e.stopImmediatePropagation();
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const choose = (picked: File | undefined) => {
    if (!picked) return;
    if (!TYPES.test(picked.name)) return setError("Use a PNG, JPG or SVG image.");
    if (picked.size > MAX) return setError("The image is larger than 5 MB.");
    setError("");
    URL.revokeObjectURL(made.current);
    made.current = URL.createObjectURL(picked);
    setPreview(made.current);
    setFile(picked);
  };

  const send = async (init: RequestInit, fallback: string) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(floor?.imageApi ?? "/api/floor4/image", { cache: "no-store", ...init });
      const json = await res.json().catch(() => null);
      if (res.status === 401) throw new Error("Not signed in to IOsense. Open the dashboard with your SSO token, then change the image.");
      if (!res.ok || !json?.success) throw new Error(json?.error || fallback);
      onSaved((json.data.image as string | null) ?? null);
    } catch (e) {
      setError((e as Error)?.message || fallback);
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    void send({ method: "POST", body: form }, "The image could not be saved.");
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#141C26]/45 p-4" data-testid="f4-image-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="f4-image-title" data-testid="f4-image-panel" data-own={!!image} className="flex max-h-full w-full max-w-[1060px] flex-col overflow-auto rounded-[10px] bg-white text-[#2B2B2B] shadow-2xl">
        <header className="flex shrink-0 items-center gap-3 border-b border-[#E5E5E5] px-5 py-3">
          <div className="min-w-0">
            <h2 id="f4-image-title" className="text-[17px] font-semibold leading-tight">Layout image · {floor?.name ?? "4th Floor"}</h2>
            <p className="text-[12.5px] text-[#646465]">The picture behind the zones of the floor plan.</p>
          </div>
          <button type="button" aria-label="Close" data-testid="f4-image-close" onClick={onClose} className="ml-auto shrink-0 cursor-pointer rounded px-2 py-1 text-[16px] text-[#646465] hover:bg-[#F3F4F5]">✕</button>
        </header>
        <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-[1.25fr_1fr]">
          <div className="min-w-0">
            <p className="mb-2 text-[12.5px] font-semibold text-[#646465]">{file ? "PREVIEW OF THE NEW IMAGE" : "CURRENT IMAGE"}</p>
            <div className="flex h-[300px] items-center justify-center overflow-hidden rounded-lg border border-[#E5E5E5] bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img data-testid="f4-image-shown" data-new={!!file} src={file ? preview || undefined : (image ?? floor?.firstImage ?? FLOOR4_PLAN_IMAGE)} alt={file ? "The new layout image" : "The layout image in use"} className="max-h-full max-w-full object-contain" />
            </div>
            <div className="mt-3 flex items-center gap-2.5 text-[13px] text-[#646465]">
              {noFirst ? null : (
              <button type="button" data-testid="f4-image-reset" disabled={busy || !image} onClick={() => void send({ method: "DELETE" }, "The image could not be changed.")} className="shrink-0 cursor-pointer rounded border border-[#CFD3D8] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5] disabled:cursor-not-allowed disabled:opacity-50">
                Reset to the first image
              </button>
              )}
              <span>{noFirst ? "A new image takes the place of this one." : image ? "The first image stays kept, so a wrong upload can be undone." : "The first image is in use."}</span>
            </div>
          </div>
          <div className="min-w-0">
            <p className="mb-2 text-[12.5px] font-semibold text-[#646465]">NEW IMAGE</p>
            <div
              data-testid="f4-image-drop"
              onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files?.[0]); }}
              className={`flex h-[200px] flex-col items-center justify-center gap-2.5 rounded-lg border-2 border-dashed border-[#2F55D4] px-3 text-center text-[14px] text-[#40566D] ${over ? "bg-[#E6EBFA]" : "bg-[#F7F9FF]"}`}
            >
              <span aria-hidden className="text-[28px] leading-none text-[#2F55D4]">↑</span>
              <b className="max-w-full truncate">{file ? file.name : "Drop the layout image here"}</b>
              <button type="button" data-testid="f4-image-choose" onClick={() => input.current?.click()} className="cursor-pointer rounded border border-[#2F55D4] bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#2F55D4] hover:bg-[#EEF2FF]">
                {file ? "Choose another file" : "Choose file"}
              </button>
              <span className="text-[12px] text-[#646465]">PNG, JPG or SVG · up to 5 MB</span>
              <input ref={input} type="file" accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml" data-testid="f4-image-file" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
            <ul className="mt-3.5 list-disc pl-5 text-[13px] leading-relaxed text-[#40566D]">
              <li>The image is fitted to the plan area; the zone boxes stay on top, where they are now.</li>
              <li>A preview is shown before it is saved.</li>
              <li>Only the {floor ? floor.name.toLowerCase() : "4th floor"}’s image changes.</li>
            </ul>
          </div>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#E5E5E5] px-5 py-3 text-[12.5px] text-[#646465]">
          {error ? <p role="alert" data-testid="f4-image-error" className="min-w-0 flex-1 text-[#B42318]">{error}</p> : <p className="min-w-0 flex-1">The image is saved on the server for your organisation.</p>}
          <button type="button" data-testid="f4-image-cancel" onClick={onClose} className="cursor-pointer rounded border border-[#CFD3D8] bg-white px-3.5 py-1.5 text-[14px] font-semibold text-[#2B2B2B] hover:bg-[#F3F4F5]">Cancel</button>
          <button type="button" data-testid="f4-image-save" disabled={!file || busy} onClick={save} className="cursor-pointer rounded border border-[#1F2933] bg-[#1F2933] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#111827] disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Saving…" : "Save image"}
          </button>
        </footer>
      </section>
    </div>
  );
}
