"use client";

import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Figure, type FigureProps } from "./figures";
import { FLOOR } from "./model";
import { nightWarm } from "./nightLight";
import { noRaycast, Tag } from "./tags";

/** Height from one floor to the next, and where each floor's slab top is (Floor 5 is at 0). */
export const FLOOR_GAP = 3;
const HOME_FLOORS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
/** No level of the building: what a built-in floor is in a building that has none. */
const NO_FLOOR = -99;
/**
 * The building that is drawn. Gurgaon's (the first one) has nine levels: the reception on the 1st,
 * the 4th floor's layout and the live 5th floor. Another location's building has its own levels
 * and added floors only: no reception, no 4th and no 5th floor. The page sets the building before
 * anything of it is drawn (setBuilding); these are read at drawing time, never kept.
 */
export let FLOORS = HOME_FLOORS;
export let LIVE_FLOOR = 5;
/** The 4th floor: its BMS layout is drawn, with no values until its devices are mapped. */
export let LAYOUT_FLOOR = 4;
/** `levels` null: Gurgaon's building, with `homeStoreys` levels (nine unless the master user changed it). Otherwise the levels of another location's building. */
export const setBuilding = (levels: number[] | null, homeStoreys = HOME_FLOORS.length) => {
  FLOORS = levels ?? (homeStoreys === HOME_FLOORS.length ? HOME_FLOORS : Array.from({ length: homeStoreys }, (_, i) => i + 1));
  LIVE_FLOOR = levels ? NO_FLOOR : 5;
  LAYOUT_FLOOR = levels ? NO_FLOOR : 4;
  RECEPTION_FLOOR = levels ? NO_FLOOR : 1;
};
/** True for a level of the building that is drawn. */
export const isLevel = (n: number) => FLOORS.includes(n);
/**
 * The floors added from the main dashboard (the + button), by their level in the building. The page
 * sets them from the saved list of floors before the scene is drawn; an added floor is then a floor
 * with a BMS view, drawn and lit as the 4th floor is. The building itself is not changed.
 */
let addedLevels: number[] = [];
export const setAddedLevels = (levels: number[]) => {
  addedLevels = levels.filter((n) => FLOORS.includes(n) && n !== LIVE_FLOOR && n !== LAYOUT_FLOOR && n !== RECEPTION_FLOOR);
};
/**
 * The levels of the floors whose dashboard was deleted on the main dashboard (Delete Dashboard).
 * Such a floor stays in the building, with no BMS view until a new dashboard is created for it.
 */
let noDashboardLevels: number[] = [];
export const setNoDashboardLevels = (levels: number[]) => {
  noDashboardLevels = levels;
};
export const hasNoDashboard = (n: number | null) => n !== null && noDashboardLevels.includes(n);
/** A floor whose BMS view is drawn from its saved layout: the 4th floor and every added floor. */
export const isLayoutFloor = (n: number | null) => !hasNoDashboard(n) && (n === LAYOUT_FLOOR || (n !== null && addedLevels.includes(n)));
/** A floor with a BMS view: the live 5th floor, the 4th floor's layout and the added floors. */
export const isMonitored = (n: number | null) => !hasNoDashboard(n) && (n === LIVE_FLOOR || isLayoutFloor(n));
/** The ground floor: reception, visitor lounge and security desk (Reception.tsx). */
export let RECEPTION_FLOOR = 1;
/** Level 5 is at height 0 in every building, so the ground is under level 1 in each. */
export const floorY = (n: number) => (n - 5) * FLOOR_GAP;

const W = FLOOR.width + 0.5;
const D = FLOOR.depth + 0.5;
const SHELL_HEIGHT = FLOOR_GAP - 0.5;
const LIVE_EMISSIVE = "#0E6B66";
const WARM_GLASS = new THREE.Color("#FFE2AE");
const WARM_EMISSIVE = new THREE.Color("#9C7636");

/**
 * One floor of the building overview: a glass storey on its slab. It is drawn while the whole
 * building is shown and fades away when a floor is opened. A click opens the floor.
 */
export function FloorShell({ n, open, onOpen, locked, inert }: { n: number; open: number | null; onOpen: (n: number) => void; locked?: boolean; inert?: boolean }) {
  const group = useRef<THREE.Group>(null);
  const shown = useRef(1);
  const glassRef = useRef<THREE.MeshStandardMaterial>(null);
  const [hover, setHover] = useState(false);
  const overview = open === null;
  const box = useMemo(() => new THREE.BoxGeometry(W, SHELL_HEIGHT, D), []);
  const edges = useMemo(() => new THREE.EdgesGeometry(box), [box]);
  // Vertical fins of the facade, all round the floor.
  const fins = useMemo(() => {
    const points: number[] = [];
    const [hw, hd, hh] = [W / 2 + 0.02, D / 2 + 0.02, SHELL_HEIGHT / 2];
    for (let x = -hw; x <= hw + 0.001; x += 0.85) points.push(x, -hh, hd, x, hh, hd, x, -hh, -hd, x, hh, -hd);
    for (let z = -hd; z <= hd + 0.001; z += 0.85) points.push(hw, -hh, z, hw, hh, z, -hw, -hh, z, -hw, hh, z);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    return g;
  }, []);

  // The 4th and the 5th floor are the two floors at work: the same glass, edges and light inside.
  const live = isMonitored(n);
  const glass = hover && overview ? "#5EF2E4" : live ? "#2BB8B0" : "#1B6B70";
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    // Fade out over about a second when a floor is opened, and back in for the overview.
    shown.current += ((overview ? 1 : 0) - shown.current) * (1 - Math.exp(-dt * 3));
    const m = shown.current;
    g.visible = m > 0.02;
    g.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (material && !Array.isArray(material)) material.opacity = (material.userData.base ?? 1) * m;
    });
    // In the evening and at night the glass of the working floor takes the colour of the warm light inside it.
    const pane = glassRef.current;
    if (pane && live) {
      const w = nightWarm();
      pane.color.set(glass).lerp(WARM_GLASS, w * 0.8);
      pane.emissive.set(LIVE_EMISSIVE).lerp(WARM_EMISSIVE, w);
    }
  });

  // `inert`: the user is walking in the lobby; the building is only looked at.
  const pick = overview && !inert
    ? {
        onClick: (e: ThreeEvent<MouseEvent>) => {
          if (e.delta > 5) return;
          e.stopPropagation();
          onOpen(n);
        },
        onPointerOver: (e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          setHover(true);
          document.body.style.cursor = "pointer";
        },
        onPointerOut: () => {
          setHover(false);
          document.body.style.cursor = "";
        },
      }
    : { raycast: noRaycast };
  return (
    <group ref={group} position-y={floorY(n)}>
      <mesh position-y={-0.26} raycast={noRaycast}>
        <boxGeometry args={[W + 0.3, 0.5, D + 0.3]} />
        <meshStandardMaterial color="#0E3A44" transparent userData={{ base: 1 }} />
      </mesh>
      <mesh geometry={box} position-y={SHELL_HEIGHT / 2} {...pick}>
        <meshStandardMaterial ref={glassRef} color={glass} transparent depthWrite={false} userData={{ base: hover && overview ? 0.75 : live ? 0.62 : 0.5 }} emissive={live ? LIVE_EMISSIVE : "#000"} />
      </mesh>
      <lineSegments geometry={edges} position-y={SHELL_HEIGHT / 2} raycast={noRaycast}>
        <lineBasicMaterial color={live ? "#C8FFFA" : "#7FE3DC"} transparent userData={{ base: 1 }} />
      </lineSegments>
      <lineSegments geometry={fins} position-y={SHELL_HEIGHT / 2} raycast={noRaycast}>
        <lineBasicMaterial color="#8FF0E6" transparent userData={{ base: 0.35 }} />
      </lineSegments>
      {overview && !inert ? (
        <group position={[-W / 2 - 2.6, SHELL_HEIGHT / 2, D / 2]}>
          <Tag y={0} title={`Floor ${n}`} lines={[locked ? "Restricted" : live ? "Live BMS monitoring" : n === RECEPTION_FLOOR ? "Reception" : hasNoDashboard(n) ? "No dashboard" : "Under development"]} color={hover ? "#5EF2E4" : live ? "#2BB8B0" : "#7598A0"} strong={hover} />
        </group>
      ) : null}
    </group>
  );
}

const CONCRETE = "#7C838A";
const BRICK = "#B5674B";
const STEEL = "#9AA7B1";
const HELMETS = ["#FACC15", "#F8FAFC", "#F97316", "#3B82F6"];
const VESTS = ["#F97316", "#C8F03C"];

function Pipe({ from, to, radius = 0.035, color = STEEL }: { from: [number, number, number]; to: [number, number, number]; radius?: number; color?: string }) {
  const { position, quaternion, length } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const dir = b.clone().sub(a);
    return { position: a.clone().add(b).multiplyScalar(0.5), quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()), length: dir.length() };
  }, [from, to]);
  return (
    <mesh position={position} quaternion={quaternion} raycast={noRaycast}>
      <cylinderGeometry args={[radius, radius, length, 8]} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

function Block({ at, size, color }: { at: [number, number, number]; size: [number, number, number]; color: string }) {
  return (
    <mesh position={at} raycast={noRaycast}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

/**
 * A floor under development: bare slab, columns, part-built walls, scaffolding, ladders, stored
 * materials and a crew at work. Decoration only: nothing here reads or changes any data.
 * The walking lanes (z = 2.6, 0.8 and -1.4) are kept clear of columns, walls and materials.
 */
export function ConstructionFloor({ n }: { n: number }) {
  // Odd and even floors are mirror images, so two neighbouring floors do not look the same.
  const mirror = n % 2 ? 1 : -1;
  const hw = FLOOR.width / 2;
  const hd = FLOOR.depth / 2;
  const columns = [-12, -6, 0, 6, 12].flatMap((x) => [-4.2, 4.2].map((z) => [x, z] as const));
  // Part-built back wall: runs of blocks of different heights, with gaps for windows.
  const wall = [
    [-14, 1.9, 3.2], [-10.4, 1.2, 3.4], [-6.6, 0.6, 3.6], [-2.6, 1.6, 3.8], [1.6, 1.0, 3.2], [5.4, 1.9, 3.6], [9.4, 0.7, 3.2], [13, 1.4, 3.2],
  ] as const;
  const crew: FigureProps[] = [
    { activity: "carry", path: [[-13, 0.8], [-1.2, 0.8]], speed: 0.8, offset: 0.5 },
    { activity: "walk", path: [[1.2, 0.8], [13, 0.8]], speed: 0.9, offset: 3 },
    { activity: "inspect", path: [[-9, -1.4], [9, -1.4]], speed: 0.45, offset: 1.7 },
    { activity: "carry", path: [[10.5, 2.6], [-10.5, 2.6]], speed: 0.7, offset: 6 },
    { activity: "walk", path: [[-13.5, 2.6], [-11.6, 2.6], [-11.6, -1.4], [-10, -1.4]], speed: 0.7, offset: 2 },
    { activity: "hammer", at: [2.2, -5.25], face: Math.PI },
    { activity: "hammer", at: [9.6, -5.25], face: Math.PI, offset: 1.3 },
    { activity: "reach", at: [-7.8, -5.2], y: 1.12, face: Math.PI },
    { activity: "reach", at: [-6.2, -5.2], y: 1.12, face: Math.PI, offset: 0.9 },
    { activity: "reach", at: [4.1, -3.05], y: 0.82, face: Math.PI / 2, offset: 0.4 },
    { activity: "kneel", at: [-3.2, 4.1], face: -Math.PI / 2 },
    { activity: "pull", at: [-1.2, 4.9], face: -Math.PI / 2, offset: 0.6 },
    { activity: "drill", at: [6.75, -4.2], face: -Math.PI / 2 },
  ].map((f, i) => ({ ...f, shirt: "#3B4A57", ppe: { helmet: HELMETS[(i + n) % HELMETS.length], vest: VESTS[(i + n) % VESTS.length] }, scale: 0.78 }) as FigureProps);

  return (
    <group position-y={floorY(n)} scale-x={mirror}>
      {/* Bare slab, with a screed patch being laid. */}
      <Block at={[0, -0.26, 0]} size={[W, 0.5, D]} color="#5E656C" />
      <mesh rotation-x={-Math.PI / 2} raycast={noRaycast}>
        <planeGeometry args={[FLOOR.width, FLOOR.depth]} />
        <meshStandardMaterial color={CONCRETE} roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[-5.2, 0.012, 4.2]} raycast={noRaycast}>
        <planeGeometry args={[3.4, 2.2]} />
        <meshStandardMaterial color="#9AA1A8" />
      </mesh>

      {/* Columns, with starter bars showing at the top. */}
      {columns.map(([x, z]) => (
        <group key={`${x}/${z}`} position={[x, 0, z]}>
          <Block at={[0, 1.15, 0]} size={[0.45, 2.3, 0.45]} color="#A3A9AF" />
          {[-0.13, 0.13].flatMap((dx) => [-0.13, 0.13].map((dz) => <Pipe key={`${dx}/${dz}`} from={[dx, 2.3, dz]} to={[dx, 2.75, dz]} radius={0.018} color="#9A4B2B" />))}
        </group>
      ))}

      {/* Part-built block wall along the back, and a low one at each side. */}
      {wall.map(([x, h, w]) => (
        <Block key={x} at={[x, h / 2, -hd + 0.15]} size={[w, h, 0.25]} color={BRICK} />
      ))}
      <Block at={[-hw + 0.15, 0.45, -2.5]} size={[0.25, 0.9, 6]} color={BRICK} />
      <Block at={[hw - 0.15, 0.7, -3]} size={[0.25, 1.4, 5]} color={BRICK} />
      {/* Safety rail on the open front edge. */}
      {[0.5, 1.0].map((h) => (
        <Pipe key={h} from={[-hw, h, hd - 0.1]} to={[hw, h, hd - 0.1]} radius={0.03} color={h > 0.6 ? "#F97316" : "#F8FAFC"} />
      ))}
      {Array.from({ length: 11 }, (_, i) => -hw + (i * FLOOR.width) / 10).map((x) => (
        <Pipe key={x} from={[x, 0, hd - 0.1]} to={[x, 1.05, hd - 0.1]} radius={0.03} color="#F97316" />
      ))}

      {/* Scaffold against the back wall, with a working platform. */}
      <group position={[-7, 0, -5.2]}>
        {[-1.8, 0, 1.8].flatMap((x) => [-0.45, 0.45].map((z) => <Pipe key={`${x}/${z}`} from={[x, 0, z]} to={[x, 2.4, z]} />))}
        {[1.05, 2.1].flatMap((h) => [-0.45, 0.45].map((z) => <Pipe key={`${h}/${z}`} from={[-1.8, h, z]} to={[1.8, h, z]} />))}
        {[-1.8, 0, 1.8].map((x) => <Pipe key={x} from={[x, 1.05, -0.45]} to={[x, 1.05, 0.45]} />)}
        <Pipe from={[-1.8, 0, 0.45]} to={[0, 1.05, 0.45]} />
        <Pipe from={[0, 0, 0.45]} to={[1.8, 1.05, 0.45]} />
        <Block at={[0, 1.09, 0]} size={[3.6, 0.06, 0.8]} color="#B98A4E" />
      </group>

      {/* Step ladder under the cable tray. */}
      <group position={[4.1, 0, -3.05]}>
        <Pipe from={[-0.3, 0, -0.25]} to={[-0.05, 1.15, 0]} radius={0.025} color="#FACC15" />
        <Pipe from={[-0.3, 0, 0.25]} to={[-0.05, 1.15, 0]} radius={0.025} color="#FACC15" />
        <Pipe from={[0.3, 0, -0.25]} to={[0.05, 1.15, 0]} radius={0.025} color="#FACC15" />
        <Pipe from={[0.3, 0, 0.25]} to={[0.05, 1.15, 0]} radius={0.025} color="#FACC15" />
        <Block at={[0, 0.8, 0]} size={[0.36, 0.04, 0.4]} color="#FACC15" />
      </group>
      {/* A second ladder leaning on the wall. */}
      <Pipe from={[12.3, 0, -4.7]} to={[12.3, 1.9, -5.7]} radius={0.025} color="#FACC15" />
      <Pipe from={[12.8, 0, -4.7]} to={[12.8, 1.9, -5.7]} radius={0.025} color="#FACC15" />

      {/* Cable tray under the ceiling, on hangers, with a cable being pulled from the drum. */}
      <Block at={[1.5, 2.35, -3.05]} size={[14, 0.05, 0.35]} color="#C9CED3" />
      {[-5, -1.5, 2, 5.5, 8].map((x) => (
        <Pipe key={x} from={[x, 2.35, -3.05]} to={[x, 2.75, -3.05]} radius={0.015} />
      ))}
      <group position={[-1.2, 0.45, 5.55]} rotation-x={Math.PI / 2}>
        <mesh raycast={noRaycast}>
          <cylinderGeometry args={[0.45, 0.45, 0.5, 18]} />
          <meshStandardMaterial color="#8B5E34" />
        </mesh>
        <mesh raycast={noRaycast}>
          <cylinderGeometry args={[0.3, 0.3, 0.52, 18]} />
          <meshStandardMaterial color="#111827" />
        </mesh>
      </group>

      {/* Stored materials at the front: block pallets, cement bags, pipes, boards. */}
      {[8.6, 10.2].map((x) => (
        <group key={x} position={[x, 0, 5.1]}>
          <Block at={[0, 0.06, 0]} size={[1.2, 0.12, 1]} color="#B98A4E" />
          <Block at={[0, 0.42, 0]} size={[1.1, 0.6, 0.9]} color={BRICK} />
        </group>
      ))}
      {[0, 1, 2].map((i) => (
        <Block key={i} at={[12.4, 0.09 + i * 0.17, 5.1]} size={[0.9, 0.16, 0.55]} color="#D8CFC0" />
      ))}
      {[0, 1, 2, 3].map((i) => (
        <Pipe key={i} from={[-13.5, 0.07 + (i > 1 ? 0.13 : 0), 4.8 + (i % 2) * 0.15]} to={[-9.5, 0.07 + (i > 1 ? 0.13 : 0), 4.8 + (i % 2) * 0.15]} radius={0.065} color="#D9662B" />
      ))}
      <Block at={[4.4, 0.08, 5.2]} size={[2.6, 0.16, 0.9]} color="#C9A26B" />

      {/* Site lights. */}
      {[-10, 11].map((x) => (
        <group key={x} position={[x, 0, -1.5 + (x > 0 ? 5.2 : 0)]}>
          <Pipe from={[0, 0, 0]} to={[0, 1.7, 0]} radius={0.02} color="#27343D" />
          <mesh position={[0, 1.75, 0]} raycast={noRaycast}>
            <boxGeometry args={[0.45, 0.28, 0.08]} />
            <meshBasicMaterial color="#FFF3C4" toneMapped={false} />
          </mesh>
          <pointLight position={[0, 1.9, 0]} intensity={14} distance={11} color="#FFE2A8" />
        </group>
      ))}

      {crew.map((worker, i) => (
        <Figure key={i} {...worker} />
      ))}
    </group>
  );
}
