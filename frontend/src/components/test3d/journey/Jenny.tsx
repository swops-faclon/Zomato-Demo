"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { noRaycast } from "../tags";

/**
 * Jenny, the receptionist of the ground-floor lobby: corporate dress (navy blazer, white blouse,
 * neck scarf, name badge), hair in a bun. She stands behind the desk, turns to the user, blinks,
 * smiles, and while she says a line her mouth, head and hands move. Decoration only.
 */
const SKIN = "#EFC6A4";
const HAIR = "#3B2314";
const BLAZER = "#1B2C4F";
const SCARF = "#C0304A";

function Part({ at, size, color, round }: { at: [number, number, number]; size: [number, number, number]; color: string; round?: boolean }) {
  return (
    <mesh position={at} scale={round ? size : undefined} raycast={noRaycast}>
      {round ? <sphereGeometry args={[0.5, 18, 14]} /> : <boxGeometry args={size} />}
      <meshStandardMaterial color={color} roughness={0.75} />
    </mesh>
  );
}

function Arm({ side, armRef }: { side: -1 | 1; armRef: React.RefObject<THREE.Group | null> }) {
  return (
    <group ref={armRef} position={[side * 0.17, 0.86, 0]}>
      {/* Upper arm, then the forearm bent forward from the elbow. */}
      <Part at={[0, -0.11, 0]} size={[0.075, 0.24, 0.08]} color={BLAZER} />
      <group position={[0, -0.22, 0]} rotation-x={-1.1}>
        <Part at={[0, -0.1, 0]} size={[0.068, 0.2, 0.07]} color={BLAZER} />
        <Part at={[0, -0.205, 0]} size={[0.07, 0.03, 0.072]} color="#F4F6F8" />
        <Part at={[0, -0.25, 0]} size={[0.07, 0.085, 0.06]} color={SKIN} round />
      </group>
    </group>
  );
}

export function Jenny({ at, speaking, scale }: { at: [number, number]; speaking: boolean; scale: number }) {
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const mouth = useRef<THREE.Mesh>(null);
  const lids = useRef<THREE.Group>(null);
  const brows = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  // How much she is speaking, 0..1, eased so a line starts and ends softly.
  const talk = useRef(0);
  const world = useRef(new THREE.Vector3());

  useFrame(({ clock, camera }, dt) => {
    const b = body.current;
    const h = head.current;
    if (!b || !h) return;
    const t = clock.elapsedTime;
    talk.current += ((speaking ? 1 : 0) - talk.current) * (1 - Math.exp(-dt * 6));
    const k = talk.current;
    // She turns to the user: the body part of the way, the head the rest.
    b.getWorldPosition(world.current);
    const want = Math.atan2(camera.position.x - world.current.x, camera.position.z - world.current.z);
    const turn = Math.max(-1.1, Math.min(1.1, want));
    b.rotation.y += (turn * 0.6 - b.rotation.y) * (1 - Math.exp(-dt * 4));
    h.rotation.y = turn * 0.4 + Math.sin(t * 0.5) * 0.03;
    // Nods with the words; a slow, small sway when she listens.
    h.rotation.x = Math.sin(t * 5.2) * 0.05 * k + Math.sin(t * 0.8) * 0.015 - 0.04;
    h.rotation.z = Math.sin(t * 2.1) * 0.035 * k;
    b.position.y = Math.sin(t * 1.6) * 0.004;
    // Mouth: open and close with the words; a closed smile otherwise.
    if (mouth.current) {
      const open = k * (0.35 + 0.65 * Math.abs(Math.sin(t * 9.5) * Math.sin(t * 3.7 + 1)));
      mouth.current.scale.set(0.052 * (1 - 0.2 * k), 0.009 + open * 0.03, 0.012);
    }
    // Blink every few seconds.
    if (lids.current) lids.current.scale.y = (t % 3.7) < 0.13 ? 0.12 : 1;
    if (brows.current) brows.current.position.y = 0.062 + 0.006 * k * Math.max(0, Math.sin(t * 2.6));
    // Hands: held together at the waist; the right hand opens outward with the words.
    if (armL.current && armR.current) {
      armL.current.rotation.set(-0.15 - 0.1 * k * Math.sin(t * 2.3), 0, 0.28 - 0.06 * k);
      armR.current.rotation.set(-0.15 - 0.55 * k * (0.6 + 0.4 * Math.sin(t * 3.1)), 0, -0.28 - 0.35 * k * (0.5 + 0.5 * Math.sin(t * 1.9)));
    }
  });

  return (
    <group position={[at[0], 0, at[1]]} scale={scale}>
      <group ref={body}>
        {/* Skirt and legs, court shoes. */}
        {[-0.055, 0.055].map((x) => (
          <group key={x}>
            <Part at={[x, 0.16, 0]} size={[0.06, 0.3, 0.06]} color="#D9B091" />
            <Part at={[x, 0.02, 0.02]} size={[0.065, 0.04, 0.13]} color="#15171C" />
          </group>
        ))}
        <mesh position-y={0.42} raycast={noRaycast}>
          <cylinderGeometry args={[0.115, 0.125, 0.28, 16]} />
          <meshStandardMaterial color={BLAZER} roughness={0.8} />
        </mesh>
        {/* Blazer, with the blouse and the scarf at the neck, lapels, a button and the name badge. */}
        <mesh position-y={0.7} scale={[1, 1, 0.72]} raycast={noRaycast}>
          <capsuleGeometry args={[0.13, 0.2, 6, 16]} />
          <meshStandardMaterial color={BLAZER} roughness={0.8} />
        </mesh>
        <Part at={[0, 0.8, 0.083]} size={[0.07, 0.15, 0.02]} color="#F4F6F8" />
        <mesh position={[-0.045, 0.79, 0.09]} rotation-z={0.3} raycast={noRaycast}>
          <boxGeometry args={[0.035, 0.17, 0.012]} />
          <meshStandardMaterial color="#14213C" />
        </mesh>
        <mesh position={[0.045, 0.79, 0.09]} rotation-z={-0.3} raycast={noRaycast}>
          <boxGeometry args={[0.035, 0.17, 0.012]} />
          <meshStandardMaterial color="#14213C" />
        </mesh>
        <Part at={[0, 0.885, 0.07]} size={[0.11, 0.035, 0.05]} color={SCARF} />
        <Part at={[0.03, 0.86, 0.09]} size={[0.035, 0.06, 0.015]} color={SCARF} />
        <Part at={[0, 0.66, 0.097]} size={[0.018, 0.018, 0.01]} color="#D4AF37" round />
        <Part at={[-0.075, 0.76, 0.097]} size={[0.05, 0.022, 0.006]} color="#D4AF37" />
        <Part at={[0, 0.93, 0]} size={[0.06, 0.07, 0.06]} color={SKIN} round />
        <Arm side={-1} armRef={armL} />
        <Arm side={1} armRef={armR} />

        <group ref={head} position-y={1.05}>
          <Part at={[0, 0, 0]} size={[0.185, 0.215, 0.195]} color={SKIN} round />
          {/* Hair: over the top and the back, a side parting, a bun. */}
          <mesh position={[0, 0.02, -0.018]} scale={[1.02, 1, 1.02]} raycast={noRaycast}>
            <sphereGeometry args={[0.1, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
            <meshStandardMaterial color={HAIR} roughness={0.9} />
          </mesh>
          <Part at={[0, 0.05, -0.115]} size={[0.085, 0.085, 0.075]} color={HAIR} round />
          <Part at={[-0.086, -0.005, 0.01]} size={[0.03, 0.14, 0.11]} color={HAIR} round />
          <Part at={[0.086, -0.005, 0.01]} size={[0.03, 0.14, 0.11]} color={HAIR} round />
          <mesh position={[-0.03, 0.078, 0.062]} rotation-z={0.5} raycast={noRaycast}>
            <boxGeometry args={[0.11, 0.035, 0.05]} />
            <meshStandardMaterial color={HAIR} roughness={0.9} />
          </mesh>
          {/* Face: eyes that blink, eyebrows, nose, lips, a little colour on the cheeks, earrings. */}
          <group ref={lids} position={[0, 0.018, 0.088]}>
            {[-0.036, 0.036].map((x) => (
              <group key={x} position-x={x}>
                <Part at={[0, 0, 0]} size={[0.034, 0.022, 0.012]} color="#FFFFFF" round />
                <Part at={[0, 0, 0.005]} size={[0.017, 0.019, 0.008]} color="#2B1A10" round />
              </group>
            ))}
          </group>
          <group ref={brows} position={[0, 0.062, 0.09]}>
            {[-0.036, 0.036].map((x) => (
              <mesh key={x} position-x={x} rotation-z={x > 0 ? -0.12 : 0.12} raycast={noRaycast}>
                <boxGeometry args={[0.04, 0.007, 0.006]} />
                <meshStandardMaterial color={HAIR} />
              </mesh>
            ))}
          </group>
          <Part at={[0, -0.012, 0.099]} size={[0.018, 0.03, 0.02]} color="#E2B592" round />
          <mesh ref={mouth} position={[0, -0.05, 0.091]} scale={[0.052, 0.009, 0.012]} raycast={noRaycast}>
            <sphereGeometry args={[0.5, 14, 10]} />
            <meshStandardMaterial color="#B5364A" roughness={0.5} />
          </mesh>
          {[-0.058, 0.058].map((x) => (
            <Part key={x} at={[x, -0.022, 0.07]} size={[0.035, 0.022, 0.02]} color="#EBA9A0" round />
          ))}
          {[-0.094, 0.094].map((x) => (
            <Part key={x} at={[x, -0.04, 0]} size={[0.014, 0.014, 0.014]} color="#F5F1E6" round />
          ))}
        </group>
      </group>
    </group>
  );
}
