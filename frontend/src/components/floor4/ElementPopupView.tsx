"use client";

import { useEffect, useRef, useState } from "react";
import { useFloor } from "@/components/floors/FloorContext";
import { formatNumber } from "@/components/dashboard/format";
import { ElementPicture } from "@/components/dashboard/ElementPicture";
import type { TimeSelection } from "@/components/dashboard/TimePicker";
import { areaMapped, areaReads, OWN_PRESETS, type ElementPopup } from "@/services/dashboard/elementConfig";
import type { PopupValues } from "@/services/dashboard/elementValues";
import { describePeriod, presetPeriod, siteParts } from "@/services/dashboard/period";

const REFRESH_MS = 60_000;
const two = (n: number) => String(n).padStart(2, "0");
const when = (iso: string) => {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  const { year, month, day, hour, minute } = siteParts(time);
  return `${two(day)}/${two(month + 1)}/${year} ${two(hour)}:${two(minute)}`;
};

async function fetchPopup(api: string, element: string, selection: TimeSelection, signal: AbortSignal): Promise<PopupValues> {
  const period = selection.preset === "custom" ? selection.period : presetPeriod(selection.preset, Date.now());
  const res = await fetch(`${api}/element-popup?${new URLSearchParams({ element, start: String(period.startTime), end: String(period.endTime) })}`, { cache: "no-store", signal });
  const json = await res.json().catch(() => null);
  if (res.status === 401) throw new Error("Not signed in to IOsense.");
  if (!res.ok || !json?.success) throw new Error(json?.error || "The pop-up could not be read.");
  return json.data as PopupValues;
}

/**
 * The pop-up an element opens with when Configure Pop-up is on: its dashboard layout image, as large as the window
 * holds and never stretched, with each mapped area showing its figure worked out on IOsense, or its image (read again
 * every minute).
 * The figures are for the page's period when the element is connected to the Global Time Picker, for its own otherwise.
 */
export function ElementPopupView({ element, popup, selection, live, onClose }: { element: { id: string; name: string }; popup: ElementPopup; selection: TimeSelection; live: boolean; onClose: () => void }) {
  const { api } = useFloor();
  const [data, setData] = useState<PopupValues | null>(null);
  const [loading, setLoading] = useState(live);
  const [error, setError] = useState("");
  const frame = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const size = popup.size ?? { w: 1, h: 1 };
  const { preset } = selection;
  const { startTime, endTime } = selection.period;

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const next = await fetchPopup(api, element.id, { preset, period: { startTime, endTime } }, controller.signal);
        setData(next);
        setError("");
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error)?.message || "The pop-up could not be read.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [live, api, element.id, preset, startTime, endTime]);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  useEffect(() => dialog.current?.focus(), []);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // One scale for both directions: the image keeps its proportions.
  const k = room.w && room.h ? Math.min(room.w / size.w, room.h / size.h) : 0;
  const periodText = !data ? "" : data.global ? `Global time picker · ${describePeriod(data.period)}` : `${OWN_PRESETS.find((p) => p.id === data.ownPeriod)?.label ?? "Own period"} · ${describePeriod(data.period)}`;

  return (
    <div data-testid="element-popup-overlay" className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={element.name}
        tabIndex={-1}
        data-testid="element-popup"
        data-element={element.id}
        data-loading={loading}
        data-global={data ? data.global : ""}
        data-period={data ? `${data.period.startTime}/${data.period.endTime}` : ""}
        className="flex h-full max-h-[calc(100dvh-2rem)] w-full max-w-[1400px] flex-col rounded-lg bg-white p-5 text-[#2B2B2B] shadow-[0_12px_40px_rgba(0,0,0,0.3)] outline-none"
      >
        <div className="mb-3 flex shrink-0 items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 data-testid="element-popup-title" className="text-[18px] font-semibold leading-tight">{element.name}</h2>
            <p data-testid="element-popup-period" className="text-[12.5px] text-[#646465]">{periodText || (live ? "Reading…" : "Not signed in to IOsense.")}</p>
          </div>
          <button type="button" aria-label="Close" data-testid="element-popup-close" onClick={onClose} className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded text-[#2B2B2B] outline-none hover:bg-[#F3F4F6] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40">
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true">
              <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {error ? <p role="status" data-testid="element-popup-error" className="mb-3 shrink-0 rounded border border-red-200 bg-red-50 px-3 py-1.5 text-[13px] text-red-700">{error}</p> : null}
        <div ref={frame} className="flex min-h-0 flex-1 items-center justify-center">
          {k > 0 && popup.image ? (
            <div data-testid="element-popup-canvas" data-scale={k} className="relative shrink-0" style={{ width: size.w * k, height: size.h * k }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- the uploaded layout image, served by this app's API */}
              <img src={popup.image} alt={`Layout of ${element.name}`} draggable={false} className="block h-full w-full select-none" />
              {popup.areas.map((a) => {
                const v = data?.areas[a.id];
                const picture = a.image ? (v?.image ?? null) : undefined;
                // A low area has no room for its name beside an image.
                const named = !picture || a.box.h * k >= 34;
                const shown = !a.operator ? "" : loading && !v ? "…" : v && v.value !== null ? `${formatNumber(v.value, 2)}${v.unit ? ` ${v.unit}` : ""}` : "--";
                const at = v?.time && (a.operator?.operation === "min" || a.operator?.operation === "max") ? when(v.time) : "";
                const tip = [a.label, areaMapped(a) ? areaReads(a) : "Not mapped yet", at ? `at ${at}` : "", v?.note ?? ""].filter(Boolean).join(" · ");
                const font = Math.max(10, Math.min(22, a.box.h * k * 0.3));
                return (
                  <div
                    key={a.id}
                    data-testid={`popup-area-${a.id}`}
                    data-value={v?.value ?? ""}
                    data-unit={v?.unit ?? ""}
                    data-operation={a.operator?.operation ?? ""}
                    title={tip}
                    className="absolute flex flex-col items-center justify-center overflow-hidden rounded border border-[#2F55D4]/50 bg-white/85 px-1 text-center leading-tight"
                    style={{ left: a.box.x * k, top: a.box.y * k, width: a.box.w * k, height: a.box.h * k }}
                  >
                    {named ? <span className={`max-w-full truncate text-[#646465] ${picture ? "shrink-0" : ""}`} style={{ fontSize: Math.max(9, font * 0.55) }}>{a.label}</span> : null}
                    <ElementPicture image={picture} label={a.label} className="min-h-0 w-full flex-1">{null}</ElementPicture>
                    {a.operator ? <span className="max-w-full truncate font-semibold" style={{ fontSize: font }}>{shown}</span> : null}
                    {at ? <span className="max-w-full truncate text-[#646465]" style={{ fontSize: Math.max(9, font * 0.45) }}>{at}</span> : null}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
