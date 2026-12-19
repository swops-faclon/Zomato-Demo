"use client";

import { Component, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * How long the 3D view waits for its graphics to come back, after the browser took them away, before it says so.
 * A short loss (a driver update, the computer waking up) is usually over in a second.
 */
const LOST_WAIT = 3000;

/** What stopped the 3D view: it could not start (no WebGL, or an error in the scene), or its graphics were lost and did not come back. */
type Trouble = { kind: "failed" | "lost"; detail: string };

/** Catches an error of the 3D scene, so that it stops only the 3D view and not the whole page. */
class Catch extends Component<{ onError: (detail: string) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error instanceof Error ? error.message : String(error));
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Keeps the 3D page working when its 3D view cannot draw.
 *
 * The 3D view needs the browser's 3D graphics (WebGL). A browser can refuse them: Chrome does so for a while after the
 * graphics driver was reset, and when graphics acceleration is turned off. Without this guard the error reaches the
 * top of the page and the browser shows only "This page couldn't load". With it, the bar, the floors and the panels stay,
 * and the place of the 3D view says what happened, with a button that starts the 3D view again.
 *
 * The browser can also take the graphics back from a 3D view that is already drawn. When they come back the view is
 * started again (all of it is built afresh); when they do not come back within a few seconds, the same notice is shown.
 */
export function SceneGuard({ children }: { children: ReactNode }) {
  // Changing it starts the 3D view afresh: a new canvas, with new graphics.
  const [attempt, setAttempt] = useState(0);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let wait: number | undefined;
    // The browser's events about the graphics are not passed up from the canvas: they are caught on the way down.
    const lost = (event: Event) => {
      window.clearTimeout(wait);
      const message = (event as WebGLContextEvent).statusMessage;
      wait = window.setTimeout(() => setTrouble({ kind: "lost", detail: message || "The browser took back the graphics of the 3D view." }), LOST_WAIT);
    };
    const restored = () => {
      window.clearTimeout(wait);
      setTrouble(null);
      setAttempt((n) => n + 1);
    };
    el.addEventListener("webglcontextlost", lost, true);
    el.addEventListener("webglcontextrestored", restored, true);
    return () => {
      window.clearTimeout(wait);
      el.removeEventListener("webglcontextlost", lost, true);
      el.removeEventListener("webglcontextrestored", restored, true);
    };
  }, []);

  const again = () => {
    setTrouble(null);
    setAttempt((n) => n + 1);
  };

  return (
    <div ref={box} className="t3-gl" data-testid="t3-gl" data-state={trouble?.kind ?? "ok"} data-attempt={attempt}>
      {/* A failed view is not drawn again by itself: the button does it. */}
      {trouble?.kind === "failed" ? null : (
        <Catch key={attempt} onError={(detail) => setTrouble({ kind: "failed", detail })}>
          {children}
        </Catch>
      )}
      {trouble ? (
        <div className="t3-gl-notice" role="alert" data-testid="t3-gl-notice" data-state={trouble.kind}>
          <h2>{trouble.kind === "failed" ? "The 3D view could not start" : "The 3D view stopped"}</h2>
          <p>
            {trouble.kind === "failed"
              ? "The browser did not give this page its 3D graphics (WebGL). The rest of the page still works."
              : "The browser took back the 3D graphics of this page and did not give them back. The rest of the page still works."}
            {attempt > 0 && trouble.kind === "failed" ? " It was started again and still could not start." : ""}
          </p>
          <p className="t3-gl-detail" data-testid="t3-gl-detail">Reason given by the browser: {trouble.detail.slice(0, 200)}</p>
          <button type="button" className="t3-btn t3-btn-strong" data-testid="t3-gl-again" onClick={again}>Start the 3D view again</button>
          <p className="t3-gl-hint">
            If it does not start, close the browser completely and open it again. In Chrome, also check that Settings › System › “Use graphics acceleration when available” is on.
          </p>
        </div>
      ) : null}
    </div>
  );
}
