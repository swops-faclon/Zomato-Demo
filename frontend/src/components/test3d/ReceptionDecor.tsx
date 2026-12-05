"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { noRaycast } from "./tags";

/**
 * Parts of the look of the reception: the round bench with a tree, the line lights over the desk,
 * the spot-light rails, the name on the feature wall and the warm pools of light on the floor.
 * Decoration only: nothing here reads or changes any data, and nothing takes a click.
 */

type V3 = [number, number, number];

function Part({ at, size, color, turn = 0, lit }: { at: V3; size: V3; color: string; turn?: number; lit?: boolean }) {
  return (
    <mesh position={at} rotation-y={turn} raycast={noRaycast}>
      <boxGeometry args={size} />
      {lit ? <meshBasicMaterial color={color} toneMapped={false} /> : <meshStandardMaterial color={color} />}
    </mesh>
  );
}

function Round({ at, radius, height, color, top }: { at: V3; radius: number; height: number; color: string; top?: number }) {
  return (
    <mesh position={at} raycast={noRaycast}>
      <cylinderGeometry args={[top ?? radius, radius, height, 28]} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

const LEAVES: [number, number, number, number, string][] = [
  [0, 1.58, 0, 0.42, "#2F8F5B"],
  [0.36, 1.5, 0.1, 0.3, "#3FA76C"],
  [-0.34, 1.52, -0.08, 0.32, "#2A7F50"],
  [0.05, 1.48, 0.35, 0.28, "#3FA76C"],
  [-0.06, 1.5, -0.34, 0.28, "#35995F"],
  [0.1, 1.82, 0.02, 0.24, "#4DB57A"],
];

/** A round bench with a tree growing from its middle: a timber slat base, a seat, a back rest and the planter. `size` 1 is 2 m across. */
export function TreeBench({ at, size = 1 }: { at: [number, number]; size?: number }) {
  const slats = Array.from({ length: 30 }, (_, i) => (i / 30) * Math.PI * 2);
  return (
    <group position={[at[0], 0, at[1]]} scale={size}>
      <Round at={[0, 0.1, 0]} radius={0.96} height={0.2} color="#B98F62" />
      {slats.map((a) => (
        <Part key={a} at={[Math.cos(a) * 0.965, 0.1, Math.sin(a) * 0.965]} size={[0.05, 0.2, 0.02]} color="#8E6A47" turn={Math.PI / 2 - a} />
      ))}
      <Round at={[0, 0.24, 0]} radius={1} height={0.08} color="#7A2440" />
      <Round at={[0, 0.43, 0]} radius={0.62} top={0.56} height={0.3} color="#5F1A33" />
      <Round at={[0, 0.61, 0]} radius={0.5} height={0.07} color="#D6B486" />
      <Round at={[0, 0.65, 0]} radius={0.42} height={0.02} color="#3E2C20" />
      <Round at={[0, 1.0, 0]} radius={0.07} top={0.05} height={0.72} color="#5B4630" />
      {LEAVES.map(([x, y, z, r, color]) => (
        <mesh key={`${x}/${y}`} position={[x, y, z]} raycast={noRaycast}>
          <icosahedronGeometry args={[r, 1]} />
          <meshStandardMaterial color={color} flatShading />
        </mesh>
      ))}
    </group>
  );
}

/** Line lights hanging over the desk: a slim dark body on two cords, lit below. `top` is the height the cords hang from. */
export function LineLights({ z, top, xs }: { z: number; top: number; xs: number[] }) {
  const y = 1.78;
  return (
    <>
      {xs.map((x) => (
        <group key={x} position={[x, 0, z]}>
          {[-0.5, 0.5].map((dx) => (
            <Part key={dx} at={[dx, (top + y) / 2, 0]} size={[0.01, top - y, 0.01]} color="#20262C" />
          ))}
          <Part at={[0, y, 0]} size={[1.3, 0.05, 0.07]} color="#20262C" />
          <Part at={[0, y - 0.028, 0]} size={[1.26, 0.012, 0.05]} color="#FFF0CF" lit />
        </group>
      ))}
    </>
  );
}

/** A dark rail with spot lights along a row of columns. */
export function SpotRail({ z, y, length, xs }: { z: number; y: number; length: number; xs: number[] }) {
  return (
    <>
      <Part at={[0, y, z]} size={[length, 0.04, 0.05]} color="#1B1F23" />
      {xs.map((x) => (
        <group key={x} position={[x, y - 0.09, z]}>
          <Round at={[0, 0, 0]} radius={0.06} top={0.045} height={0.14} color="#1B1F23" />
          <Part at={[0, -0.072, 0]} size={[0.07, 0.006, 0.07]} color="#FFF0CF" lit />
        </group>
      ))}
    </>
  );
}

function useCanvasTexture(width: number, height: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const c = canvas.getContext("2d");
    if (c) draw(c, width, height);
    const made = new THREE.CanvasTexture(canvas);
    made.colorSpace = THREE.SRGBColorSpace;
    made.anisotropy = 8;
    return made;
  }, [width, height, draw]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

const NAME = "Building Management System";

function drawName(c: CanvasRenderingContext2D, w: number, h: number) {
  c.clearRect(0, 0, w, h);
  // The largest letters that leave room for the light round them.
  let size = Math.round(h * 0.56);
  const font = () => `800 ${size}px "Segoe UI", "Noto Sans", Arial, sans-serif`;
  c.font = font();
  while (size > 20 && c.measureText(NAME).width > w * 0.9) {
    size -= 4;
    c.font = font();
  }
  c.textBaseline = "middle";
  c.textAlign = "center";
  // The light behind the letters, then the letters themselves in front of it.
  c.shadowColor = "rgba(255, 214, 150, 0.95)";
  c.fillStyle = "rgba(255, 226, 170, 0.9)";
  for (const blur of [h * 0.2, h * 0.1]) {
    c.shadowBlur = blur;
    c.fillText(NAME, w / 2, h / 2);
  }
  c.shadowBlur = 0;
  c.fillStyle = "#1E1C1A";
  c.fillText(NAME, w / 2, h / 2);
}

/** The name of the building on the feature wall, as letters lit from behind. */
export function WallName({ at, width }: { at: V3; width: number }) {
  const height = width / 8;
  const texture = useCanvasTexture(2048, 256, drawName);
  return (
    <mesh position={at} raycast={noRaycast}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

function drawPool(c: CanvasRenderingContext2D, w: number, h: number) {
  const fill = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  fill.addColorStop(0, "rgba(255, 222, 170, 1)");
  fill.addColorStop(0.45, "rgba(255, 214, 150, 0.45)");
  fill.addColorStop(1, "rgba(255, 214, 150, 0)");
  c.fillStyle = fill;
  c.fillRect(0, 0, w, h);
}

/** Warm pools of light on the floor, under the spot lights. */
export function LightPools({ spots, radius = 1.5, strength = 0.3 }: { spots: [number, number][]; radius?: number; strength?: number }) {
  const texture = useCanvasTexture(128, 128, drawPool);
  return (
    <>
      {spots.map(([x, z]) => (
        <mesh key={`${x}/${z}`} position={[x, 0.022, z]} rotation-x={-Math.PI / 2} raycast={noRaycast}>
          <planeGeometry args={[radius * 2, radius * 2]} />
          <meshBasicMaterial map={texture} transparent opacity={strength} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}
