"use client";

import { useEffect, useRef, useState } from "react";
import type { ExportFormat } from "./chartExport";

const DOWNLOADS: { format: ExportFormat; label: string }[] = [
  { format: "svg", label: "Download SVG" },
  { format: "png", label: "Download PNG" },
  { format: "jpeg", label: "Download JPEG" },
  { format: "csv", label: "Download CSV" },
  { format: "xlsx", label: "Download XLSX" },
  { format: "pdf", label: "Download PDF" },
];

interface ChartMenuProps {
  /** True while the chart fills the screen. */
  fullScreen: boolean;
  onFullScreen: () => void;
  onDownload: (format: ExportFormat) => void;
  /** False while there is nothing to save (no readings, or still loading). */
  canDownload: boolean;
  /** Start of the menu's test ids; each pop-up kind has its own. */
  idPrefix?: string;
}

const ITEM =
  "block w-full cursor-pointer whitespace-nowrap px-6 py-[9px] text-left text-[13px] text-[#2B2B2B] outline-none hover:bg-[#F3F4F6] focus-visible:bg-[#F3F4F6] disabled:cursor-default disabled:text-[#B5BAC1] disabled:hover:bg-transparent";

/** The three-line button of a chart: full screen, and saving the chart or its data. */
export function ChartMenu({ fullScreen, onFullScreen, onDownload, canDownload, idPrefix = "zone" }: ChartMenuProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const choose = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        aria-label="Chart menu"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid={`${idPrefix}-menu`}
        onClick={() => setOpen(!open)}
        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[#2B2B2B] outline-none hover:bg-[#F3F4F6] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
      >
        <svg viewBox="0 0 18 18" className="h-[18px] w-[18px]" aria-hidden="true">
          <path d="M2 4.5h14M2 9h14M2 13.5h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
      {open ? (
        <ul
          role="menu"
          data-testid={`${idPrefix}-menu-list`}
          className="absolute right-0 top-full z-30 mt-1 rounded border border-[#E3E5E8] bg-white py-2 shadow-[0_4px_16px_rgba(0,0,0,0.18)]"
        >
          <li role="none">
            <button type="button" role="menuitem" data-testid={`${idPrefix}-menu-fullscreen`} onClick={() => choose(onFullScreen)} className={ITEM}>
              {fullScreen ? "Exit full Screen" : "View In full Screen"}
            </button>
          </li>
          {DOWNLOADS.map((item) => (
            <li key={item.format} role="none">
              <button
                type="button"
                role="menuitem"
                data-testid={`${idPrefix}-menu-${item.format}`}
                disabled={!canDownload}
                onClick={() => choose(() => onDownload(item.format))}
                className={ITEM}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
