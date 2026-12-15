"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A list that opens under (or over) its button, drawn over the page (fixed), so a scrolling table around the button does
 * not cut it off. A press outside, Escape, or a move of the table closes the list, and only the list.
 */
export function usePlacedList() {
  const [at, setAt] = useState<{ left: number; top: number; width: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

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

  const open = (height: number, minWidth: number) => {
    const box = button.current?.getBoundingClientRect();
    if (!box) return;
    const below = window.innerHeight - box.bottom > height + 8;
    setAt({ left: box.left, top: below ? box.bottom + 4 : Math.max(8, box.top - height - 4), width: Math.max(box.width, minWidth) });
  };
  return { at, open, close: () => setAt(null), button, list };
}
