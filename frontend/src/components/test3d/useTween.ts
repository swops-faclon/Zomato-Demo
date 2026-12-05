"use client";

import { useEffect, useRef, useState } from "react";

const DURATION_MS = 700;

/**
 * A number that moves smoothly to each new reading: from 0 when it is first shown, then from
 * the last reading. A missing reading is passed on as it is (never shown as 0), and with
 * "reduce motion" set on the device the reading is shown at once.
 */
export function useTween(value: number | null | undefined): number | null | undefined {
  const [moving, setMoving] = useState(0);
  const from = useRef(0);
  const real = typeof value === "number" && Number.isFinite(value);
  useEffect(() => {
    let frame = 0;
    if (!real) {
      // Off screen or no reading: the next reading counts up from the start again.
      from.current = 0;
      frame = requestAnimationFrame(() => setMoving(0));
      return () => cancelAnimationFrame(frame);
    }
    const target = value as number;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = from.current;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = still ? 1 : Math.min(1, (now - t0) / DURATION_MS);
      const next = k === 1 ? target : start + (target - start) * (1 - (1 - k) ** 3);
      from.current = next;
      setMoving(next);
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, real]);
  return real ? moving : value;
}
