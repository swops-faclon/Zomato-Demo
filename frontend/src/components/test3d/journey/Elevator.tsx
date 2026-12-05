"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Box, Glow, HD } from "../Reception";
import { noRaycast } from "../tags";

/**
 * The passenger lift of the ground-floor lobby: a steel portal in the back wall with a floor
 * indicator and call buttons, two sliding doors of steel and glass, and the car behind them
 * (steel and timber walls, mirror, handrail, lit ceiling, button panel, indicator over the door).
 * It is part of the sign-in journey only; nothing here reads or changes any data.
 */
export const LIFT = { x: 4.5, width: 1.3, height: 1.85 };
/** Inside of the car: half its width, and how far it goes back from the wall. */
const HALF = 0.85;
const DEPTH = 1.75;
const TOP = 2.05;
const FRONT = -HD - 0.02;
const STEEL = "#B9C2CA";
const DARK = "#3A444D";

/** A small lit display with a text: the floor indicator. */
function Readout({ at, size, text, turn = 0 }: { at: [number, number, number]; size: [number, number]; text: string; turn?: number }) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = Math.round((256 * size[1]) / size[0]);
    const c = canvas.getContext("2d");
    if (c) {
      c.fillStyle = "#06090C";
      c.fillRect(0, 0, canvas.width, canvas.height);
      c.fillStyle = "#FFB020";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = `700 ${Math.round(canvas.height * 0.72)}px "Courier New", monospace`;
      c.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
    }
    const made = new THREE.CanvasTexture(canvas);
    made.colorSpace = THREE.SRGBColorSpace;
    return made;
  }, [text, size]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={at} rotation-y={turn} raycast={noRaycast}>
      <planeGeometry args={size} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}

const READOUT_OUT: [number, number] = [0.5, 0.2];
const READOUT_IN: [number, number] = [0.44, 0.18];

/** One sliding door: a steel frame round a pane of glass. */
function Leaf() {
  const w = LIFT.width / 2;
  const h = LIFT.height;
  return (
    <>
      <Box at={[-(w / 2 - 0.035), h / 2, 0]} size={[0.07, h, 0.035]} color={STEEL} />
      <Box at={[w / 2 - 0.035, h / 2, 0]} size={[0.07, h, 0.035]} color={STEEL} />
      <Box at={[0, 0.2, 0]} size={[w, 0.4, 0.035]} color={STEEL} />
      <Box at={[0, h - 0.06, 0]} size={[w, 0.12, 0.035]} color={STEEL} />
      <mesh position={[0, h / 2 + 0.14, 0]} raycast={noRaycast}>
        <boxGeometry args={[w - 0.14, h - 0.52, 0.016]} />
        <meshStandardMaterial color="#BFE6F2" transparent opacity={0.28} depthWrite={false} roughness={0.1} />
      </mesh>
    </>
  );
}

export function Elevator({ open, away, arrived, level, moving, dest }: { open: boolean; away: boolean; arrived: boolean; level: string; moving: number; dest: number | null }) {
  const left = useRef<THREE.Group>(null);
  const right = useRef<THREE.Group>(null);
  const bars = useRef<THREE.Group>(null);
  const shown = useRef(0);
  const half = LIFT.width / 2;

  useFrame(({ clock }, dt) => {
    // The doors slide apart into the wall, with a soft start and stop.
    shown.current += ((open ? 1 : 0) - shown.current) * (1 - Math.exp(-dt * 3.2));
    const slide = shown.current * (half - 0.02);
    if (left.current) left.current.position.x = LIFT.x - half / 2 - slide;
    if (right.current) right.current.position.x = LIFT.x + half / 2 + slide;
    // The lights of the shaft pass the glass of the doors while the car goes up.
    if (bars.current) {
      bars.current.children.forEach((bar, i) => {
        const y = ((i * 0.75 - clock.elapsedTime * 1.6 * moving) % 2.25 + 2.25) % 2.25;
        bar.position.y = y - 0.2;
      });
    }
  });

  const label = level === "G" ? "G" : level;
  const arrow = moving > 0 ? "▲ " : "";
  return (
    <group>
      {/* Portal in the lobby wall: steel jambs and a head with the floor indicator. */}
      {[-1, 1].map((s) => (
        <Box key={s} at={[LIFT.x + s * (half + 0.06), LIFT.height / 2, -HD + 0.22]} size={[0.12, LIFT.height, 0.08]} color={STEEL} />
      ))}
      <Box at={[LIFT.x, LIFT.height + 0.14, -HD + 0.22]} size={[LIFT.width + 0.24, 0.28, 0.08]} color={STEEL} />
      <Readout at={[LIFT.x, LIFT.height + 0.14, -HD + 0.262]} size={READOUT_OUT} text={`${arrow}${label}`} />
      <Glow at={[LIFT.x, LIFT.height + 0.005, -HD + 0.2]} size={[LIFT.width, 0.012, 0.02]} color="#FFF1CF" />
      {/* Call buttons beside the door. */}
      <Box at={[LIFT.x + half + 0.34, 0.78, -HD + 0.21]} size={[0.14, 0.3, 0.02]} color={STEEL} />
      <Glow at={[LIFT.x + half + 0.34, 0.84, -HD + 0.222]} size={[0.05, 0.05, 0.006]} color="#FFB020" />
      <Glow at={[LIFT.x + half + 0.34, 0.72, -HD + 0.222]} size={[0.05, 0.05, 0.006]} color="#DDE7EE" />
      {/* Sill. */}
      <Box at={[LIFT.x, 0.008, -HD + 0.1]} size={[LIFT.width, 0.016, 0.24]} color={DARK} />

      {/* The two doors. */}
      <group ref={left} position={[LIFT.x - half / 2, 0, -HD + 0.06]}>
        <Leaf />
      </group>
      <group ref={right} position={[LIFT.x + half / 2, 0, -HD + 0.06]}>
        <Leaf />
      </group>

      {/* Outside the doors once the car has left the ground floor: the shaft with its passing lights, or the light of the floor it has reached. */}
      {away ? (
        <group position={[LIFT.x, 0, -HD + 0.16]}>
          {arrived ? (
            <Glow at={[0, LIFT.height / 2, 0]} size={[LIFT.width + 0.3, LIFT.height + 0.2, 0.02]} color="#F4FBFF" />
          ) : (
            <>
              <Box at={[0, LIFT.height / 2, 0.02]} size={[LIFT.width + 0.3, LIFT.height + 0.2, 0.02]} color="#151B21" />
              <group ref={bars}>
                {[0, 1, 2].map((i) => (
                  <Glow key={i} at={[0, i * 0.75, 0]} size={[LIFT.width + 0.2, 0.05, 0.012]} color="#8FA8B8" />
                ))}
              </group>
            </>
          )}
        </group>
      ) : null}

      {/* The car. */}
      <group position={[LIFT.x, 0, FRONT]}>
        <Box at={[0, 0.006, -DEPTH / 2]} size={[HALF * 2, 0.012, DEPTH]} color="#2B3138" />
        <Box at={[0, 0.014, -DEPTH / 2]} size={[HALF * 2 - 0.3, 0.006, DEPTH - 0.3]} color="#59636D" />
        {/* Side walls: steel above, timber below, a handrail. */}
        {[-1, 1].map((s) => (
          <group key={s}>
            <Box at={[s * (HALF + 0.03), TOP / 2, -DEPTH / 2]} size={[0.06, TOP, DEPTH]} color={STEEL} />
            <Box at={[s * (HALF - 0.005), 0.45, -DEPTH / 2]} size={[0.012, 0.9, DEPTH - 0.1]} color="#7A5A40" />
            <Box at={[s * (HALF - 0.07), 0.92, -DEPTH / 2]} size={[0.035, 0.035, DEPTH - 0.4]} color="#E3E8EC" />
            <Glow at={[s * (HALF - 0.012), TOP - 0.06, -DEPTH / 2]} size={[0.01, 0.03, DEPTH - 0.1]} color="#FFF1CF" />
          </group>
        ))}
        {/* Back wall with a mirror and a handrail. */}
        <Box at={[0, TOP / 2, -DEPTH - 0.03]} size={[HALF * 2 + 0.12, TOP, 0.06]} color={STEEL} />
        <Box at={[0, 1.25, -DEPTH + 0.008]} size={[HALF * 2 - 0.3, 1.0, 0.012]} color="#CFE3EC" />
        <Box at={[0, 0.4, -DEPTH + 0.008]} size={[HALF * 2 - 0.1, 0.72, 0.012]} color="#7A5A40" />
        <Box at={[0, 0.92, -DEPTH + 0.07]} size={[HALF * 2 - 0.4, 0.035, 0.035]} color="#E3E8EC" />
        {/* Ceiling with its light. */}
        <Box at={[0, TOP + 0.03, -DEPTH / 2]} size={[HALF * 2 + 0.12, 0.06, DEPTH + 0.06]} color="#DDE3E8" />
        <Glow at={[0, TOP - 0.004, -DEPTH / 2]} size={[HALF * 2 - 0.5, 0.008, DEPTH - 0.6]} color="#FFF6DF" />
        <pointLight position={[0, TOP - 0.4, -DEPTH / 2]} intensity={5} distance={4} color="#FFF1D6" />
        {/* Front returns beside the door, the head over it with the indicator, and the button panel. */}
        {[-1, 1].map((s) => (
          <Box key={s} at={[s * (HALF + half) / 2, TOP / 2, -0.03]} size={[HALF - half, TOP, 0.06]} color={STEEL} />
        ))}
        <Box at={[0, (TOP + LIFT.height) / 2, -0.03]} size={[LIFT.width, TOP - LIFT.height, 0.06]} color={STEEL} />
        <Readout at={[0, LIFT.height + 0.1, -0.062]} size={READOUT_IN} text={`${arrow}${label}`} turn={Math.PI} />
        <group position={[half + (HALF - half) / 2, 0, -0.062]} rotation-y={Math.PI}>
          <Box at={[0, 0.98, -0.004]} size={[0.14, 0.62, 0.012]} color={DARK} />
          {["G", "1", "2", "3", "4", "5", "6", "7", "8", "9"].map((name, i) => {
            const lit = name === level || (dest !== null && name === String(dest));
            return <Glow key={name} at={[i % 2 ? 0.032 : -0.032, 0.76 + Math.floor(i / 2) * 0.1, 0.004]} size={[0.04, 0.04, 0.008]} color={lit ? "#FFB020" : "#C9D3DA"} />;
          })}
        </group>
      </group>
    </group>
  );
}
