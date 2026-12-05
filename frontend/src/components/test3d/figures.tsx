"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import type { Vec2 } from "./model";
import { noRaycast } from "./tags";

/**
 * What a figure does. "walk" follows a path there and back; "carry" does the same with a box in
 * the arms; "inspect" walks slowly with a tablet; the others stay at one place: "stand" waits,
 * "talk" speaks with the hands, "tablet" works on a tablet, "sit" waits on a seat, "type" works
 * seated at a keyboard, and the rest are site work.
 */
export type Activity = "walk" | "carry" | "inspect" | "stand" | "talk" | "tablet" | "sit" | "type" | "hammer" | "reach" | "kneel" | "pull" | "drill";

export interface FigureProps {
  activity?: Activity;
  /** Path of a walking figure, as [x, z] points. */
  path?: Vec2[];
  /** Place of a figure that stays where it is. */
  at?: Vec2;
  /** Height it stands at (on a scaffold or ladder). */
  y?: number;
  /** Direction it faces when it stays in place, in radians (0 looks towards +z). */
  face?: number;
  speed?: number;
  offset?: number;
  /** Sideways shift from the path, so two figures on one path pass each other. */
  side?: number;
  shirt: string;
  /** Office clothing and looks; absent: the plain figure. */
  trousers?: string;
  hair?: string;
  skin?: string;
  /** Safety helmet and reflective jacket colours: a construction worker. Absent: an office person. */
  ppe?: { helmet: string; vest: string };
  /** Colour of a peaked cap: a security guard. */
  cap?: string;
  scale?: number;
}

const TROUSERS = "#2B3640";
const SKIN = "#E8BE9C";

/** A limb that hangs from its top end, so it swings from the hip or the shoulder; optional glove or boot at its end. */
function Limb({ x, top, length, color, end }: { x: number; top: number; length: number; color: string; end?: string }) {
  return (
    <group position={[x, top, 0]}>
      <mesh position-y={-length / 2} raycast={noRaycast}>
        <boxGeometry args={[0.07, length, 0.07]} />
        <meshStandardMaterial color={color} />
      </mesh>
      {end ? (
        <mesh position={[0, -length + 0.03, 0.01]} raycast={noRaycast}>
          <boxGeometry args={[0.09, 0.08, 0.12]} />
          <meshStandardMaterial color={end} />
        </mesh>
      ) : null}
    </group>
  );
}

/** A person. Decoration only: it reads no sensor and takes no click. */
export function Figure({ activity = "walk", path, at, y = 0, face = 0, speed = 0.6, offset = 0, side = 0, shirt, trousers = TROUSERS, hair, skin = SKIN, ppe, cap, scale = 0.62 }: FigureProps) {
  const group = useRef<THREE.Group>(null);
  const lengths = useMemo(() => (path ? path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1])) : []), [path]);
  const total = useMemo(() => lengths.reduce((a, b) => a + b, 0), [lengths]);
  const moving = activity === "walk" || activity === "carry" || activity === "inspect";

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const t = clock.elapsedTime;
    // Children 2 to 5 are the two legs and the two arms.
    const [legL, legR, armL, armR] = [g.children[2], g.children[3], g.children[4], g.children[5]];
    const pose = (a: number, b: number, c: number, d: number) => {
      legL.rotation.x = a;
      legR.rotation.x = b;
      armL.rotation.x = c;
      armR.rotation.x = d;
    };
    if (moving && path && total) {
      // An inspector stops now and then to look around.
      const clockTime = activity === "inspect" ? t + Math.sin(t * 0.45 + offset) * 1.6 : t;
      const lap = (clockTime * speed + offset) % (2 * total);
      const back = lap > total;
      let d = back ? 2 * total - lap : lap;
      let i = 0;
      while (i < lengths.length - 1 && d > lengths[i]) d -= lengths[i++];
      const [a, b] = [path[i], path[i + 1]];
      const k = lengths[i] ? d / lengths[i] : 0;
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const len = Math.hypot(dx, dz) || 1;
      // Keep to one side of the path, like people passing in a corridor.
      const sideways = back ? -side : side;
      const step = Math.sin(clockTime * 7 + offset);
      g.position.set(a[0] + dx * k + (-dz / len) * sideways, y + Math.abs(step) * 0.015, a[1] + dz * k + (dx / len) * sideways);
      g.rotation.set(0, Math.atan2(dx, dz) + (back ? Math.PI : 0), 0);
      const swing = step * 0.55;
      if (activity === "carry") pose(swing, -swing, -1.25, -1.25);
      else if (activity === "inspect") pose(swing * 0.7, -swing * 0.7, -1.0, swing * 0.4);
      else pose(swing, -swing, -swing * 0.8, swing * 0.8);
      return;
    }
    if (!at) return;
    g.position.set(at[0], y, at[1]);
    g.rotation.set(0, face, 0);
    const w = t + offset;
    if (activity === "stand") {
      // Waiting: the weight shifts slowly from one foot to the other.
      pose(0, 0, Math.sin(w * 0.8) * 0.06, -Math.sin(w * 0.8) * 0.06);
      g.rotation.y = face + Math.sin(w * 0.35) * 0.25;
    } else if (activity === "talk") {
      // Speaking: one hand moves with the words, and the body turns a little to the listener.
      pose(0, 0, -0.2 + Math.sin(w * 1.3) * 0.1, -0.95 + Math.sin(w * 3.1) * 0.35 * Math.max(0, Math.sin(w * 0.6)));
      g.rotation.y = face + Math.sin(w * 0.7) * 0.12;
    } else if (activity === "sit" || activity === "type") {
      // Seated: the hips come down to the seat and the legs go forward. Typing hands move in short bursts.
      const hands = activity === "type" ? -1.15 + Math.sin(w * 11) * 0.05 * Math.max(0, Math.sin(w * 0.7)) : -0.45 + Math.sin(w * 0.6) * 0.04;
      pose(-1.25, -1.25, hands, activity === "type" ? -1.15 + Math.cos(w * 12) * 0.05 * Math.max(0, Math.sin(w * 0.7)) : hands);
      g.position.y = y - 0.14 * scale;
      g.rotation.y = face + Math.sin(w * 0.3) * (activity === "type" ? 0.05 : 0.18);
    } else if (activity === "tablet") pose(0, 0, -1.0, -0.85 + Math.sin(w * 5) * 0.12 * Math.max(0, Math.sin(w * 0.9)));
    else if (activity === "hammer") pose(0, 0, -0.5, -1.7 + Math.max(0, Math.sin(w * 9)) * 0.9);
    else if (activity === "drill") pose(0.15, -0.15, -1.45 + Math.sin(w * 30) * 0.02, -1.45 + Math.sin(w * 30) * 0.02);
    else if (activity === "reach") pose(0, 0, -2.8 + Math.sin(w * 4) * 0.25, -2.8 + Math.cos(w * 4) * 0.25);
    else if (activity === "pull") {
      pose(0.25, -0.25, -1.2 + Math.sin(w * 3.5) * 0.35, -1.2 + Math.sin(w * 3.5) * 0.35);
      g.rotation.x = Math.sin(w * 3.5) * 0.07;
    } else if (activity === "kneel") {
      // Kneeling: the legs fold forward, the body sits low and leans over the work.
      pose(-1.5, -1.5, -0.9, -1.1 + Math.sin(w * 3) * 0.3);
      g.position.y = y - 0.26 * scale;
      g.rotation.x = 0.35;
      armR.rotation.z = Math.sin(w * 3) * 0.35;
    }
  });

  const glove = ppe ? "#F59E0B" : undefined;
  const boot = ppe ? "#151A1E" : undefined;
  return (
    <group ref={group} scale={scale}>
      <mesh position-y={0.68} raycast={noRaycast}>
        <capsuleGeometry args={[0.12, 0.3, 4, 10]} />
        <meshStandardMaterial color={ppe ? ppe.vest : shirt} />
      </mesh>
      <mesh position-y={1.05} raycast={noRaycast}>
        <sphereGeometry args={[0.1, 14, 14]} />
        <meshStandardMaterial color={skin} />
      </mesh>
      <Limb x={-0.07} top={0.48} length={0.48} color={trousers} end={boot} />
      <Limb x={0.07} top={0.48} length={0.48} color={trousers} end={boot} />
      <Limb x={-0.18} top={0.84} length={0.36} color={shirt} end={glove} />
      <Limb x={0.18} top={0.84} length={0.36} color={shirt} end={glove} />
      {/* Soft shadow on the floor. */}
      {y === 0 ? (
        <mesh rotation-x={-Math.PI / 2} position-y={0.012} raycast={noRaycast}>
          <circleGeometry args={[0.24, 16]} />
          <meshBasicMaterial color="#000" transparent opacity={0.28} depthWrite={false} />
        </mesh>
      ) : null}
      {ppe ? (
        <>
          {/* Safety helmet with a brim, and the two reflective bands of the jacket. */}
          <mesh position-y={1.09} raycast={noRaycast}>
            <sphereGeometry args={[0.125, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color={ppe.helmet} />
          </mesh>
          <mesh position={[0, 1.09, 0.06]} raycast={noRaycast}>
            <cylinderGeometry args={[0.15, 0.15, 0.02, 14]} />
            <meshStandardMaterial color={ppe.helmet} />
          </mesh>
          {[0.6, 0.76].map((h) => (
            <mesh key={h} position-y={h} raycast={noRaycast}>
              <cylinderGeometry args={[0.128, 0.128, 0.035, 14]} />
              <meshBasicMaterial color="#F4F7C5" toneMapped={false} />
            </mesh>
          ))}
        </>
      ) : null}
      {cap ? (
        <>
          <mesh position-y={1.1} raycast={noRaycast}>
            <cylinderGeometry args={[0.105, 0.11, 0.07, 14]} />
            <meshStandardMaterial color={cap} />
          </mesh>
          <mesh position={[0, 1.075, 0.1]} raycast={noRaycast}>
            <boxGeometry args={[0.16, 0.015, 0.1]} />
            <meshStandardMaterial color={cap} />
          </mesh>
        </>
      ) : null}
      {activity === "carry" ? (
        <mesh position={[0, 0.62, 0.3]} raycast={noRaycast}>
          <boxGeometry args={[0.34, 0.22, 0.24]} />
          <meshStandardMaterial color="#B98A4E" />
        </mesh>
      ) : null}
      {hair ? (
        <mesh position={[0, 1.065, -0.012]} raycast={noRaycast}>
          <sphereGeometry args={[0.108, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
          <meshStandardMaterial color={hair} />
        </mesh>
      ) : null}
      {activity === "inspect" || activity === "tablet" ? (
        <mesh position={[-0.16, 0.66, 0.3]} rotation-x={-0.5} raycast={noRaycast}>
          <boxGeometry args={[0.18, 0.02, 0.24]} />
          <meshStandardMaterial color="#F2F4F7" />
        </mesh>
      ) : null}
    </group>
  );
}
