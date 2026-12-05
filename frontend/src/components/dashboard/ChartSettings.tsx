"use client";

import { useEffect, useRef, useState } from "react";

/** What a chart's settings menu can switch. */
export interface ChartOptions {
  /** True: the chart uses the dashboard's time picker; false: its own. */
  linked: boolean;
  points: boolean;
  labels: boolean;
  legends: boolean;
  gradient: boolean;
}

const TIME_CONTROLS: { key: keyof ChartOptions; label: string }[] = [{ key: "linked", label: "Link to Global Time Picker" }];
const CHART_CONTROLS: { key: keyof ChartOptions; label: string }[] = [
  { key: "points", label: "Data Points" },
  { key: "labels", label: "Data Labels" },
  { key: "legends", label: "Legends" },
  { key: "gradient", label: "Gradient" },
];

function Toggle({ id, label, on, onChange }: { id: string; label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      data-testid={id}
      onClick={() => onChange(!on)}
      className="flex w-full cursor-pointer items-center gap-3 whitespace-nowrap px-4 py-[9px] text-left text-[14px] text-[#2B2B2B] outline-none hover:bg-[#F3F4F6] focus-visible:bg-[#F3F4F6]"
    >
      <span className={`relative h-[14px] w-[30px] shrink-0 rounded-full transition-colors ${on ? "bg-[#8FDCCB]" : "bg-[#C9CDD2]"}`}>
        <span
          className={`absolute top-[-3px] h-[20px] w-[20px] rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.3)] transition-[left] ${on ? "left-[12px] bg-[#1ABC9C]" : "left-[-2px] bg-white"}`}
        />
      </span>
      {label}
    </button>
  );
}

/** The gear button of a chart: where its time comes from, and what is drawn on it. */
export function ChartSettings({ options, onChange, idPrefix, timeControls = true }: { options: ChartOptions; onChange: (next: ChartOptions) => void; idPrefix: string; /** False for a chart that always has its own time picker: only Chart Control is listed. */ timeControls?: boolean }) {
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

  const group = (title: string, controls: typeof CHART_CONTROLS) => (
    <div role="group" aria-label={title}>
      <p className="px-4 pb-1 pt-2 text-[13px] text-[#646465]">{title}</p>
      {controls.map((control) => (
        <Toggle
          key={control.key}
          id={`${idPrefix}-setting-${control.key}`}
          label={control.label}
          on={options[control.key]}
          onChange={(on) => onChange({ ...options, [control.key]: on })}
        />
      ))}
    </div>
  );

  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        aria-label="Chart settings"
        aria-haspopup="true"
        aria-expanded={open}
        data-testid={`${idPrefix}-settings`}
        onClick={() => setOpen(!open)}
        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[#2B2B2B] outline-none hover:bg-[#F3F4F6] focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
      >
        <svg viewBox="0 0 24 24" className="h-[20px] w-[20px]" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
          <path d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
        </svg>
      </button>
      {open ? (
        <div
          data-testid={`${idPrefix}-settings-list`}
          className="absolute right-0 top-full z-30 mt-1 rounded border border-[#E3E5E8] bg-white pb-2 shadow-[0_4px_16px_rgba(0,0,0,0.18)]"
        >
          {timeControls ? (
            <>
              {group("Time Controls", TIME_CONTROLS)}
              <hr className="mx-3 my-1 border-[#D9D9D9]" />
            </>
          ) : null}
          {group("Chart Control", CHART_CONTROLS)}
        </div>
      ) : null}
    </div>
  );
}
