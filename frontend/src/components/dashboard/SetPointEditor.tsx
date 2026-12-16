"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/** The value every unit starts from, and the range an edit is kept inside. */
export const SET_POINT_DEFAULT = 20;
export const SET_POINT_MIN = 16;
export const SET_POINT_MAX = 30;
const TOAST_MS = 4000;

/** The green message at the top right after a save. It is drawn over the page, outside the tile. */
function SavedToast({ onClose }: { onClose: () => void }) {
  return createPortal(
    <div
      role="status"
      data-testid="setpoint-toast"
      className="fixed right-4 top-4 z-50 flex min-h-[64px] w-[min(500px,calc(100vw-2rem))] items-center gap-4 rounded bg-[#20C198] py-3 pl-5 pr-10 text-white shadow-[0_6px_20px_rgba(0,0,0,0.2)]"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#20C198]">
        <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 8.5l3.2 3.2L13 4.8" />
        </svg>
      </span>
      <span className="text-[16px] font-medium leading-snug">Set Point Temperature Updated Successfully</span>
      <button
        type="button"
        aria-label="Close"
        data-testid="setpoint-toast-close"
        onClick={onClose}
        className="absolute right-2 top-2 flex h-6 w-6 cursor-pointer items-center justify-center rounded text-white/90 outline-none hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white"
      >
        <svg viewBox="0 0 16 16" className="h-3 w-3" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </div>,
    document.body,
  );
}

/**
 * A set point temperature that can be edited on screen. Custom automation for
 * demonstration: it is mapped to no device and no sensor, reads nothing and
 * sends nothing. The edited value lives on this screen only.
 */
export function SetPointEditor({
  testId,
  label,
  value: held,
  onChange,
  readOnly = false,
}: {
  testId: string;
  label: string;
  /** When the page keeps the value (so the unit's pop-up can show it), it gives the value and takes each save. */
  value?: number;
  onChange?: (value: number) => void;
  /** The value only, with no way to change it (a person who may not edit the floor). */
  readOnly?: boolean;
}) {
  const [own, setOwn] = useState(SET_POINT_DEFAULT);
  const value = held ?? own;
  const setValue = (next: number) => {
    setOwn(next);
    onChange?.(next);
  };
  const [draft, setDraft] = useState<string | null>(null);

  // The "updated" message, shown for a few seconds after a value is saved.
  const [saved, setSaved] = useState(0);

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(0), TOAST_MS);
    return () => clearTimeout(timer);
  }, [saved]);

  const save = () => {
    const next = Number(draft);
    // An empty or out-of-range entry leaves the value as it was, and nothing is announced.
    if (draft !== null && draft.trim() !== "" && Number.isFinite(next) && next >= SET_POINT_MIN && next <= SET_POINT_MAX) {
      setValue(Math.round(next * 10) / 10);
      setSaved(Date.now());
    }
    setDraft(null);
  };

  return (
    <span
      data-testid={testId}
      data-value={value}
      className="flex shrink-0 items-center gap-1.5"
      // The tile behind may open a pop-up; editing the set point must not.
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {saved ? <SavedToast onClose={() => setSaved(0)} /> : null}
      {readOnly ? (
        <span className="font-semibold text-[#2B2B2B]">{value} °C</span>
      ) : draft === null ? (
        <>
          <span className="font-semibold text-[#2B2B2B]">{value} °C</span>
          <button
            type="button"
            aria-label={`Edit set point temperature of ${label}`}
            data-testid={`${testId}-edit`}
            onClick={() => setDraft(String(value))}
            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-[#2E3B4B] outline-none hover:bg-[#F3F4F5] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true" fill="currentColor">
              <path d="M11.9 1.6a1.4 1.4 0 0 1 2 0l.5.5a1.4 1.4 0 0 1 0 2l-1.1 1.1-2.5-2.5 1.1-1.1ZM9.9 3.6l2.5 2.5-7 7-3.2.8a.4.4 0 0 1-.5-.5l.8-3.2 7.4-6.6Z" />
            </svg>
          </button>
        </>
      ) : (
        <>
          <input
            type="number"
            inputMode="decimal"
            autoFocus
            min={SET_POINT_MIN}
            max={SET_POINT_MAX}
            step={0.5}
            value={draft}
            aria-label={`Set point temperature of ${label}, ${SET_POINT_MIN} to ${SET_POINT_MAX} °C`}
            data-testid={`${testId}-input`}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") setDraft(null);
            }}
            // Wide enough for a value such as 23.5; the browser's step arrows are hidden so they do not cover it.
            className="h-[1.75rem] w-[5.5rem] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none rounded border border-[#B8BDBB] bg-white px-1.5 text-right text-[14px] font-semibold text-[#2B2B2B] outline-none focus:border-[#2E3B4B]"
          />
          <span className="font-semibold text-[#2B2B2B]">°C</span>
          {/* The tick keeps the typed value, the cross throws it away. */}
          <button
            type="button"
            aria-label="Save set point temperature"
            title="Save"
            data-testid={`${testId}-save`}
            onClick={save}
            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-[#00A251] outline-none hover:bg-[#F3F4F5] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 8.5l3.2 3.2L13 4.8" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Discard the change"
            title="Discard"
            data-testid={`${testId}-discard`}
            onClick={() => setDraft(null)}
            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-[#D92D20] outline-none hover:bg-[#F3F4F5] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </>
      )}
    </span>
  );
}
