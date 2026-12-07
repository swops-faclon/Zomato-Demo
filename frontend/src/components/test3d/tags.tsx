"use client";

import { Html } from "@react-three/drei";
import { createContext, useContext, type RefObject } from "react";

/** The layer the text tags are put in: a div over the canvas that this page owns. */
export const TagLayer = createContext<RefObject<HTMLElement> | undefined>(undefined);

/** Meshes that must never take a click (glass, people, decoration). */
export const noRaycast = () => null;

/** A small text tag standing over a thing in the scene. */
/** With onOpen the tag is a button: a press opens the details of its thing. */
export function Tag({ y, title, lines, color, strong, onOpen, testId }: { y: number; title: string; lines?: string[]; color: string; strong?: boolean; onOpen?: () => void; testId?: string }) {
  const layer = useContext(TagLayer);
  return (
    <Html position={[0, y, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }} portal={layer}>
      {onOpen ? (
        <button type="button" className={`t3-tag t3-tag-open${strong ? " t3-tag-strong" : ""}`} style={{ borderColor: color }} title="Open details and charts" data-testid={testId} onClick={onOpen}>
          <b style={{ color }}>{title}</b>
          {lines?.filter(Boolean).map((line) => <span key={line}>{line}</span>)}
        </button>
      ) : (
        <div className={`t3-tag${strong ? " t3-tag-strong" : ""}`} style={{ borderColor: color }}>
          <b style={{ color }}>{title}</b>
          {lines?.filter(Boolean).map((line) => <span key={line}>{line}</span>)}
        </div>
      )}
    </Html>
  );
}
