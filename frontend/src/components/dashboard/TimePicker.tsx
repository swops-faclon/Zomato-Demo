"use client";

import { useEffect, useRef, useState } from "react";
import {
  dateField,
  DAY_MS,
  describePeriod,
  monthName,
  parseFields,
  PERIOD_PRESETS,
  periodProblem,
  presetLabel,
  presetPeriod,
  siteParts,
  siteTime,
  startOfSiteDay,
  timeField,
  type Period,
  type PeriodPreset,
} from "@/services/dashboard/period";

export interface TimeSelection {
  preset: PeriodPreset;
  period: Period;
}

interface TimePickerProps {
  selection: TimeSelection;
  /** True while values for a newly picked range are being read. */
  loading: boolean;
  onChange: (selection: TimeSelection) => void;
  /** Prefix of the test ids, so two pickers on one page can be told apart. Default "time". */
  idPrefix?: string;
  /** Hides the "Custom" entry of the list; the date fields and calendar still work. */
  hideCustom?: boolean;
  /**
   * Where the open panel sits: under the bar (default), or in the middle of
   * the window, for a picker inside a box that would cut the panel off.
   */
  panel?: "below" | "centered";
  /**
   * The durations offered (the floor's time picker settings); left out, all of them. Without
   * "custom" in it, the date fields and the calendar are not shown.
   */
  enabled?: PeriodPreset[];
}

const DARK = "#2E3B4B";
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

interface Fields {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}

const fieldsOf = (period: Period): Fields => ({
  startDate: dateField(period.startTime),
  startTime: timeField(period.startTime),
  endDate: dateField(period.endTime),
  endTime: timeField(period.endTime),
});

/** A whole number that orders site days: 20261204 for 4 Dec 2026. */
const dayNumber = (epochMs: number) => {
  const { year, month, day } = siteParts(epochMs);
  return year * 10000 + month * 100 + day;
};

function CalendarClockIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[20px] w-[20px]" aria-hidden="true">
      <path
        d="M8 2.5v3M16 2.5v3M3.5 9h17M11 20.5H6a2.5 2.5 0 0 1-2.5-2.5V6.5A2.5 2.5 0 0 1 6 4h12a2.5 2.5 0 0 1 2.5 2.5V11"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="17.5" cy="17.5" r="4" fill="none" stroke="currentColor" strokeWidth={1.7} />
      <path d="M17.5 15.8v1.9l1.2 0.8" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Outlined text field with its label sitting on the border, as in the design. */
function Field({
  label,
  value,
  placeholder,
  testId,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  testId: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="relative block">
      <span className="absolute -top-[7px] left-[8px] bg-white px-[3px] text-[10px] leading-[14px] text-[#17A07B]">
        {label} *
      </span>
      <input
        type="text"
        inputMode="numeric"
        value={value}
        placeholder={placeholder}
        data-testid={testId}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        className="h-[40px] w-full rounded border border-[#CFD3D8] bg-white px-[10px] text-[13px] text-[#2B2B2B] outline-none focus-visible:border-[#2E3B4B] focus-visible:ring-1 focus-visible:ring-[#2E3B4B]"
      />
    </label>
  );
}

/**
 * The dashboard's global time picker. Closed, it shows the chosen range. Open,
 * it lists the ready-made ranges next to start/end fields and a calendar; the
 * choice takes effect on Apply. All dates and times are site time.
 */
export function TimePicker({ selection, loading, onChange, idPrefix = "time", hideCustom = false, panel = "below", enabled }: TimePickerProps) {
  const offered = enabled ? PERIOD_PRESETS.filter((option) => enabled.includes(option.id)) : PERIOD_PRESETS;
  const options = hideCustom ? offered.filter((option) => option.id !== "custom") : offered;
  const ranges = !enabled || enabled.includes("custom");
  const [open, setOpen] = useState(false);
  // What is being chosen in the open panel; the dashboard changes only on Apply.
  const [draft, setDraft] = useState<TimeSelection>(selection);
  const [fields, setFields] = useState<Fields>(() => fieldsOf(selection.period));
  // The month the calendar shows.
  const [view, setView] = useState(() => {
    const { year, month } = siteParts(selection.period.endTime);
    return { year, month };
  });
  // After a first click in the calendar, the next click sets the other end.
  const [pickingEnd, setPickingEnd] = useState(false);
  // "Now" for the open panel: decides which days are still in the future.
  const [now, setNow] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  const showDraft = (next: TimeSelection) => {
    setDraft(next);
    setFields(fieldsOf(next.period));
    const { year, month } = siteParts(next.period.endTime);
    setView({ year, month });
  };

  const openPanel = () => {
    const current = Date.now();
    setNow(current);
    // A ready-made range is shown as it stands at this moment.
    showDraft(
      selection.preset === "custom"
        ? selection
        : { preset: selection.preset, period: presetPeriod(selection.preset, current) },
    );
    setPickingEnd(false);
    setOpen(true);
  };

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

  const pickPreset = (preset: PeriodPreset) => {
    setPickingEnd(false);
    if (preset === "custom") {
      setDraft({ preset, period: draft.period });
      return;
    }
    showDraft({ preset, period: presetPeriod(preset, now) });
  };

  const editField = (name: keyof Fields, value: string) => {
    const next = { ...fields, [name]: value };
    setFields(next);
    setPickingEnd(false);
    const startTime = parseFields(next.startDate, next.startTime);
    const endTime = parseFields(next.endDate, next.endTime);
    setDraft({
      preset: "custom",
      period: { startTime: startTime ?? Number.NaN, endTime: endTime ?? Number.NaN },
    });
    if (endTime !== null) {
      const { year, month } = siteParts(endTime);
      setView({ year, month });
    }
  };

  const pickDay = (day: number) => {
    const dayStart = siteTime(view.year, view.month, day);
    const dayEnd = Math.min(dayStart + DAY_MS - 1, now);
    const { startTime } = draft.period;
    let period: Period;
    if (pickingEnd && Number.isFinite(startTime) && dayStart >= startOfSiteDay(startTime)) {
      period = { startTime, endTime: dayEnd };
      setPickingEnd(false);
    } else {
      period = { startTime: dayStart, endTime: dayEnd };
      setPickingEnd(true);
    }
    setDraft({ preset: "custom", period });
    setFields(fieldsOf(period));
  };

  const moveMonth = (by: number) => {
    const d = new Date(Date.UTC(view.year, view.month + by, 1));
    setView({ year: d.getUTCFullYear(), month: d.getUTCMonth() });
  };

  const problem = open ? periodProblem(draft.period, now) : null;
  const apply = () => {
    if (problem) return;
    onChange(draft);
    setOpen(false);
  };

  // Calendar cells of the shown month; null pads the days before the 1st.
  const firstWeekday = new Date(Date.UTC(view.year, view.month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(view.year, view.month + 1, 0)).getUTCDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const valid = Number.isFinite(draft.period.startTime) && Number.isFinite(draft.period.endTime);
  const first = valid ? dayNumber(draft.period.startTime) : 0;
  const last = valid ? dayNumber(draft.period.endTime) : 0;
  const todayNumber = dayNumber(now);
  const isCurrentMonth = view.year * 100 + view.month >= Math.floor(todayNumber / 100);

  return (
    <div ref={root} data-testid={`${idPrefix}-picker`} className="relative flex min-w-0 items-center gap-3">
      <div className="flex h-[40px] min-w-0 items-center gap-[10px] rounded border border-[#E1E4E8] bg-[#F3F4F6] px-[12px]">
        <span className="shrink-0 text-[13px] font-semibold text-[#8D95A0]">Duration :</span>
        <button
          type="button"
          data-testid={`${idPrefix}-preset`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => (open ? setOpen(false) : openPanel())}
          className="h-[24px] shrink-0 cursor-pointer rounded px-[8px] text-[12px] font-semibold leading-none text-white outline-none focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
          style={{ background: DARK }}
        >
          {presetLabel(selection.preset)}
        </button>
        <span data-testid={`${idPrefix}-dates`} className="truncate text-[14px] text-[#2B2B2B]">
          {describePeriod(selection.period)}
        </span>
        <button
          type="button"
          aria-label="Choose a time range"
          onClick={() => (open ? setOpen(false) : openPanel())}
          className="shrink-0 cursor-pointer rounded text-[#2E3B4B] outline-none focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40"
        >
          <CalendarClockIcon />
        </button>
      </div>
      {loading ? (
        <span role="status" data-testid={`${idPrefix}-loading`} className="shrink-0 text-[13px] text-[#646465]">
          Loading…
        </span>
      ) : null}

      {open ? (
        <div
          role="dialog"
          aria-label="Time range"
          data-testid={`${idPrefix}-panel`}
          className={`${panel === "centered" ? "fixed left-1/2 top-1/2 max-h-[calc(100dvh-16px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto" : "absolute left-0 top-full mt-[6px]"} z-50 ${ranges ? "w-[430px]" : "w-[200px]"} max-w-[calc(100vw-16px)] rounded border border-[#DDE0E4] bg-white text-[#2B2B2B] shadow-[0_6px_24px_rgba(0,0,0,0.18)]`}
        >
          <div className="flex">
            <ul className={`${ranges ? "w-[182px] shrink-0 border-r border-[#DDE0E4]" : "w-full"} p-[4px]`}>
              {options.map((option) => (
                <li
                  key={option.id}
                  className={option.id === "custom" ? "mb-[2px] border-b border-[#DDE0E4] pb-[2px]" : ""}
                >
                  <button
                    type="button"
                    data-testid={`${idPrefix}-option-${option.id}`}
                    aria-pressed={draft.preset === option.id}
                    onClick={() => pickPreset(option.id)}
                    className={`block h-[33px] w-full cursor-pointer rounded px-[10px] text-left text-[13px] outline-none hover:bg-[#F3F4F6] focus-visible:ring-1 focus-visible:ring-[#2E3B4B] ${
                      draft.preset === option.id ? "bg-[#EFEFF0]" : ""
                    }`}
                  >
                    {option.label}
                  </button>
                </li>
              ))}
            </ul>

            {ranges ? (
            <div className="min-w-0 flex-1">
              <div className="grid grid-cols-2 gap-x-[20px] gap-y-[22px] border-b border-[#DDE0E4] px-[14px] pb-[16px] pt-[18px]">
                <Field label="Start Date" placeholder="dd/mm/yyyy" testId={`${idPrefix}-start-date`} value={fields.startDate} onChange={(v) => editField("startDate", v)} />
                <Field label="Start Time" placeholder="hh:mm" testId={`${idPrefix}-start-time`} value={fields.startTime} onChange={(v) => editField("startTime", v)} />
                <Field label="End Date" placeholder="dd/mm/yyyy" testId={`${idPrefix}-end-date`} value={fields.endDate} onChange={(v) => editField("endDate", v)} />
                <Field label="End Time" placeholder="hh:mm" testId={`${idPrefix}-end-time`} value={fields.endTime} onChange={(v) => editField("endTime", v)} />
              </div>

              <div className="px-[14px] pb-[8px] pt-[14px]">
                <div className="mb-[10px] flex items-center justify-between">
                  <span data-testid={`${idPrefix}-month`} className="text-[12px] font-semibold tracking-wide">
                    {monthName(view.month).toUpperCase()} {view.year}
                  </span>
                  <span className="flex gap-[14px]">
                    <button type="button" aria-label="Previous month" data-testid={`${idPrefix}-prev-month`} onClick={() => moveMonth(-1)} className="h-[24px] w-[24px] cursor-pointer rounded text-[18px] leading-none hover:bg-[#F3F4F6]">
                      ‹
                    </button>
                    <button type="button" aria-label="Next month" data-testid={`${idPrefix}-next-month`} disabled={isCurrentMonth} onClick={() => moveMonth(1)} className="h-[24px] w-[24px] cursor-pointer rounded text-[18px] leading-none hover:bg-[#F3F4F6] disabled:cursor-default disabled:text-[#C3C7CC] disabled:hover:bg-transparent">
                      ›
                    </button>
                  </span>
                </div>
                <div className="grid grid-cols-7 text-center text-[10px] text-[#8D95A0]">
                  {WEEKDAYS.map((d, i) => (
                    <span key={i} className="leading-[20px]">{d}</span>
                  ))}
                </div>
                <p className="mb-[2px] mt-[10px] pl-[8px] text-[11px] text-[#646465]">{monthName(view.month).toUpperCase()}</p>
                <div className="grid grid-cols-7 gap-y-[2px] text-[12px]">
                  {cells.map((day, i) => {
                    if (day === null) return <span key={i} />;
                    const n = view.year * 10000 + view.month * 100 + day;
                    const inRange = valid && n >= first && n <= last;
                    const isEnd = valid && (n === first || n === last);
                    const future = n > todayNumber;
                    // The grey band runs between the two ends, half-width under each end.
                    const band = !inRange || first === last ? "" : n === first ? "left-1/2 right-0" : n === last ? "left-0 right-1/2" : "inset-x-0";
                    return (
                      <span key={i} className="relative flex h-[30px] items-center justify-center">
                        {band ? <span className={`absolute inset-y-[2px] bg-[#D9DBDE] ${band}`} /> : null}
                        <button
                          type="button"
                          disabled={future}
                          data-testid={`${idPrefix}-day-${day}`}
                          aria-pressed={isEnd}
                          onClick={() => pickDay(day)}
                          className={`relative h-[28px] w-[28px] cursor-pointer rounded-full outline-none focus-visible:ring-1 focus-visible:ring-[#2E3B4B] disabled:cursor-default disabled:text-[#C3C7CC] ${
                            isEnd ? "font-semibold text-white" : future ? "" : "hover:bg-[#E6E8EB]"
                          }`}
                          style={isEnd ? { background: DARK } : undefined}
                        >
                          {day}
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-[10px] border-t border-[#DDE0E4] px-[12px] py-[8px]">
            {problem ? (
              <span role="alert" data-testid={`${idPrefix}-error`} className="mr-auto text-[12px] text-[#D92D20]">
                {problem}
              </span>
            ) : null}
            <button type="button" data-testid={`${idPrefix}-cancel`} onClick={() => setOpen(false)} className="h-[30px] cursor-pointer rounded border border-[#CFD3D8] bg-white px-[12px] text-[12px] hover:bg-[#F3F4F6]">
              Cancel
            </button>
            <button
              type="button"
              data-testid={`${idPrefix}-apply`}
              disabled={problem !== null}
              onClick={apply}
              className="h-[30px] cursor-pointer rounded px-[14px] text-[12px] font-semibold text-white disabled:cursor-default disabled:opacity-50"
              style={{ background: DARK }}
            >
              Apply
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
