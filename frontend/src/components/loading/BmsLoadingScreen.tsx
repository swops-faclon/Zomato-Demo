"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { BmsScene } from "./BmsScene";
import { isAppReady, subscribeAppReady } from "./ready";

/** The loading screen stays at least this long, however fast the dashboard is. */
export const MIN_LOADING_MS = 2500;
/** After this long without a ready dashboard, a retry is offered. */
const SLOW_AFTER_MS = 30_000;
const FADE_MS = 500;

/**
 * Runs before the first paint. With localStorage "bms-loader" set to "off"
 * (the automated tests of the other features do this) the screen is never shown.
 * A page opened by a click inside the app does not run this script, so the
 * component reads the same setting itself (`switchedOff`).
 */
const SKIP_SCRIPT = `try{if(localStorage.getItem("bms-loader")==="off")document.documentElement.classList.add("bms-loader-off")}catch(e){}`;

const noChange = () => () => {};
function switchedOff() {
  try {
    return localStorage.getItem("bms-loader") === "off";
  } catch {
    return false;
  }
}

/**
 * Full-screen loading screen of the 3D test page. It is part of the page as it
 * arrives, so it is seen as soon as the Test button is pressed (or /test is
 * opened or refreshed); it stays for at least 2.5 seconds (the length of its
 * animation) and until the page is ready, then fades out and is removed.
 */
export function BmsLoadingScreen() {
  const ready = useSyncExternalStore(subscribeAppReady, isAppReady, () => false);
  const off = useSyncExternalStore(noChange, switchedOff, () => false);
  const [minimumDone, setMinimumDone] = useState(false);
  const [slow, setSlow] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    // The clock starts when the screen comes on: after a click inside the app that is now.
    const minimum = setTimeout(() => setMinimumDone(true), MIN_LOADING_MS);
    const late = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => {
      clearTimeout(minimum);
      clearTimeout(late);
    };
  }, []);

  const leaving = ready && minimumDone;
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setGone(true), FADE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  if (gone || off) return null;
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
        aria-label="Loading the 3D building view"
        className={`bms-loader fixed inset-0 z-[100] flex items-center justify-center overflow-hidden p-4 text-center text-white ${leaving ? "bms-loader-leaving" : ""}`}
        style={{ transitionDuration: `${FADE_MS}ms` }}
      >
        <div className="bms-grid absolute inset-0" aria-hidden="true" />
        <div className="relative flex h-full w-full items-center justify-center">
          <BmsScene />
        </div>
        {stuck ? (
          <div data-testid="bms-loader-slow" className="absolute bottom-6 left-1/2 w-[min(92vw,420px)] -translate-x-1/2 rounded-md border border-[#7A5600]/60 bg-[#3A2C05]/90 px-4 py-3 text-[14px] text-[#FFE7A3]">
            <p>The 3D view is taking longer than expected to load.</p>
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
    </>
  );
}
