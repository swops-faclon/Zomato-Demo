"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { isAppReady, markLoaderLeft, subscribeAppReady } from "./ready";

/** The loading screen stays at least this long, however fast the dashboard is. */
export const MIN_LOADING_MS = 4000;
/** After this long without a ready dashboard, a retry is offered. */
const SLOW_AFTER_MS = 30_000;
const FADE_MS = 500;

/**
 * Runs before the first paint. With localStorage "bms-loader" set to "off"
 * (the automated tests of the other features do this) the screen is never shown.
 */
const SKIP_SCRIPT = `try{if(localStorage.getItem("bms-loader")==="off")document.documentElement.classList.add("bms-loader-off")}catch(e){}`;

const WINDOWS = [0, 1, 2, 3, 4, 5].flatMap((row) => [0, 1, 2, 3].map((col) => ({ row, col })));

/** The animated picture: a building, its energy feed, its equipment and its data network. */
function BmsArt() {
  return (
    <svg viewBox="0 0 520 300" aria-hidden="true" className="h-auto w-full max-w-[520px]">
      <defs>
        <linearGradient id="bms-flow" x1="0" x2="1">
          <stop offset="0" stopColor="#22D3EE" />
          <stop offset="1" stopColor="#34D399" />
        </linearGradient>
      </defs>
      {/* Ground and data network */}
      <line x1="20" y1="262" x2="500" y2="262" stroke="#2B4466" strokeWidth="2" />
      <g fill="none" stroke="#2B4466" strokeWidth="1.5">
        <path d="M70 262V150h60" />
        <path d="M450 262V110h-70" />
        <path d="M70 200h-40M450 170h40" />
      </g>
      <g fill="none" stroke="url(#bms-flow)" strokeWidth="2" strokeLinecap="round" className="bms-flow">
        <path d="M70 262V150h60" />
        <path d="M450 262V110h-70" />
      </g>
      {[[30, 200], [70, 150], [490, 170], [450, 110]].map(([cx, cy], i) => (
        <g key={i}>
          <circle cx={cx} cy={cy} r="9" fill="none" stroke="#22D3EE" strokeWidth="1.5" className="bms-ping" style={{ animationDelay: `${i * 0.45}s` }} />
          <circle cx={cx} cy={cy} r="4" fill="#22D3EE" />
        </g>
      ))}

      {/* Power feed: transformer and the line into the building */}
      <g transform="translate(34 226)">
        <rect width="34" height="36" rx="3" fill="#10233F" stroke="#3B5B85" strokeWidth="1.5" />
        <path d="M19 6 11 20h7l-3 11 9-15h-7z" fill="#FBBF24" className="bms-blink" />
      </g>
      <path d="M68 246h62" fill="none" stroke="#3B5B85" strokeWidth="2" />
      <path d="M68 246h62" fill="none" stroke="#FBBF24" strokeWidth="2.5" strokeLinecap="round" className="bms-flow" />

      {/* Side wing with lighting */}
      <g>
        <rect x="320" y="150" width="90" height="112" fill="#10233F" stroke="#3B5B85" strokeWidth="2" className="bms-draw" />
        {[0, 1, 2].flatMap((row) => [0, 1].map((col) => (
          <rect key={`${row}-${col}`} x={336 + col * 34} y={166 + row * 30} width="22" height="16" rx="2" className="bms-window" style={{ animationDelay: `${0.9 + (row * 2 + col) * 0.22}s` }} />
        )))}
      </g>

      {/* Main tower */}
      <rect x="130" y="62" width="190" height="200" fill="#10233F" stroke="#4C76AD" strokeWidth="2" className="bms-draw" />
      {WINDOWS.map(({ row, col }) => (
        <rect key={`${row}-${col}`} x={148 + col * 42} y={80 + row * 28} width="28" height="16" rx="2" className="bms-window" style={{ animationDelay: `${0.3 + ((row * 3 + col * 5) % 11) * 0.16}s` }} />
      ))}
      <rect x="208" y="238" width="34" height="24" rx="2" fill="#0B1A30" stroke="#4C76AD" strokeWidth="1.5" />
      {/* Riser: energy moving up the floors */}
      <path d="M138 258V70" fill="none" stroke="#FBBF24" strokeWidth="2.5" strokeLinecap="round" className="bms-flow" />

      {/* HVAC unit on the roof */}
      <g transform="translate(236 34)">
        <rect width="62" height="28" rx="3" fill="#10233F" stroke="#4C76AD" strokeWidth="1.5" />
        <g transform="translate(18 14)">
          <circle r="10" fill="#0B1A30" stroke="#22D3EE" strokeWidth="1.2" />
          <g className="bms-spin">
            <path d="M0-8C3-5 3-2 0 0-3-2-3-5 0-8zM8 0C5 3 2 3 0 0 2-3 5-3 8 0zM0 8C-3 5-3 2 0 0 3 2 3 5 0 8zM-8 0C-5-3-2-3 0 0-2 3-5 3-8 0z" fill="#22D3EE" />
          </g>
        </g>
        <g stroke="#3B5B85" strokeWidth="1.5" strokeLinecap="round">
          <path d="M38 9h16M38 14h16M38 19h16" />
        </g>
      </g>
      <g fill="none" stroke="#7DD3FC" strokeWidth="1.5" strokeLinecap="round" className="bms-air">
        <path d="M248 26c-3-5 3-7 0-12" />
        <path d="M258 26c-3-5 3-7 0-12" />
      </g>
      {/* Antenna and its signal */}
      <path d="M160 62V30" stroke="#4C76AD" strokeWidth="2" strokeLinecap="round" />
      <circle cx="160" cy="28" r="3" fill="#34D399" className="bms-blink" />
      <g fill="none" stroke="#34D399" strokeWidth="1.5" strokeLinecap="round">
        <path d="M150 22a14 14 0 0 1 20 0" className="bms-wave" />
        <path d="M144 15a23 23 0 0 1 32 0" className="bms-wave" style={{ animationDelay: "0.3s" }} />
      </g>
    </svg>
  );
}

/**
 * Full-screen loading screen of the application. It is part of the page as it
 * arrives, so it is seen from the first paint of an open or a refresh; it stays
 * for at least 4 seconds and until the dashboard is ready, then fades out and
 * is removed. Nothing after that brings it back: only a full reload of the page.
 */
export function BmsLoadingScreen() {
  const ready = useSyncExternalStore(subscribeAppReady, isAppReady, () => false);
  const [minimumDone, setMinimumDone] = useState(false);
  const [slow, setSlow] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    // The clock starts when the screen was first painted, which is before this code ran.
    const painted = performance.getEntriesByType("paint")[0]?.startTime ?? performance.now();
    const elapsed = performance.now() - painted;
    const minimum = setTimeout(() => setMinimumDone(true), Math.max(0, MIN_LOADING_MS - elapsed));
    const late = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => {
      clearTimeout(minimum);
      clearTimeout(late);
    };
  }, []);

  const leaving = ready && minimumDone;
  useEffect(() => {
    if (!leaving) return;
    // The equipment overview may start now; it sits under this screen as it fades.
    markLoaderLeft();
    const timer = setTimeout(() => setGone(true), FADE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  if (gone) return null;
  const stuck = slow && !ready;

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: SKIP_SCRIPT }} />
      <div
        data-bms-loader=""
        data-testid="bms-loader"
        data-state={leaving ? "leaving" : stuck ? "slow" : "loading"}
        role="status"
        aria-live="polite"
        aria-busy={!leaving}
        aria-label="Loading the Building Management System"
        className={`bms-loader fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden px-6 text-center text-white ${leaving ? "bms-loader-leaving" : ""}`}
        style={{ transitionDuration: `${FADE_MS}ms` }}
      >
        <div className="bms-grid absolute inset-0" aria-hidden="true" />
        <div className="relative flex w-full max-w-[640px] flex-col items-center">
          <BmsArt />
          <h1 data-testid="bms-loader-title" className="mt-4 text-[clamp(20px,3.2vw,30px)] font-semibold leading-tight tracking-wide">
            BMS – Building Management System
          </h1>
          <p data-testid="bms-loader-message" className="mt-2 text-[clamp(13px,1.8vw,16px)] text-[#9FB6D3]">
            Initializing Building Management System...
          </p>
          <div className="mt-6 h-1.5 w-full max-w-[420px] overflow-hidden rounded-full bg-[#1B3152]" aria-hidden="true">
            <div className={`bms-progress h-full rounded-full ${minimumDone && !ready ? "bms-progress-waiting" : ""}`} />
          </div>
          <div className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-1 text-[12px] uppercase tracking-[0.14em] text-[#6F8AAE]" aria-hidden="true">
            {["Energy", "HVAC", "Lighting", "Equipment"].map((name, i) => (
              <span key={name} className="flex items-center gap-1.5">
                <span className="bms-blink inline-block h-1.5 w-1.5 rounded-full bg-[#34D399]" style={{ animationDelay: `${i * 0.35}s` }} />
                {name}
              </span>
            ))}
          </div>
          {stuck ? (
            <div data-testid="bms-loader-slow" className="mt-6 rounded-md border border-[#7A5600]/60 bg-[#3A2C05]/70 px-4 py-3 text-[14px] text-[#FFE7A3]">
              <p>The dashboard is taking longer than expected to load.</p>
              <button
                type="button"
                data-testid="bms-loader-retry"
                onClick={() => window.location.reload()}
                className="mt-2 cursor-pointer rounded bg-[#FBBF24] px-4 py-1.5 font-semibold text-[#1B1400] outline-none hover:bg-[#FCD34D] focus-visible:ring-2 focus-visible:ring-white"
              >
                Retry
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
