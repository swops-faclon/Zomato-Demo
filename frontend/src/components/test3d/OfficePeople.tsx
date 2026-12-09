"use client";

import { useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { floorY, LIVE_FLOOR } from "./Building";
import { Figure, type FigureProps } from "./figures";
import type { Vec2 } from "./model";

/**
 * People of a monitored floor (the 5th, and the 4th) as they are seen from outside, in the view of the whole building:
 * office staff walking, standing, talking and working on a tablet. Decoration only: they read
 * no sensor, take no click and change nothing. They stand in the front half of the floor, where
 * the slab of the floor above does not hide them from the overview camera.
 */

/** A storey is 2.5 high between slabs; a person is drawn about 1.45 high in it. */
const SCALE = 1.25;

const SHIRTS = ["#E8EEF5", "#BFD4EA", "#1F3A5F", "#8FA3B8", "#F3E9DC", "#3F5E7A", "#C9CED6", "#5B6B8C"];
const TROUSERS = ["#1E2A38", "#2B3640", "#3A3F4B", "#4A4038"];
const HAIR = ["#1B1B1F", "#3A2A1E", "#5A4632", "#2A2A30", "#8C8C92"];
const SKINS = ["#E8BE9C", "#C99A76", "#A9744F", "#F0CDB0"];

type Person = Pick<FigureProps, "activity" | "path" | "at" | "face" | "speed" | "side">;
const facing = (from: Vec2, to: Vec2) => Math.atan2(to[0] - from[0], to[1] - from[1]);
/** Two or three people in a small group, each turned to the middle of it. */
const group = (middle: Vec2, spots: Vec2[]): Person[] =>
  spots.map((s, i) => {
    const at: Vec2 = [middle[0] + s[0], middle[1] + s[1]];
    return { activity: i === 0 ? "talk" : i === 1 ? "stand" : "talk", at, face: facing(at, middle) };
  });

const PEOPLE: Person[] = [
  // Along the front windows, both ways.
  { activity: "walk", path: [[-13.5, 4.9], [13.5, 4.9]], speed: 0.95, side: 0.3 },
  { activity: "walk", path: [[13, 4.9], [-13, 4.9]], speed: 0.8, side: 0.3 },
  { activity: "walk", path: [[-4, 4.9], [-4, 3.2], [9, 3.2]], speed: 0.85, side: 0.25 },
  // Inner aisles.
  { activity: "walk", path: [[-12.5, 2.6], [5, 2.6]], speed: 0.9, side: 0.3 },
  { activity: "walk", path: [[12.5, 1.2], [-1, 1.2]], speed: 0.75, side: 0.3 },
  { activity: "inspect", path: [[2, 2.6], [12.5, 2.6]], speed: 0.5, side: -0.3 },
  // Along the left side windows.
  { activity: "walk", path: [[-14.2, 5.2], [-14.2, -1.5]], speed: 0.8, side: 0.25 },
  // Groups in conversation.
  ...group([-8.5, 3.9], [[-0.55, 0], [0.55, 0.1]]),
  ...group([6.2, 4.2], [[-0.5, 0.25], [0.5, 0.25], [0, -0.6]]),
  ...group([-1.2, 1.4], [[-0.5, 0], [0.5, 0]]),
  // People at work, standing with a tablet.
  { activity: "tablet", at: [-11.3, 1.3], face: 0.5 },
  { activity: "tablet", at: [1.8, 4.3], face: 0.2 },
  { activity: "tablet", at: [10.8, 3.9], face: -0.4 },
  { activity: "stand", at: [-5.8, 5.3], face: 0 },
  { activity: "stand", at: [13.6, 2.9], face: -0.9 },
];

/** The same people on the other side of the floor, at another moment of their walks: a floor of its own, not a copy. */
const OTHER: Person[] = PEOPLE.map((p) => ({
  ...p,
  at: p.at ? [-p.at[0], p.at[1]] : undefined,
  path: p.path?.map(([x, z]): Vec2 => [-x, z]),
  face: p.face === undefined ? undefined : -p.face,
}));

export function OfficePeople({ floor = LIVE_FLOOR }: { /** The floor the people are seen on; the 5th when not given. */ floor?: number }) {
  // The 5th floor is as it always was; another floor has its own arrangement of the same kind of people.
  const own = floor !== LIVE_FLOOR;
  const people = own ? OTHER : PEOPLE;
  const ref = useRef<THREE.Group>(null);
  // Drawn after the glass of the facade, so the glass does not wash them out. Slabs and other
  // solid parts still hide them: the building itself is not changed.
  useLayoutEffect(() => {
    ref.current?.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.renderOrder = 3;
      (mesh.material as THREE.Material).transparent = true;
    });
  }, []);
  return (
    <group ref={ref} position-y={floorY(floor)}>
      {people.map((p, i) => (
        <Figure
          key={i}
          {...p}
          offset={i * 3.7 + (own ? 11.3 : 0)}
          scale={SCALE}
          shirt={SHIRTS[(i + (own ? 3 : 0)) % SHIRTS.length]}
          trousers={TROUSERS[(i * 3) % TROUSERS.length]}
          hair={HAIR[(i * 2) % HAIR.length]}
          skin={SKINS[(i * 5) % SKINS.length]}
        />
      ))}
    </group>
  );
}
