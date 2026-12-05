"use client";

import { useFrame } from "@react-three/fiber";
import { useRef, type ReactNode } from "react";
import * as THREE from "three";

/** Fades its children out when a floor is opened and back in for the overview, as the floor shells do. */
export function Fade({ show, children }: { show: boolean; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const shown = useRef(show ? 1 : 0);
  const applied = useRef(-1);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const goal = show ? 1 : 0;
    shown.current += (goal - shown.current) * (1 - Math.exp(-dt * 3));
    if (Math.abs(goal - shown.current) < 0.01) shown.current = goal;
    const m = shown.current;
    if (m === applied.current) return;
    applied.current = m;
    g.visible = m > 0.02;
    g.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (!material || Array.isArray(material)) return;
      // Remember how each material was made, and return it to that when fully shown.
      material.userData.base ??= { opacity: material.opacity, transparent: material.transparent };
      material.opacity = material.userData.base.opacity * m;
      material.transparent = material.userData.base.transparent || m < 1;
    });
  });
  return <group ref={group}>{children}</group>;
}
