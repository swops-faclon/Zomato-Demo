"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { FLOOR_GAP, FLOORS, floorY } from "./Building";
import { FLOOR } from "./model";
import { noRaycast } from "./tags";

/**
 * The name board on the roof, seen in the building overview: "Building Management System" with
 * a small building mark, on short posts at the front edge of the roof. It can be read from the
 * front and from the back. Decoration only: it reads no data and takes no click.
 */
const NAME = "Building Management System";
const WIDTH = 17;
const HEIGHT = 2.1;
const POST = 0.75;
/** The top of the roof slab. */
/** The top of the building that is drawn (read at drawing time: a location's building has its own height). */
export const roofY = () => floorY(FLOORS[FLOORS.length - 1]) + FLOOR_GAP - 0.5;
const FRONT_Z = (FLOOR.depth + 0.5) / 2 - 0.5;

function draw(c: CanvasRenderingContext2D, w: number, h: number) {
  const fill = c.createLinearGradient(0, 0, 0, h);
  fill.addColorStop(0, "#0D2630");
  fill.addColorStop(1, "#0A1D25");
  c.fillStyle = fill;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = "#1F4250";
  c.lineWidth = h * 0.05;
  c.strokeRect(c.lineWidth / 2, c.lineWidth / 2, w - c.lineWidth, h - c.lineWidth);
  c.font = `700 ${Math.round(h * 0.46)}px "Segoe UI", "Noto Sans", Arial, sans-serif`;
  c.textBaseline = "middle";
  c.textAlign = "left";
  const icon = h * 0.52;
  const gap = h * 0.2;
  const text = c.measureText(NAME).width;
  const left = (w - (icon + gap + text)) / 2;
  // The mark: a tower with a lower wing and three rows of windows.
  const s = icon / 24;
  const ox = left;
  const oy = (h - icon) / 2;
  c.strokeStyle = "#5EF2E4";
  c.lineWidth = Math.max(2, s * 1.8);
  c.lineJoin = "round";
  c.lineCap = "round";
  c.beginPath();
  const line = (points: number[][]) => points.forEach(([x, y], i) => (i ? c.lineTo(ox + x * s, oy + y * s) : c.moveTo(ox + x * s, oy + y * s)));
  line([[5, 21], [5, 4], [14, 4], [14, 21]]);
  line([[14, 9], [19, 9], [19, 21]]);
  line([[3, 21], [21, 21]]);
  for (const y of [8, 12, 16]) line([[8, y], [11, y]]);
  c.stroke();
  c.shadowColor = "rgba(94, 242, 228, 0.75)";
  c.shadowBlur = h * 0.12;
  c.fillStyle = "#FFFFFF";
  c.fillText(NAME, left + icon + gap, h / 2 + h * 0.02);
}

export function RoofSign() {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2048;
    canvas.height = Math.round((2048 * HEIGHT) / WIDTH);
    const c = canvas.getContext("2d");
    if (c) draw(c, canvas.width, canvas.height);
    const made = new THREE.CanvasTexture(canvas);
    made.colorSpace = THREE.SRGBColorSpace;
    made.anisotropy = 8;
    return made;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <group position={[0, roofY(), FRONT_Z]}>
      {[-WIDTH / 2 + 1.3, 0, WIDTH / 2 - 1.3].map((x) => (
        <mesh key={x} position={[x, POST / 2, 0]} raycast={noRaycast}>
          <boxGeometry args={[0.22, POST, 0.22]} />
          <meshStandardMaterial color="#22313A" />
        </mesh>
      ))}
      <mesh position={[0, POST + HEIGHT / 2, 0]} raycast={noRaycast}>
        <boxGeometry args={[WIDTH + 0.2, HEIGHT + 0.2, 0.24]} />
        <meshStandardMaterial color="#0A1D25" />
      </mesh>
      {[0, Math.PI].map((turn) => (
        <mesh key={turn} position={[0, POST + HEIGHT / 2, turn ? -0.125 : 0.125]} rotation-y={turn} raycast={noRaycast}>
          <planeGeometry args={[WIDTH, HEIGHT]} />
          <meshBasicMaterial map={texture} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}
