"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Boom, CampusLife, LAND_COLOUR } from "./CampusLife";
import { Fade } from "./Fade";
import { Figure, type FigureProps } from "./figures";
import { Merged } from "./Merged";
import { noRaycast } from "./tags";

/**
 * The grounds round the building, seen in the view of the whole building: public road, gate,
 * driveway, car park, gardens, paths, lights and people. Decoration only: nothing here reads
 * or changes any data, takes a click, or touches the building. The plan gives no site drawing,
 * so this is a general office campus, not a survey of the real site.
 *
 * Sizes: one unit is about 1.2 m (a storey is 3 units), so a car is about 3.8 long, a traffic
 * lane 3 wide and a tree 4 to 6 high. Everything in front of the building stays low enough to
 * leave the whole facade in view of the overview camera.
 */

const GRASS = "#1F5033";
const LAWN = "#28623D";
const ASPHALT = "#2A3037";
const PAVING = "#7F8A93";
const FOOTPATH = "#9AA4AC";
const KERB = "#C3CAD0";
const WHITE = "#E8EDF1";
const YELLOW = "#E3C143";
const WALL = "#B9C0C6";
const METAL = "#4A545D";
const WOOD = "#8A5F3C";
const LEAVES = ["#27693B", "#317A46", "#215E35", "#3D854B"];
const FLOWERS = ["#E85D75", "#F2C14E", "#F4F1EA", "#C77DFF", "#FF8C42"];
const CAR_COLOURS = [
  "#D9DEE3",
  "#1F2933",
  "#7A8794",
  "#8C1C24",
  "#1D4E89",
  "#EEF1F4",
  "#3C4A3E",
];

type P3 = [number, number, number];

/** A flat area of the ground: [x0, z0, x1, z1] at a small height, so layers do not flicker. */
function Area({
  box,
  level = 0.03,
  color,
}: {
  box: [number, number, number, number];
  level?: number;
  color: string;
}) {
  const [x0, z0, x1, z1] = box;
  return (
    <mesh
      position={[(x0 + x1) / 2, level, (z0 + z1) / 2]}
      rotation-x={-Math.PI / 2}
      raycast={noRaycast}
    >
      <planeGeometry args={[Math.abs(x1 - x0), Math.abs(z1 - z0)]} />
      <meshStandardMaterial color={color} roughness={0.95} />
    </mesh>
  );
}

function Box({
  at,
  size,
  color,
  glow,
  turn = 0,
}: {
  at: P3;
  size: P3;
  color: string;
  glow?: boolean;
  turn?: number;
}) {
  return (
    <mesh position={at} rotation-y={turn} raycast={noRaycast}>
      <boxGeometry args={size} />
      {glow ? (
        <meshBasicMaterial color={color} toneMapped={false} />
      ) : (
        <meshStandardMaterial color={color} roughness={0.85} />
      )}
    </mesh>
  );
}

/** A soft dark patch under a thing, in place of a cast shadow. */
function Shade({
  at,
  size,
  round,
}: {
  at: [number, number];
  size: [number, number];
  round?: boolean;
}) {
  return (
    <mesh
      position={[at[0], 0.075, at[1]]}
      rotation-x={-Math.PI / 2}
      raycast={noRaycast}
    >
      {round ? (
        <circleGeometry args={[size[0], 20]} />
      ) : (
        <planeGeometry args={size} />
      )}
      <meshBasicMaterial
        color="#000"
        transparent
        opacity={0.3}
        depthWrite={false}
      />
    </mesh>
  );
}

function Shrub({
  x,
  z,
  s = 1,
  tone = 0,
}: {
  x: number;
  z: number;
  s?: number;
  tone?: number;
}) {
  return (
    <mesh
      position={[x, 0.32 * s, z]}
      scale={[s, 0.8 * s, s]}
      raycast={noRaycast}
    >
      <icosahedronGeometry args={[0.5, 1]} />
      <meshStandardMaterial
        color={LEAVES[tone % LEAVES.length]}
        roughness={1}
        flatShading
      />
    </mesh>
  );
}

/** A raised bed with a kerb and soil; its flowers are drawn with all the others (FLOWER_ITEMS). */
function FlowerBed({ box }: { box: Bed }) {
  const [x0, z0, x1, z1] = box;
  const [w, d] = [x1 - x0, z1 - z0];
  return (
    <group>
      <Box
        at={[(x0 + x1) / 2, 0.14, (z0 + z1) / 2]}
        size={[w + 0.24, 0.28, d + 0.24]}
        color={KERB}
      />
      <Box
        at={[(x0 + x1) / 2, 0.16, (z0 + z1) / 2]}
        size={[w, 0.3, d]}
        color="#3E2F24"
      />
    </group>
  );
}

interface Piece {
  at: P3;
  scale: P3;
  color: string;
}
/**
 * Many like things drawn in one go (all leaves, all flowers, ...), so the grounds stay light to
 * draw. Each piece has its own place, size and colour.
 */
function Pieces({
  geometry,
  items,
  kind = "leaf",
}: {
  geometry: THREE.BufferGeometry;
  items: Piece[];
  kind?: "leaf" | "solid" | "shade";
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const q = new THREE.Quaternion();
    items.forEach((item, i) => {
      m.compose(
        new THREE.Vector3(...item.at),
        q,
        new THREE.Vector3(...item.scale),
      );
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(item.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [items]);
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, undefined, items.length]}
      frustumCulled={false}
      raycast={noRaycast}
    >
      {kind === "shade" ? (
        <meshBasicMaterial transparent opacity={0.3} depthWrite={false} />
      ) : (
        <meshStandardMaterial roughness={1} flatShading={kind === "leaf"} />
      )}
    </instancedMesh>
  );
}

function Bench({ x, z, turn = 0 }: { x: number; z: number; turn?: number }) {
  return (
    <group position={[x, 0, z]} rotation-y={turn}>
      <Shade at={[0, 0]} size={[1.9, 0.8]} />
      <Box at={[0, 0.42, 0]} size={[1.7, 0.08, 0.5]} color={WOOD} />
      <Box at={[0, 0.72, -0.24]} size={[1.7, 0.4, 0.07]} color={WOOD} />
      <Box at={[-0.72, 0.21, 0]} size={[0.08, 0.42, 0.46]} color={METAL} />
      <Box at={[0.72, 0.21, 0]} size={[0.08, 0.42, 0.46]} color={METAL} />
    </group>
  );
}

function Bin({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position-y={0.4} raycast={noRaycast}>
        <cylinderGeometry args={[0.24, 0.2, 0.8, 12]} />
        <meshStandardMaterial color="#2F5D46" roughness={0.7} />
      </mesh>
      <mesh position-y={0.82} raycast={noRaycast}>
        <cylinderGeometry args={[0.27, 0.27, 0.06, 12]} />
        <meshStandardMaterial color={METAL} />
      </mesh>
    </group>
  );
}

/** A street light: pole, arm over the road and a lit head. `turn` points the arm. */
function StreetLight({
  x,
  z,
  turn = 0,
}: {
  x: number;
  z: number;
  turn?: number;
}) {
  return (
    <group position={[x, 0, z]} rotation-y={turn}>
      <mesh position-y={2.6} raycast={noRaycast}>
        <cylinderGeometry args={[0.06, 0.09, 5.2, 8]} />
        <meshStandardMaterial color={METAL} metalness={0.4} roughness={0.5} />
      </mesh>
      <Box at={[0, 5.15, 0.6]} size={[0.07, 0.07, 1.3]} color={METAL} />
      <Box at={[0, 5.08, 1.15]} size={[0.3, 0.08, 0.55]} color="#FFF3C4" glow />
      {/* The pool of light on the ground under the head. */}
      <mesh
        position={[0, 0.085, 1.15]}
        rotation-x={-Math.PI / 2}
        raycast={noRaycast}
      >
        <circleGeometry args={[2.2, 24]} />
        <meshBasicMaterial
          color="#FFE9A8"
          transparent
          opacity={0.1}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

/** A low path light of the gardens. */
function Bollard({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position-y={0.35} raycast={noRaycast}>
        <cylinderGeometry args={[0.07, 0.07, 0.7, 8]} />
        <meshStandardMaterial color={METAL} />
      </mesh>
      <mesh position-y={0.74} raycast={noRaycast}>
        <cylinderGeometry args={[0.09, 0.09, 0.1, 8]} />
        <meshBasicMaterial color="#FFF3C4" toneMapped={false} />
      </mesh>
    </group>
  );
}

/** A car, its nose towards +x before `turn`. */
function Car({
  x,
  z,
  turn = 0,
  color,
}: {
  x: number;
  z: number;
  turn?: number;
  color: string;
}) {
  const wheels: [number, number][] = [
    [1.15, 0.72],
    [1.15, -0.72],
    [-1.15, 0.72],
    [-1.15, -0.72],
  ];
  return (
    <group position={[x, 0.06, z]} rotation-y={turn}>
      <Shade at={[0, 0]} size={[4.1, 1.9]} />
      <mesh position-y={0.52} raycast={noRaycast}>
        <boxGeometry args={[3.7, 0.55, 1.55]} />
        <meshStandardMaterial color={color} metalness={0.45} roughness={0.35} />
      </mesh>
      <mesh position={[-0.15, 0.98, 0]} raycast={noRaycast}>
        <boxGeometry args={[2.0, 0.46, 1.4]} />
        <meshStandardMaterial color={color} metalness={0.45} roughness={0.35} />
      </mesh>
      {/* Glass all round the cabin, a little proud of the body. */}
      <mesh position={[-0.15, 0.99, 0]} raycast={noRaycast}>
        <boxGeometry args={[2.03, 0.34, 1.43]} />
        <meshStandardMaterial color="#10202B" metalness={0.6} roughness={0.2} />
      </mesh>
      <mesh position={[-0.15, 1.2, 0]} raycast={noRaycast}>
        <boxGeometry args={[1.9, 0.04, 1.36]} />
        <meshStandardMaterial color={color} metalness={0.45} roughness={0.35} />
      </mesh>
      {wheels.map(([wx, wz]) => (
        <mesh
          key={`${wx},${wz}`}
          position={[wx, 0.3, wz]}
          rotation-x={Math.PI / 2}
          raycast={noRaycast}
        >
          <cylinderGeometry args={[0.3, 0.3, 0.2, 14]} />
          <meshStandardMaterial color="#15181B" roughness={0.9} />
        </mesh>
      ))}
      <Box
        at={[1.86, 0.56, 0.52]}
        size={[0.04, 0.14, 0.32]}
        color="#FFF6D6"
        glow
      />
      <Box
        at={[1.86, 0.56, -0.52]}
        size={[0.04, 0.14, 0.32]}
        color="#FFF6D6"
        glow
      />
      <Box
        at={[-1.86, 0.58, 0.52]}
        size={[0.04, 0.12, 0.32]}
        color="#C62828"
        glow
      />
      <Box
        at={[-1.86, 0.58, -0.52]}
        size={[0.04, 0.12, 0.32]}
        color="#C62828"
        glow
      />
    </group>
  );
}

/** A board with a word on it (drawn once on a small canvas). */
function Board({
  at,
  size,
  text,
  bg,
  fg = "#FFFFFF",
  turn = 0,
  post = 0,
}: {
  at: P3;
  size: [number, number];
  text: string;
  bg: string;
  fg?: string;
  turn?: number;
  post?: number;
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = Math.max(32, Math.round((256 * size[1]) / size[0]));
    const c = canvas.getContext("2d");
    if (c) {
      c.fillStyle = bg;
      c.fillRect(0, 0, canvas.width, canvas.height);
      c.fillStyle = fg;
      c.textAlign = "center";
      c.textBaseline = "middle";
      let px = canvas.height * 0.62;
      c.font = `700 ${px}px Arial, Helvetica, sans-serif`;
      const wide = c.measureText(text).width;
      if (wide > canvas.width * 0.86) px *= (canvas.width * 0.86) / wide;
      c.font = `700 ${px}px Arial, Helvetica, sans-serif`;
      c.fillText(text, canvas.width / 2, canvas.height / 2 + px * 0.04);
    }
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [text, bg, fg, size]);
  return (
    <group position={at} rotation-y={turn} userData={{ keep: true }}>
      {post ? (
        <mesh position-y={-post / 2 - size[1] / 2} raycast={noRaycast}>
          <cylinderGeometry args={[0.05, 0.05, post, 8]} />
          <meshStandardMaterial color={METAL} />
        </mesh>
      ) : null}
      <mesh raycast={noRaycast}>
        <boxGeometry args={[size[0] + 0.08, size[1] + 0.08, 0.07]} />
        <meshStandardMaterial color={METAL} />
      </mesh>
      {[1, -1].map((side) => (
        <mesh
          key={side}
          position-z={side * 0.04}
          rotation-y={side === 1 ? 0 : Math.PI}
          raycast={noRaycast}
        >
          <planeGeometry args={size} />
          <meshBasicMaterial map={texture} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/** An arrow painted on the road, pointing to -z before `turn`. */
function RoadArrow({
  x,
  z,
  turn = 0,
}: {
  x: number;
  z: number;
  turn?: number;
}) {
  const shape = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 1.3);
    s.lineTo(0.55, 0.4);
    s.lineTo(0.18, 0.4);
    s.lineTo(0.18, -1.2);
    s.lineTo(-0.18, -1.2);
    s.lineTo(-0.18, 0.4);
    s.lineTo(-0.55, 0.4);
    s.closePath();
    return s;
  }, []);
  return (
    <mesh
      position={[x, 0.09, z]}
      rotation={[-Math.PI / 2, 0, turn]}
      raycast={noRaycast}
    >
      <shapeGeometry args={[shape]} />
      <meshBasicMaterial color={WHITE} />
    </mesh>
  );
}

/** Painted bars in a row: a dashed centre line, a pedestrian crossing or the lines of parking bays. */
function Bars({
  from,
  step,
  count,
  size,
  color = WHITE,
}: {
  from: [number, number];
  step: [number, number];
  count: number;
  size: [number, number];
  color?: string;
}) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <mesh
          key={i}
          position={[from[0] + step[0] * i, 0.09, from[1] + step[1] * i]}
          rotation-x={-Math.PI / 2}
          raycast={noRaycast}
        >
          <planeGeometry args={size} />
          <meshBasicMaterial color={color} />
        </mesh>
      ))}
    </>
  );
}

// ---- Layout (x: left to right, z: back to front; the building stands at the middle) ----
const PLOT = { x: 48, back: -30, front: 25.6 };
const ROAD = { z0: 28, z1: 35 };
const INNER = { z0: 12.5, z1: 18.5, x0: -36, x1: 44 };
const DRIVE = 4.25;
const PARK = {
  x0: 22,
  x1: 44,
  z0: -10,
  z1: 12.5,
  bay: 2.5,
  rowBack: [-10, -5.2] as const,
  rowFront: [1.7, 6.5] as const,
};
const SEAT = { x: -34, z: 2 };

const range = (from: number, to: number, step: number) =>
  Array.from(
    { length: Math.floor((to - from) / step + 1.0001) },
    (_, i) => from + i * step,
  );

const TREES: [number, number, number][] = [
  // Back boundary.
  ...range(-44, 44, 6.8).map(
    (x, i) =>
      [x, -26.6 + (i % 2) * 0.9, 1.05 + (i % 3) * 0.12] as [
        number,
        number,
        number,
      ],
  ),
  // Front lawns, between the inner road and the boundary wall: only at the two ends, so no tree stands in front of the building.
  ...range(-44, -27, 7).map(
    (x, i) =>
      [x, 22.2 + (i % 2) * 0.7, 0.95 + (i % 2) * 0.15] as [
        number,
        number,
        number,
      ],
  ),
  ...range(24, 44, 6.6).map(
    (x, i) =>
      [x, 22.4 - (i % 2) * 0.6, 0.95 + (i % 3) * 0.1] as [
        number,
        number,
        number,
      ],
  ),
  // Across the public road.
  ...range(-42, 42, 9.3).map(
    (x, i) => [x, 38.6, 0.9 + (i % 2) * 0.15] as [number, number, number],
  ),
  // Left garden.
  [-43, 9, 1.15],
  [-40.5, -3, 1.0],
  [-43.5, -13, 1.2],
  [-39, -22, 1.0],
  [-29, 8.5, 1.0],
  [-27.5, -6, 1.1],
  [-25, -14, 0.95],
  [-29.5, -24, 1.05],
  [-23.5, 8, 0.9],
  [-17, -15.5, 1.0],
  [-15, -24, 1.1],
  // Right garden, behind the car park.
  [25, -15, 1.0],
  [31, -19, 1.15],
  [38, -15.5, 1.0],
  [44, -20, 1.1],
  [27.5, -23.5, 0.95],
];

const SHRUBS: [number, number, number][] = [
  ...range(-19, -6.5, 1.4).map(
    (x, i) => [x, 11.7, 0.75 + (i % 2) * 0.15] as [number, number, number],
  ),
  ...range(6.5, 19, 1.4).map(
    (x, i) => [x, 11.7, 0.75 + (i % 2) * 0.15] as [number, number, number],
  ),
  ...range(-9, 11, 2).map(
    (z, i) => [20.9, z, 0.8 + (i % 2) * 0.15] as [number, number, number],
  ),
  ...range(-44, -8, 3.6).map((x) => [x, 24.9, 0.7] as [number, number, number]),
  ...range(9, 44, 3.6).map((x) => [x, 24.9, 0.7] as [number, number, number]),
  [-37.6, 5.4, 1.0],
  [-30.3, 5.5, 0.9],
  [-37.7, -1.5, 0.9],
  [-30.4, -1.4, 1.0],
  [-32, -18, 0.9],
  [-36.5, -17.5, 1.0],
];

type Bed = [number, number, number, number];
const BEDS: Bed[] = [
  [-19, 9.4, -7, 10.8],
  [7.4, 9.4, 19, 10.8],
  [-31.5, -12, -27.5, -9.5],
  [-41.5, -8, -38, -4],
  [-18, -24.5, -13, -22.5],
  [33, -24, 38, -22],
];

const TREE_LIST: [number, number, number][] = [
  ...TREES,
  [SEAT.x, SEAT.z, 0.85],
];
const TRUNKS: Piece[] = TREE_LIST.map(([x, z, s]) => ({
  at: [x, 1.1 * s, z],
  scale: [s, s, s],
  color: "#5B4130",
}));
const CROWNS: Piece[] = TREE_LIST.flatMap(([x, z, s], i) => {
  const [leaf, other] = [
    LEAVES[i % LEAVES.length],
    LEAVES[(i + 1) % LEAVES.length],
  ];
  const ball = (
    dx: number,
    y: number,
    dz: number,
    r: number,
    color: string,
  ): Piece => ({
    at: [x + dx * s, y * s, z + dz * s],
    scale: [r * s, r * s, r * s],
    color,
  });
  return [
    ball(0, 3.0, 0, 1.45, leaf),
    ball(0.5, 3.9, 0.2, 1.0, other),
    ball(-0.6, 3.5, -0.3, 0.9, leaf),
  ];
});
const TREE_SHADES: Piece[] = TREE_LIST.map(([x, z, s]) => ({
  at: [x + 0.3, 0.075, z + 0.2],
  scale: [1.7 * s, 1, 1.7 * s],
  color: "#000000",
}));
const SHRUB_ITEMS: Piece[] = SHRUBS.map(([x, z, s], i) => ({
  at: [x, 0.32 * s, z],
  scale: [0.5 * s, 0.4 * s, 0.5 * s],
  color: LEAVES[i % LEAVES.length],
}));
const FLOWER_ITEMS: Piece[] = BEDS.flatMap(([x0, z0, x1, z1], seed) => {
  const [w, d] = [x1 - x0, z1 - z0];
  const [nx, nz] = [
    Math.max(1, Math.round(w / 0.55)),
    Math.max(1, Math.round(d / 0.55)),
  ];
  const list: Piece[] = [];
  for (let i = 0; i < nx; i++)
    for (let k = 0; k < nz; k++) {
      const jitter =
        Math.sin((i + 1) * 12.9898 + (k + 1) * 78.233 + seed) * 0.12;
      list.push({
        at: [
          x0 + ((i + 0.5) * w) / nx + jitter,
          0.4,
          z0 + ((k + 0.5) * d) / nz - jitter,
        ],
        scale: [0.17, 0.17, 0.17],
        color: FLOWERS[(i * 3 + k * 2 + seed) % FLOWERS.length],
      });
    }
  return list;
});

const BAYS = Math.floor((PARK.x1 - PARK.x0 - 1) / PARK.bay);
const bayX = (i: number) => PARK.x0 + 0.5 + PARK.bay * (i + 0.5);
/** Parked cars: [row, bay, nose to the front (1) or to the back (-1)]. */
const PARKED: ["back" | "front", number, 1 | -1][] = [
  ["back", 0, 1],
  ["back", 1, 1],
  ["back", 3, -1],
  ["back", 6, 1],
  ["front", 2, -1],
  ["front", 4, 1],
  ["front", 5, -1],
  ["front", 7, 1],
];

const OFFICE = {
  shirts: ["#E8EEF5", "#BFD4EA", "#1F3A5F", "#8FA3B8", "#F3E9DC", "#3F5E7A"],
  trousers: ["#1E2A38", "#2B3640", "#3A3F4B"],
  hair: ["#1B1B1F", "#3A2A1E", "#5A4632"],
  skin: ["#E8BE9C", "#C99A76", "#A9744F"],
};
const PEOPLE: Pick<
  FigureProps,
  "activity" | "path" | "at" | "face" | "speed" | "side"
>[] = [
  {
    activity: "walk",
    path: [
      [-38, 27],
      [-6.5, 27],
    ],
    speed: 0.85,
    side: 0.3,
  },
  {
    activity: "walk",
    path: [
      [40, 27],
      [12, 27],
    ],
    speed: 0.75,
    side: 0.3,
  },
  {
    activity: "walk",
    path: [
      [5.6, 25.4],
      [5.6, 19.3],
    ],
    speed: 0.8,
    side: 0.25,
  },
  {
    activity: "walk",
    path: [
      [-21, 2],
      [-30, 2],
    ],
    speed: 0.6,
    side: 0.3,
  },
  {
    activity: "walk",
    path: [
      [-34, -19],
      [-34, -3],
    ],
    speed: 0.7,
    side: 0.3,
  },
  {
    activity: "walk",
    path: [
      [26, 9.5],
      [19, 9.5],
      [6, 10],
    ],
    speed: 0.8,
    side: 0.25,
  },
  { activity: "talk", at: [-3.2, 10.9], face: 1.4 },
  { activity: "stand", at: [-2.2, 11.1], face: -1.6 },
  { activity: "stand", at: [0, 25.05], face: 0 },
  { activity: "talk", at: [-36.2, 4.6], face: 2.3 },
  { activity: "tablet", at: [-35.2, 5.4], face: -1.2 },
  { activity: "stand", at: [34.3, -0.8], face: 0.4 },
];

export function Campus({ y, show }: { y: number; show: boolean }) {
  const roadMid = (ROAD.z0 + ROAD.z1) / 2;
  const innerMid = (INNER.z0 + INNER.z1) / 2;
  const shapes = useMemo(() => {
    const disc = new THREE.CircleGeometry(1, 20);
    disc.rotateX(-Math.PI / 2);
    return {
      trunk: new THREE.CylinderGeometry(0.14, 0.2, 2.2, 7),
      ball: new THREE.IcosahedronGeometry(1, 1),
      petal: new THREE.IcosahedronGeometry(1, 0),
      disc,
    };
  }, []);
  return (
    <group position-y={y}>
      <Fade show={show}>
        {/* The still parts are drawn merged; what moves or carries a picture is marked to be kept as it is. */}
        <Merged>
          {/* Open land out to the horizon, under the grid of the page. */}
          <mesh position-y={-0.2} rotation-x={-Math.PI / 2} raycast={noRaycast}>
            <circleGeometry args={[520, 48]} />
            <meshBasicMaterial color={LAND_COLOUR} toneMapped={false} />
          </mesh>
          {/* Ground: lawn of the plot, the verge across the road. */}
          <Area
            box={[-PLOT.x - 4, PLOT.back - 4, PLOT.x + 4, 41]}
            level={0}
            color={GRASS}
          />
          <Area
            box={[
              -PLOT.x + 0.4,
              PLOT.back + 0.4,
              PLOT.x - 0.4,
              PLOT.front - 0.2,
            ]}
            level={0.015}
            color={LAWN}
          />

          {/* Public road with its two footpaths, centre line, edge lines and a crossing. */}
          <Area
            box={[-PLOT.x - 4, ROAD.z0, PLOT.x + 4, ROAD.z1]}
            color={ASPHALT}
          />
          <Box
            at={[0, 0.06, ROAD.z0 - 1]}
            size={[2 * PLOT.x + 8, 0.12, 2]}
            color={FOOTPATH}
          />
          <Box
            at={[0, 0.06, ROAD.z1 + 1]}
            size={[2 * PLOT.x + 8, 0.12, 2]}
            color={FOOTPATH}
          />
          <Bars
            from={[-PLOT.x - 2, roadMid]}
            step={[4, 0]}
            count={26}
            size={[2.2, 0.14]}
          />
          <Bars
            from={[0, ROAD.z0 + 0.3]}
            step={[0, ROAD.z1 - ROAD.z0 - 0.6]}
            count={2}
            size={[2 * PLOT.x + 8, 0.1]}
          />
          <Area
            box={[9, ROAD.z0 + 0.1, 12.2, ROAD.z1 - 0.1]}
            level={0.08}
            color={ASPHALT}
          />
          <Bars
            from={[10.6, ROAD.z0 + 0.6]}
            step={[0, 0.83]}
            count={8}
            size={[3, 0.42]}
          />
          {/* Dropped kerbs where the driveway meets the road. */}
          <Area
            box={[-DRIVE, ROAD.z0 - 2.1, DRIVE, ROAD.z0 + 0.05]}
            level={0.13}
            color={ASPHALT}
          />

          {/* Boundary wall with pillars, open at the gate. */}
          {(
            [
              [
                [-PLOT.x, PLOT.front],
                [-5.2, PLOT.front],
              ],
              [
                [6.6, PLOT.front],
                [PLOT.x, PLOT.front],
              ],
              [
                [-PLOT.x, PLOT.back],
                [PLOT.x, PLOT.back],
              ],
              [
                [-PLOT.x, PLOT.back],
                [-PLOT.x, PLOT.front],
              ],
              [
                [PLOT.x, PLOT.back],
                [PLOT.x, PLOT.front],
              ],
            ] as [[number, number], [number, number]][]
          ).map(([a, b], i) => {
            const along = a[1] === b[1];
            const length = along ? b[0] - a[0] : b[1] - a[1];
            const pillars = Math.max(2, Math.round(length / 8) + 1);
            return (
              <group key={i}>
                <Box
                  at={[(a[0] + b[0]) / 2, 0.55, (a[1] + b[1]) / 2]}
                  size={along ? [length, 1.1, 0.3] : [0.3, 1.1, length]}
                  color={WALL}
                />
                {Array.from({ length: pillars }, (_, k) => {
                  const t = k / (pillars - 1);
                  return (
                    <Box
                      key={k}
                      at={[
                        a[0] + (b[0] - a[0]) * t,
                        0.72,
                        a[1] + (b[1] - a[1]) * t,
                      ]}
                      size={[0.5, 1.44, 0.5]}
                      color="#D3D9DE"
                    />
                  );
                })}
              </group>
            );
          })}

          {/* Gate: two-lane driveway, island with the security cabin, a boom barrier on each lane. */}
          <Area
            box={[-DRIVE, INNER.z1 - 0.1, DRIVE, ROAD.z0 - 2]}
            color={ASPHALT}
          />
          <Box at={[0, 0.09, 23.2]} size={[1.3, 0.18, 4.6]} color={KERB} />
          <Box at={[0, 1.25, 23.5]} size={[1.0, 2.1, 1.7]} color="#E4E8EC" />
          <Box at={[0, 1.5, 23.5]} size={[1.04, 0.7, 1.3]} color="#17303D" />
          <Box at={[0, 2.38, 23.5]} size={[1.5, 0.14, 2.2]} color={METAL} />
          {[-1, 1].map((side) => (
            <group key={side} position={[side * 0.55, 0, 21.4]}>
              <Box at={[0, 0.55, 0]} size={[0.24, 1.1, 0.24]} color={YELLOW} />
              <Boom side={side as 1 | -1} />
            </group>
          ))}
          <Box
            at={[-5.2, 1.0, PLOT.front]}
            size={[0.8, 2.0, 0.8]}
            color="#D3D9DE"
          />
          <Box
            at={[6.6, 1.0, PLOT.front]}
            size={[0.8, 2.0, 0.8]}
            color="#D3D9DE"
          />
          <Box
            at={[-5.2, 2.08, PLOT.front]}
            size={[0.3, 0.16, 0.3]}
            color="#FFF3C4"
            glow
          />
          <Box
            at={[6.6, 2.08, PLOT.front]}
            size={[0.3, 0.16, 0.3]}
            color="#FFF3C4"
            glow
          />
          <RoadArrow x={-2.4} z={25.6} />
          <RoadArrow x={2.4} z={25.6} turn={Math.PI} />
          <Bars
            from={[-DRIVE + 0.25, 19.3]}
            step={[0, 0]}
            count={1}
            size={[0.1, 1.4]}
          />
          <Bars
            from={[0, 19.6]}
            step={[0, 0]}
            count={1}
            size={[2 * DRIVE - 0.6, 0.3]}
          />
          <Board
            at={[-6.3, 2.2, 26.6]}
            size={[1.7, 0.6]}
            text="ENTRY"
            bg="#1E7B4B"
            post={1.8}
          />
          <Board
            at={[7.7, 2.2, 26.6]}
            size={[1.7, 0.6]}
            text="EXIT"
            bg="#B3261E"
            post={1.8}
          />

          {/* Inner road along the front of the building, with a crossing to the entrance. */}
          <Area
            box={[INNER.x0, INNER.z0, INNER.x1, INNER.z1]}
            color={ASPHALT}
          />
          <Bars
            from={[INNER.x0 + 2, innerMid]}
            step={[4, 0]}
            count={8}
            size={[2.2, 0.12]}
            color={YELLOW}
          />
          <Bars
            from={[12, innerMid]}
            step={[4, 0]}
            count={8}
            size={[2.2, 0.12]}
            color={YELLOW}
          />
          <Bars
            from={[5.6, INNER.z0 + 0.55]}
            step={[0, 0.82]}
            count={7}
            size={[2.6, 0.42]}
          />
          {/* Kerb of the inner road, open where the driveway joins it. */}
          <Box
            at={[(INNER.x0 - DRIVE) / 2, 0.07, INNER.z1 + 0.12]}
            size={[-DRIVE - INNER.x0, 0.14, 0.24]}
            color={KERB}
          />
          <Box
            at={[(INNER.x1 + DRIVE) / 2, 0.07, INNER.z1 + 0.12]}
            size={[INNER.x1 - DRIVE, 0.14, 0.24]}
            color={KERB}
          />
          {/* Footpath from the public footpath to the crossing, beside the driveway. */}
          <Box
            at={[5.6, 0.06, (INNER.z1 + ROAD.z0 - 2) / 2 + 0.2]}
            size={[1.8, 0.12, ROAD.z0 - 2 - INNER.z1 + 0.4]}
            color={FOOTPATH}
          />

          {/* Paved forecourt round the building, and the entrance: steps, canopy, planters, name board. */}
          <Area box={[-20, -10, 20, INNER.z0]} color={PAVING} />
          <Box at={[0, 0.08, 8.3]} size={[9.4, 0.16, 3.2]} color="#AAB3BA" />
          <Box at={[0, 0.2, 7.7]} size={[8.6, 0.16, 2.0]} color="#B7BFC6" />
          {[-4.3, 4.3].flatMap((x) =>
            [7.3, 10.6].map((z) => (
              <Box
                key={`${x},${z}`}
                at={[x, 1.65, z]}
                size={[0.22, 3.3, 0.22]}
                color={METAL}
              />
            )),
          )}
          <Box at={[0, 3.38, 8.95]} size={[9.6, 0.2, 4.2]} color="#DCE2E7" />
          <Box
            at={[0, 3.24, 8.95]}
            size={[9.2, 0.08, 3.8]}
            color="#FFF3C4"
            glow
          />
          <Board
            at={[0, 3.05, 11.02]}
            size={[3.4, 0.5]}
            text="MAIN ENTRANCE"
            bg="#12303B"
            fg="#DDF7F3"
          />
          {[-5.6, 5.6].map((x) => (
            <group key={x}>
              <Box at={[x, 0.35, 9.2]} size={[1.0, 0.7, 1.0]} color="#5E6871" />
              <Shrub x={x} z={9.2} s={1.1} tone={1} />
              <mesh position={[x, 1.0, 9.2]} raycast={noRaycast}>
                <icosahedronGeometry args={[0.5, 1]} />
                <meshStandardMaterial
                  color={LEAVES[1]}
                  roughness={1}
                  flatShading
                />
              </mesh>
            </group>
          ))}
          <Bin x={-6.8} z={10.9} />
          <Bin x={8.2} z={19.4} />

          {/* Car park: two rows of bays, an aisle between them, and parked cars. */}
          <Area box={[PARK.x0, PARK.z0, PARK.x1, PARK.z1]} color={ASPHALT} />
          {[PARK.rowBack, PARK.rowFront].map(([z0, z1]) => (
            <Bars
              key={z0}
              from={[PARK.x0 + 0.5, (z0 + z1) / 2]}
              step={[PARK.bay, 0]}
              count={BAYS + 1}
              size={[0.1, z1 - z0]}
            />
          ))}
          <Bars
            from={[(PARK.x0 + PARK.x1) / 2, PARK.rowBack[0] + 0.05]}
            step={[0, 0]}
            count={1}
            size={[BAYS * PARK.bay, 0.1]}
          />
          <RoadArrow x={PARK.x1 - 3} z={9.6} />
          <RoadArrow x={PARK.x0 + 3} z={-1.8} turn={-Math.PI / 2} />
          {PARKED.map(([row, bay, nose], i) => {
            const [z0, z1] = row === "back" ? PARK.rowBack : PARK.rowFront;
            return (
              <Car
                key={i}
                x={bayX(bay)}
                z={(z0 + z1) / 2 + 0.1}
                turn={nose === 1 ? -Math.PI / 2 : Math.PI / 2}
                color={CAR_COLOURS[i % CAR_COLOURS.length]}
              />
            );
          })}
          <Board
            at={[PARK.x0 - 0.6, 2.4, 11.4]}
            size={[0.9, 0.9]}
            text="P"
            bg="#1D4E89"
            post={1.95}
            turn={0.5}
          />

          {/* Gardens: paths, a seating circle with benches, flower beds, shrubs and trees. */}
          <Box
            at={[-27.3, 0.05, SEAT.z]}
            size={[14.6, 0.1, 1.7]}
            color={FOOTPATH}
          />
          <Box
            at={[SEAT.x, 0.05, -3.8]}
            size={[1.7, 0.1, 32.4]}
            color={FOOTPATH}
          />
          <Box at={[-22, 0.05, -20]} size={[25.7, 0.1, 1.7]} color={FOOTPATH} />
          <Box at={[-10, 0.05, -15]} size={[1.7, 0.1, 10]} color={FOOTPATH} />
          <mesh position={[SEAT.x, 0.06, SEAT.z]} raycast={noRaycast}>
            <cylinderGeometry args={[4.2, 4.2, 0.12, 36]} />
            <meshStandardMaterial color={PAVING} roughness={0.95} />
          </mesh>
          <mesh position={[SEAT.x, 0.2, SEAT.z]} raycast={noRaycast}>
            <cylinderGeometry args={[1.25, 1.35, 0.4, 24]} />
            <meshStandardMaterial color={KERB} />
          </mesh>
          {[0, 1, 2, 3].map((i) => {
            const a = Math.PI / 4 + (i * Math.PI) / 2;
            return (
              <Bench
                key={i}
                x={SEAT.x + Math.sin(a) * 3.2}
                z={SEAT.z + Math.cos(a) * 3.2}
                turn={a + Math.PI}
              />
            );
          })}
          <Bin x={SEAT.x - 4.4} z={SEAT.z + 1.2} />
          <Bench x={-22} z={-18.6} />
          <Bench x={-35.4} z={-12} turn={Math.PI / 2} />
          <Bench x={30} z={-13.2} />
          <Bin x={-20.6} z={-18.7} />
          {BEDS.map((bed) => (
            <FlowerBed key={bed.join()} box={bed} />
          ))}
          {[
            [-24, 3.3],
            [-29, 0.7],
            [-32.7, -8],
            [-35.3, -15],
            [-28, -18.7],
            [-16, -21.3],
            [-8.7, -14],
          ].map(([x, z]) => (
            <Bollard key={`${x},${z}`} x={x} z={z} />
          ))}
          {/* All trunks, crowns, shrubs, flowers and tree shades: one drawing each. */}
          <Pieces geometry={shapes.trunk} items={TRUNKS} kind="solid" />
          <Pieces geometry={shapes.ball} items={CROWNS} />
          <Pieces geometry={shapes.ball} items={SHRUB_ITEMS} />
          <Pieces geometry={shapes.petal} items={FLOWER_ITEMS} />
          <Pieces geometry={shapes.disc} items={TREE_SHADES} kind="shade" />

          {/* Street lights: public road, inner road and car park. */}
          {range(-40, 40, 16).map((x) => (
            <StreetLight key={x} x={x} z={ROAD.z0 - 0.5} />
          ))}
          {[-30, -16, 14, 28].map((x) => (
            <StreetLight key={x} x={x} z={INNER.z1 + 0.7} turn={Math.PI} />
          ))}
          <StreetLight x={PARK.x1 + 0.6} z={-1.8} turn={-Math.PI / 2} />
          <StreetLight x={PARK.x0 + 0.2} z={-7.5} turn={Math.PI / 2} />

          {/* People on the footpaths, at the entrance, in the garden and in the car park. */}
          <group userData={{ keep: true }}>
            {PEOPLE.map((p, i) => (
              <Figure
                key={i}
                {...p}
                y={0.1}
                offset={i * 4.3}
                scale={1.25}
                shirt={OFFICE.shirts[i % OFFICE.shirts.length]}
                trousers={OFFICE.trousers[i % OFFICE.trousers.length]}
                hair={OFFICE.hair[i % OFFICE.hair.length]}
                skin={OFFICE.skin[(i * 2) % OFFICE.skin.length]}
              />
            ))}
          </group>
        </Merged>
        {/* Moving vehicles, clouds and birds. */}
        <CampusLife show={show} />
      </Fade>
    </group>
  );
}
