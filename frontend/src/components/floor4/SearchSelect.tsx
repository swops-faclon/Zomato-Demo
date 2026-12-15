"use client";

import { useEffect, useRef, useState } from "react";

export interface Choice {
  value: string;
  /** Shown in the list and in the box, in full. */
  label: string;
  /** Smaller text after the label (an ID). */
  hint?: string;
}

const MAX_SHOWN = 200;

/**
 * A box that opens a list with a search field. The list is drawn over the page (fixed), so the
 * scrolling table around the box does not cut it off. The first entry clears the choice.
 */
export function SearchSelect({ testId, placeholder, choices, value, onChange, disabled, wide, label, missing, bad, short }: { testId: string; placeholder: string; choices: Choice[]; value: string; onChange: (value: string) => void; disabled?: boolean; wide?: boolean; /** What the box is for, for a screen reader. */ label?: string; /** What is written when the value is not in the list. */ missing?: string; /** The value cannot be used: the box is drawn in red. */ bad?: boolean; /** A short fixed list: no search field, and nothing to clear. */ short?: boolean }) {
  const [at, setAt] = useState<{ left: number; top: number; width: number } | null>(null);
  const [query, setQuery] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const picked = choices.find((c) => c.value === value);

  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    const onDown = (e: MouseEvent) => {
      if (!list.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    // The table behind scrolls: the list would no longer be under its box.
    const onScroll = (e: Event) => {
      if (!list.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [at]);

  const open = () => {
    const box = button.current?.getBoundingClientRect();
    if (!box) return;
    const height = short ? Math.min(320, 40 + choices.length * 34) : 320;
    const below = window.innerHeight - box.bottom > height + 8;
    setQuery("");
    setAt({ left: box.left, top: below ? box.bottom + 4 : Math.max(8, box.top - height - 4), width: Math.max(box.width, short ? 120 : 300) });
  };
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const found = words.length ? choices.filter((c) => words.every((w) => `${c.label} ${c.hint ?? ""}`.toLowerCase().includes(w))) : choices;
  const choose = (next: string) => {
    onChange(next);
    setAt(null);
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        disabled={disabled}
        data-testid={testId}
        data-value={value}
        aria-haspopup="listbox"
        aria-expanded={!!at}
        aria-label={label ? `${label}: ${picked ? picked.label : value ? (missing ?? value) : placeholder}` : undefined}
        data-bad={bad || undefined}
        onClick={() => (at ? setAt(null) : open())}
        title={picked ? `${picked.label}${picked.hint ? ` (${picked.hint})` : ""}` : undefined}
        className={`flex ${wide ? "w-full" : "w-full"} min-w-0 cursor-pointer items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-[#2F55D4]/30 disabled:cursor-not-allowed disabled:bg-[#F7F8F9] ${bad ? "border-[#B42318]" : at ? "border-[#2F55D4]" : "border-[#CFD3D8]"} ${bad ? "text-[#B42318]" : picked ? "text-[#2B2B2B]" : "text-[#98A2B3]"} ${bad ? "bg-[#FFFBFA]" : "bg-white"}`}
      >
        <span className="min-w-0 truncate">{picked ? picked.label : value ? (missing ?? `${value} (not in your account)`) : placeholder}</span>
        <span aria-hidden="true" className="shrink-0 text-[#646465]">▾</span>
      </button>
      {at ? (
        <div ref={list} data-testid={`${testId}-list`} role="listbox" style={{ left: at.left, top: at.top, width: at.width }} className="fixed z-[70] flex max-h-[320px] flex-col rounded-md border border-[#CFD3D8] bg-white p-2 text-[13px] shadow-xl">
          {short ? null : <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search…"
            aria-label="Search"
            data-testid={`${testId}-search`}
            className="mb-1.5 shrink-0 rounded border border-[#CFD3D8] px-2.5 py-1.5 outline-none focus:border-[#2F55D4]"
          />}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {value && !short ? (
              <button type="button" role="option" aria-selected={false} data-testid={`${testId}-clear`} onClick={() => choose("")} className="block w-full cursor-pointer rounded px-2 py-1.5 text-left text-[#B42318] hover:bg-[#FEF3F2]">
                Clear (not mapped)
              </button>
            ) : null}
            {found.slice(0, MAX_SHOWN).map((c) => (
              <button key={c.value} type="button" role="option" aria-selected={c.value === value} data-value={c.value} onClick={() => choose(c.value)} className={`block w-full cursor-pointer rounded px-2 py-1.5 text-left hover:bg-[#F3F4F5] ${c.value === value ? "bg-[#EEF2FF] font-semibold" : ""}`}>
                <span className="break-words text-[#2B2B2B]">{c.label}</span>
                {c.hint ? <span className="ml-1.5 text-[11px] text-[#98A2B3]">{c.hint}</span> : null}
              </button>
            ))}
            {found.length === 0 ? <p className="px-2 py-2 text-[#646465]">Nothing found.</p> : null}
            {found.length > MAX_SHOWN ? <p className="px-2 py-2 text-[#646465]">{found.length - MAX_SHOWN} more: search to see them.</p> : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
