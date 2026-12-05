"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { Merged } from "./Merged";
import { FLOOR } from "./model";
import { ROOF_Y } from "./RoofSign";
import { noRaycast } from "./tags";

/**
 * The ventilation plant on the roof, seen in the building overview: a lift and stair room, two
 * fresh-air units with louvres joined by ducts, four outdoor cooling units whose fans turn, a row
 * of exhaust fans and two turbine ventilators.
 *
 * Decoration only. There is no drawing of the roof, so this is a general arrangement, not a
 * survey: it shows no reading, stands for no device, and takes no click.
 */

type V3 = [number, number, number];

/** A place on the roof: `x` 0 to 30 from the left along the front edge, `y` 0 at the front to 13 at the back. */
const at = (x: number, y: number, h = 0): V3 => [(x / 30 - 0.5) * FLOOR.width, h, (0.5 - y / 13) * FLOOR.depth];

const CASE = "#D8DEE2";
const STEEL = "#B0BAC0";
const DARK = "#5E6B74";

function Part({ pos, size, color }: { pos: V3; size: V3; color: string }) {
  return (
    <mesh position={pos} raycast={noRaycast}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

function Round({ pos, radius, height, color, top }: { pos: V3; radius: number; height: number; color: string; top?: number }) {
  return (
    <mesh position={pos} raycast={noRaycast}>
      <cylinderGeometry args={[top ?? radius, radius, height, 24]} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

/** Slats of a louvre on the front (+z) face of a unit. */
function Louvre({ pos, width, height, rows }: { pos: V3; width: number; height: number; rows: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, i) => (
        <Part key={i} pos={[pos[0], pos[1] + (height * (i + 0.5)) / rows, pos[2]]} size={[width, 0.05, 0.03]} color={DARK} />
      ))}
    </>
  );
}

const FRESH_AIR = [8.2, 22.0];
const COOLERS: [number, number][] = [[23.2, 4.5], [26.1, 4.5], [23.2, 7.1], [26.1, 7.1]];
const EXHAUST = [3.4, 6.4, 9.4, 12.2];
const TURBINES: [number, number][] = [[16.4, 4.6], [18.6, 4.6]];
const COOLER_H = 1.4;

export function RoofVents() {
  const fans = useRef<THREE.Group>(null);
  const turbines = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const step = Math.min(dt, 0.1);
    fans.current?.children.forEach((fan) => (fan.rotation.y -= step * 5));
    turbines.current?.children.forEach((turbine) => (turbine.rotation.y += step * 2.2));
  });
  return (
    <group position-y={ROOF_Y}>
      <Merged>
        {/* Lift and stair room, with its door to the roof. */}
        <Part pos={at(3.5, 10.2, 1.15)} size={[4.2, 2.3, 3.2]} color="#C6CCD0" />
        <Part pos={at(3.5, 10.2, 2.35)} size={[4.5, 0.1, 3.5]} color="#9AA4AB" />
        <Part pos={[at(3.4, 0)[0], 0.85, at(0, 8.6)[2] + 0.02]} size={[1.1, 1.7, 0.04]} color="#3A464E" />

        {/* Fresh-air units with louvres, and the ducts that join them. */}
        {FRESH_AIR.map((x) => (
          <group key={x} position={at(x, 10.1)}>
            <Part pos={[0, 0.06, 0]} size={[3.0, 0.12, 2.8]} color={DARK} />
            <Part pos={[0, 0.97, 0]} size={[2.8, 1.7, 2.6]} color={CASE} />
            <Louvre pos={[0, 0.3, 1.31]} width={2.5} height={1.4} rows={7} />
            <Part pos={[0, 2.02, 0.2]} size={[1.0, 0.4, 1.0]} color={STEEL} />
          </group>
        ))}
        <Part pos={at(15.1, 10.05, 0.52)} size={[11.0, 0.55, 0.7]} color={STEEL} />
        <Part pos={at(14.15, 7.15, 0.52)} size={[0.7, 0.55, 5.1]} color={STEEL} />
        {[11.5, 13.2, 15.5, 17.5, 19.5].map((x) => (
          <Part key={x} pos={at(x, 10.05, 0.52)} size={[0.06, 0.6, 0.76]} color="#8D989F" />
        ))}
        {[10.2, 12.4, 14.15, 16.6, 19.0].map((x) => (
          <Part key={x} pos={at(x, 10.05, 0.12)} size={[0.12, 0.25, 0.5]} color={DARK} />
        ))}
        {[5.6, 8.0].map((y) => (
          <Part key={y} pos={at(14.15, y, 0.12)} size={[0.5, 0.25, 0.12]} color={DARK} />
        ))}

        {/* Outdoor cooling units: the case, its louvres and the ring of the fan on top. */}
        {COOLERS.map(([x, y]) => (
          <group key={`${x}/${y}`} position={at(x, y)}>
            <Part pos={[0, 0.075, 0]} size={[2.2, 0.15, 2.0]} color={DARK} />
            <Part pos={[0, 0.15 + (COOLER_H - 0.15) / 2, 0]} size={[2.4, COOLER_H - 0.15, 2.2]} color={CASE} />
            <Louvre pos={[0, 0.3, 1.11]} width={2.1} height={0.95} rows={5} />
            <Round pos={[0, COOLER_H + 0.03, 0]} radius={0.92} height={0.06} color="#8D989F" />
            <Round pos={[0, COOLER_H + 0.045, 0]} radius={0.84} height={0.06} color="#1B252B" />
          </group>
        ))}

        {/* Roof exhaust fans. */}
        {EXHAUST.map((x) => (
          <group key={x} position={at(x, 5.7)}>
            <Part pos={[0, 0.05, 0]} size={[1.3, 0.1, 1.3]} color={DARK} />
            <Round pos={[0, 0.35, 0]} radius={0.5} height={0.5} color={STEEL} />
            <Round pos={[0, 0.7, 0]} radius={0.85} top={0.8} height={0.2} color={CASE} />
            <Round pos={[0, 0.86, 0]} radius={0.8} top={0.35} height={0.12} color="#E6EAEC" />
          </group>
        ))}

        {/* The necks of the turbine ventilators. */}
        {TURBINES.map(([x, y]) => (
          <group key={x} position={at(x, y)}>
            <Part pos={[0, 0.04, 0]} size={[0.9, 0.08, 0.9]} color={DARK} />
            <Round pos={[0, 0.3, 0]} radius={0.34} height={0.5} color={STEEL} />
          </group>
        ))}
      </Merged>

      {/* The parts that turn: the fans of the cooling units and the heads of the turbine ventilators. */}
      <group ref={fans}>
        {COOLERS.map(([x, y], i) => (
          <group key={`${x}/${y}`} position={at(x, y, COOLER_H + 0.1)} rotation-y={i * 0.7}>
            {[0, 1, 2, 3].map((k) => (
              <mesh key={k} rotation-y={(k * Math.PI) / 2} position={[Math.cos((k * Math.PI) / 2) * 0.42, 0, -Math.sin((k * Math.PI) / 2) * 0.42]} raycast={noRaycast}>
                <boxGeometry args={[0.66, 0.02, 0.3]} />
                <meshStandardMaterial color="#AEB9C0" />
              </mesh>
            ))}
            <mesh raycast={noRaycast}>
              <cylinderGeometry args={[0.15, 0.15, 0.08, 16]} />
              <meshStandardMaterial color="#DDE3E6" />
            </mesh>
          </group>
        ))}
      </group>
      <group ref={turbines}>
        {TURBINES.map(([x, y]) => (
          <group key={x} position={at(x, y, 0.55)}>
            <mesh position={[0, 0.3, 0]} scale={[1, 0.8, 1]} raycast={noRaycast}>
              <sphereGeometry args={[0.6, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
              <meshStandardMaterial color="#DDE3E6" flatShading />
            </mesh>
            <mesh position={[0, 0.15, 0]} raycast={noRaycast}>
              <cylinderGeometry args={[0.6, 0.6, 0.3, 14, 1, true]} />
              <meshStandardMaterial color="#C4CCD1" flatShading side={THREE.DoubleSide} />
            </mesh>
            {Array.from({ length: 10 }, (_, k) => (k / 10) * Math.PI * 2).map((a) => (
              <mesh key={a} position={[Math.cos(a) * 0.61, 0.2, Math.sin(a) * 0.61]} rotation-y={-a + 0.5} raycast={noRaycast}>
                <boxGeometry args={[0.03, 0.4, 0.16]} />
                <meshStandardMaterial color="#8D989F" />
              </mesh>
            ))}
          </group>
        ))}
      </group>
    </group>
  );
}
