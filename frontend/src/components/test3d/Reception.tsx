"use client";

import { RECEPTION_FLOOR, floorY } from "./Building";
import { Figure, type FigureProps } from "./figures";
import { Merged } from "./Merged";
import { FLOOR } from "./model";
import { LightPools, LineLights, SpotRail, TreeBench, WallName } from "./ReceptionDecor";
import { noRaycast, Tag } from "./tags";

/**
 * Floor 1: the reception of the building. A reception desk with a receptionist at work, a visitor
 * waiting area, a security desk and a guard by the main entrance, and visitors coming in.
 *
 * It stands on the same slab as every other floor (the size of the floor plan) with the same
 * column grid, and the entrance is at the front centre, where the campus has its entrance canopy.
 * Decoration only: nothing here reads or changes any data, and nothing takes a click.
 * There is no drawing of this floor, so the arrangement is a general reception, not a survey.
 */

const W = FLOOR.width + 0.5;
const D = FLOOR.depth + 0.5;
export const HW = FLOOR.width / 2;
export const HD = FLOOR.depth / 2;
/** People here are the size of the people on the other building floors. */
export const PERSON = 0.78;
const SEAT = 0.24;
const DESK = 0.44;
export const WALL = 2.3;

type V3 = [number, number, number];

export function Box({ at, size, color, turn = 0 }: { at: V3; size: V3; color: string; turn?: number }) {
  return (
    <mesh position={at} rotation-y={turn} raycast={noRaycast}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

/** A lit surface: a screen, a light strip, a lamp. */
export function Glow({ at, size, color, turn = 0 }: { at: V3; size: V3; color: string; turn?: number }) {
  return (
    <mesh position={at} rotation-y={turn} raycast={noRaycast}>
      <boxGeometry args={size} />
      <meshBasicMaterial color={color} toneMapped={false} />
    </mesh>
  );
}

export function Drum({ at, radius, height, color, top }: { at: V3; radius: number; height: number; color: string; top?: number }) {
  return (
    <mesh position={at} raycast={noRaycast}>
      <cylinderGeometry args={[top ?? radius, radius, height, 18]} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

/** A computer on a desk: monitor on its stand, keyboard and mouse. `turn` 0: the screen faces -z (towards a person sitting behind it). */
export function Computer({ at, turn = 0, wide }: { at: V3; turn?: number; wide?: boolean }) {
  const w = wide ? 0.62 : 0.42;
  return (
    <group position={at} rotation-y={turn}>
      <Box at={[0, 0.01, 0]} size={[0.16, 0.02, 0.12]} color="#20262C" />
      <Box at={[0, 0.07, 0]} size={[0.03, 0.12, 0.03]} color="#20262C" />
      <Box at={[0, 0.24, 0]} size={[w, 0.27, 0.025]} color="#15191D" />
      <Glow at={[0, 0.24, -0.014]} size={[w - 0.04, 0.23, 0.004]} color="#9FD8F5" />
      <Box at={[0, 0.012, -0.2]} size={[0.3, 0.014, 0.1]} color="#2A3138" />
      <Box at={[0.22, 0.012, -0.2]} size={[0.05, 0.02, 0.08]} color="#2A3138" />
    </group>
  );
}

/** An office chair: seat, back and a centre post. The back is on the -z side at turn 0. */
export function Chair({ at, turn = 0, color = "#27323C" }: { at: [number, number]; turn?: number; color?: string }) {
  return (
    <group position={[at[0], 0, at[1]]} rotation-y={turn}>
      <Drum at={[0, 0.02, 0]} radius={0.17} height={0.03} color="#1B2228" />
      <Drum at={[0, SEAT / 2, 0]} radius={0.025} height={SEAT} color="#1B2228" />
      <Box at={[0, SEAT, 0]} size={[0.34, 0.05, 0.34]} color={color} />
      <Box at={[0, SEAT + 0.22, -0.17]} size={[0.32, 0.38, 0.05]} color={color} />
    </group>
  );
}

/** A sofa or couch of the given width. Its back is on the -z side at turn 0. */
function Sofa({ at, width, turn = 0, color }: { at: [number, number]; width: number; turn?: number; color: string }) {
  const seats = Math.max(1, Math.round(width / 0.55));
  return (
    <group position={[at[0], 0, at[1]]} rotation-y={turn}>
      <Box at={[0, 0.09, 0]} size={[width, 0.14, 0.62]} color="#2B2F36" />
      <Box at={[0, 0.34, -0.25]} size={[width, 0.42, 0.14]} color={color} />
      {[-1, 1].map((s) => (
        <Box key={s} at={[(s * (width - 0.12)) / 2, 0.27, 0.02]} size={[0.12, 0.26, 0.6]} color={color} />
      ))}
      {Array.from({ length: seats }, (_, i) => {
        const w = (width - 0.28) / seats;
        return <Box key={i} at={[-(width - 0.28) / 2 + w * (i + 0.5), 0.2, 0.05]} size={[w - 0.02, 0.09, 0.46]} color={color} />;
      })}
    </group>
  );
}

/** A plant in a pot. */
export function Plant({ at, tall }: { at: [number, number]; tall?: boolean }) {
  const h = tall ? 0.95 : 0.55;
  return (
    <group position={[at[0], 0, at[1]]}>
      <Drum at={[0, 0.16, 0]} radius={0.15} top={0.2} height={0.32} color="#E7E2D8" />
      <Drum at={[0, 0.32 + h * 0.2, 0]} radius={0.02} height={h * 0.4} color="#5B4630" />
      <mesh position={[0, 0.32 + h * 0.55, 0]} scale={[1, tall ? 1.5 : 1.1, 1]} raycast={noRaycast}>
        <icosahedronGeometry args={[0.27, 1]} />
        <meshStandardMaterial color="#2F8F5B" flatShading />
      </mesh>
      <mesh position={[0.1, 0.32 + h * 0.85, 0.06]} raycast={noRaycast}>
        <icosahedronGeometry args={[0.18, 1]} />
        <meshStandardMaterial color="#3FA76C" flatShading />
      </mesh>
    </group>
  );
}

/** A lamp hanging over a place, on its cord. */
function Pendant({ at }: { at: [number, number] }) {
  return (
    <group position={[at[0], 0, at[1]]}>
      <Box at={[0, WALL - 0.25, 0]} size={[0.012, 0.5, 0.012]} color="#20262C" />
      <Drum at={[0, WALL - 0.55, 0]} radius={0.2} top={0.08} height={0.14} color="#20262C" />
      <Glow at={[0, WALL - 0.63, 0]} size={[0.22, 0.02, 0.22]} color="#FFE9B8" />
    </group>
  );
}

const SHIRTS = ["#E8EEF5", "#BFD4EA", "#1F3A5F", "#8FA3B8", "#F3E9DC", "#3F5E7A", "#5B6B8C", "#A9C4B4"];
const TROUSERS = ["#1E2A38", "#2B3640", "#3A3F4B", "#22262B"];
const HAIR = ["#1B1B1F", "#3A2A1E", "#5A4632", "#2A2A30", "#151518"];
const SKINS = ["#E8BE9C", "#C99A76", "#A9744F", "#F0CDB0", "#8D5B3C"];
const UNIFORM = "#1E2B45";

/** Where the furniture stands (x to the right, z towards the entrance at the front). */
export const DESK_Z = -2.4;
const LOUNGE: [number, number] = [-9.4, 1.1];
const LOUNGE_2: [number, number] = [9.6, -2.6];
const SECURITY: [number, number] = [4.0, 3.5];
/** The round benches with a tree, clear of the walking lanes, and the spot lights with their pools of light on the floor. */
const BENCH: [number, number] = [8.4, 2.4];
const BENCH_2: [number, number] = [-4.4, -3.9];
const SPOT_X = [-9, -3, 3, 9];
const JOINT = 1.5;
const LEFT = Math.PI / 2;
const RIGHT = -Math.PI / 2;
const BACK = Math.PI;

/**
 * The people of the reception. Faces: 0 looks to the entrance (+z), BACK to the back wall,
 * LEFT to +x and RIGHT to -x. The walking lanes (x = 0.9 and x = -0.9 from the door, z = 2.3
 * to the lounges) are kept clear of columns and furniture.
 */
const PEOPLE: Partial<FigureProps>[] = [
  // Two receptionists at work behind the desk.
  { activity: "type", at: [-0.9, DESK_Z - 0.82], face: 0, shirt: "#1F3A5F", hair: "#1B1B1F" },
  { activity: "type", at: [0.9, DESK_Z - 0.82], face: 0, offset: 2.3, shirt: "#7A2E46", hair: "#3A2A1E" },
  // The security officer at the security desk, watching the screens, and the guard by the door.
  { activity: "type", at: [SECURITY[0] + 0.72, SECURITY[1]], face: RIGHT, offset: 1.1, shirt: UNIFORM, trousers: UNIFORM, cap: "#111827" },
  { activity: "stand", at: [-2.3, 5.2], face: 0.9, shirt: UNIFORM, trousers: UNIFORM, cap: "#111827" },
  // A visitor being helped at the desk.
  { activity: "talk", at: [-0.9, DESK_Z + 0.72], face: BACK, offset: 0.7 },
  // Visitors waiting in the lounge on the left.
  { activity: "sit", at: [LOUNGE[0] - 0.55, LOUNGE[1] - 1.22], face: 0, offset: 0.4 },
  { activity: "sit", at: [LOUNGE[0] + 0.6, LOUNGE[1] - 1.22], face: 0, offset: 3.1 },
  { activity: "sit", at: [LOUNGE[0] + 0.1, LOUNGE[1] + 1.22], face: BACK, offset: 1.9 },
  { activity: "sit", at: [LOUNGE[0] - 1.95, LOUNGE[1]], face: LEFT, offset: 5.2 },
  // Visitors waiting in the lounge on the right.
  { activity: "sit", at: [LOUNGE_2[0] - 0.5, LOUNGE_2[1] - 1.22], face: 0, offset: 2.6 },
  { activity: "sit", at: [LOUNGE_2[0] + 1.82, LOUNGE_2[1] + 0.3], face: RIGHT, offset: 4.4 },
  { activity: "sit", at: [11.2, 2.9], face: RIGHT, offset: 0.9 },
  // Visitors coming in: one to the reception desk, one to the lounge, one through the security check to the right lounge.
  { activity: "walk", path: [[0.9, 6.0], [0.9, DESK_Z + 0.85]], speed: 0.55, offset: 0 },
  { activity: "walk", path: [[-0.9, 6.05], [-0.9, 2.3], [-6.3, 2.3], [-6.3, 1.2]], speed: 0.5, offset: 5 },
  { activity: "walk", path: [[2.8, 6.0], [2.8, 1.2], [6.6, 1.2], [7.6, -1.2]], speed: 0.52, offset: 11 },
  // A member of staff with a tablet, between the desk and the lounge.
  { activity: "inspect", path: [[-2.9, -1.0], [-6.9, -1.0]], speed: 0.32, offset: 3 },
];

/** An opening in the back wall for a lift door: its centre, width and height. */
export interface WallOpening {
  x: number;
  width: number;
  height: number;
}

/** Floor 1 of the building: the reception, as it was. */
export function ReceptionFloor() {
  return (
    <group position-y={floorY(RECEPTION_FLOOR)}>
      <ReceptionRoom />
    </group>
  );
}

/**
 * The reception room itself, on the floor it is put on. Floor 1 uses it as it is. The ground-floor
 * lobby of the sign-in journey uses the same room with a door opening for the lift (`opening`),
 * without the floor tags, and without the people named in `skip` (their index in PEOPLE).
 */
export function ReceptionRoom({ opening, skip, tags = true }: { opening?: WallOpening; skip?: number[]; tags?: boolean }) {
  const columns = [-12, -6, 0, 6, 12].flatMap((x) => [-4.2, 4.2].map((z) => [x, z] as const));
  const people = PEOPLE.map((p, i) => ({ shirt: SHIRTS[i % SHIRTS.length], trousers: TROUSERS[i % TROUSERS.length], hair: HAIR[(i * 3) % HAIR.length], skin: SKINS[(i * 2) % SKINS.length], scale: PERSON, ...p }) as FigureProps);

  return (
    <group>
      <Merged>
        {/* The slab of the floor, and a polished stone floor on it. */}
        <Box at={[0, -0.26, 0]} size={[W, 0.5, D]} color="#5E656C" />
        <Box at={[0, 0.004, 0]} size={[FLOOR.width, 0.008, FLOOR.depth]} color="#B7AEA1" />
        {/* The joints of the stone tiles. */}
        {Array.from({ length: Math.floor(HW / JOINT) * 2 + 1 }, (_, i) => (i - Math.floor(HW / JOINT)) * JOINT).map((x) => (
          <Box key={`jx${x}`} at={[x, 0.0085, 0]} size={[0.025, 0.002, FLOOR.depth]} color="#9A9186" />
        ))}
        {Array.from({ length: Math.floor(HD / JOINT) * 2 + 1 }, (_, i) => (i - Math.floor(HD / JOINT)) * JOINT).map((z) => (
          <Box key={`jz${z}`} at={[0, 0.0085, z]} size={[FLOOR.width, 0.002, 0.025]} color="#9A9186" />
        ))}
        {/* Darker border, and a carpet from the entrance to the desk. */}
        {[-1, 1].map((s) => (
          <Box key={s} at={[0, 0.01, s * (HD - 0.2)]} size={[FLOOR.width, 0.006, 0.4]} color="#8E8A82" />
        ))}
        <Box at={[0, 0.012, 2.0]} size={[2.9, 0.008, 8.4]} color="#3D3B3C" />
        <Box at={[0, 0.016, 5.55]} size={[2.6, 0.01, 1.0]} color="#3A3F45" />
        {/* Rugs under the two lounges. */}
        <Box at={[LOUNGE[0], 0.012, LOUNGE[1]]} size={[4.6, 0.008, 3.4]} color="#8C6A4F" />
        <Box at={[LOUNGE_2[0], 0.012, LOUNGE_2[1]]} size={[4.4, 0.008, 3.2]} color="#5C6F68" />

        {/* Walls at the back and the sides; the front is glass with the entrance in the middle. */}
        {opening ? (
          <>
            <Box at={[(-HW + opening.x - opening.width / 2) / 2, WALL / 2, -HD + 0.1]} size={[opening.x - opening.width / 2 + HW, WALL, 0.2]} color="#EEF0F2" />
            <Box at={[(HW + opening.x + opening.width / 2) / 2, WALL / 2, -HD + 0.1]} size={[HW - opening.x - opening.width / 2, WALL, 0.2]} color="#EEF0F2" />
            <Box at={[opening.x, (WALL + opening.height) / 2, -HD + 0.1]} size={[opening.width, WALL - opening.height, 0.2]} color="#EEF0F2" />
          </>
        ) : (
          <Box at={[0, WALL / 2, -HD + 0.1]} size={[FLOOR.width, WALL, 0.2]} color="#EEF0F2" />
        )}
        <Box at={[-HW + 0.1, WALL / 2, 0]} size={[0.2, WALL, FLOOR.depth]} color="#E6E9EC" />
        <Box at={[HW - 0.1, WALL / 2, 0]} size={[0.2, WALL, FLOOR.depth]} color="#E6E9EC" />
        {[-1, 1].map((s) => (
          <group key={s}>
            <mesh position={[s * (HW / 2 + 1.0), 0.55, HD - 0.06]} raycast={noRaycast}>
              <boxGeometry args={[HW - 2.0, 1.1, 0.04]} />
              <meshStandardMaterial color="#9FD8E8" transparent opacity={0.22} depthWrite={false} />
            </mesh>
            <Box at={[s * (HW / 2 + 1.0), 1.12, HD - 0.06]} size={[HW - 2.0, 0.05, 0.07]} color="#6E7B86" />
            {/* Door posts, and the two door leaves standing open. */}
            <Box at={[s * 2.0, 1.0, HD - 0.06]} size={[0.1, 2.0, 0.12]} color="#3A4650" />
            <mesh position={[s * 2.0 + s * 0.02, 0.95, HD + 0.42]} rotation-y={s * 0.15} raycast={noRaycast}>
              <boxGeometry args={[0.04, 1.9, 0.95]} />
              <meshStandardMaterial color="#9FD8E8" transparent opacity={0.3} depthWrite={false} />
            </mesh>
          </group>
        ))}
        <Box at={[0, 2.03, HD - 0.06]} size={[4.1, 0.1, 0.12]} color="#3A4650" />

        {/* Columns, as on every floor, here finished in white. */}
        {columns.map(([x, z]) => (
          <Box key={`${x}/${z}`} at={[x, WALL / 2, z]} size={[0.45, WALL, 0.45]} color="#F4F5F6" />
        ))}

        {/* Feature wall behind the reception desk: concrete panels, the name lit from behind (drawn below), a light at its foot and a clock. */}
        <Box at={[0, WALL / 2, -HD + 0.24]} size={[7.2, WALL, 0.08]} color="#9E9A93" />
        {[-2.4, -1.2, 0, 1.2, 2.4].map((x) => (
          <Box key={x} at={[x, WALL / 2, -HD + 0.283]} size={[0.02, WALL, 0.008]} color="#98948D" />
        ))}
        <Box at={[0, 1.1, -HD + 0.283]} size={[7.2, 0.02, 0.008]} color="#98948D" />
        <Glow at={[0, 0.06, -HD + 0.3]} size={[7.0, 0.04, 0.03]} color="#FFE2A8" />
        <Drum at={[3.15, 1.7, -HD + 0.3]} radius={0.16} height={0.03} color="#F8FAFC" />
        {/* Pictures on the back wall, left and right. */}
        {[[-11.6, "#C96F4A"], [-9.9, "#2F6F8F"], [-8.2, "#D9B44A"], [8.4, "#3F7F6A"], [10.1, "#B5536C"], [11.8, "#4B5FA8"]].map(([x, c]) => (
          <group key={x as number}>
            <Box at={[x as number, 1.45, -HD + 0.22]} size={[1.1, 0.8, 0.04]} color="#1F262C" />
            <Box at={[x as number, 1.45, -HD + 0.245]} size={[0.98, 0.68, 0.02]} color={c as string} />
          </group>
        ))}

        {/* Reception desk: a long counter with two returns, a lower worktop behind it, and a lit front. */}
        <Box at={[0, 0.3, DESK_Z]} size={[5.2, 0.6, 0.34]} color="#C8C4BD" />
        <Box at={[0, 0.615, DESK_Z + 0.03]} size={[5.3, 0.03, 0.46]} color="#B88E63" />
        <Glow at={[0, 0.05, DESK_Z + 0.18]} size={[5.1, 0.05, 0.02]} color="#FFD9A0" />
        {[-1.3, 0, 1.3].map((x) => (
          <Box key={x} at={[x, 0.33, DESK_Z + 0.172]} size={[0.016, 0.5, 0.006]} color="#A5A19A" />
        ))}
        {[-1, 1].map((s) => (
          <Box key={s} at={[s * 2.43, 0.3, DESK_Z - 0.5]} size={[0.34, 0.6, 1.0]} color="#C8C4BD" />
        ))}
        <Box at={[0, DESK - 0.02, DESK_Z - 0.42]} size={[4.52, 0.04, 0.56]} color="#C9B99F" />
        {[-0.9, 0.9].map((x) => (
          <group key={x}>
            <Computer at={[x, DESK, DESK_Z - 0.3]} />
            <Chair at={[x, DESK_Z - 0.86]} />
          </group>
        ))}
        {/* Telephone, visitor book and a bell on the desk. */}
        <Box at={[0, DESK + 0.03, DESK_Z - 0.4]} size={[0.2, 0.05, 0.16]} color="#20262C" />
        <Box at={[-1.75, 0.645, DESK_Z + 0.04]} size={[0.3, 0.02, 0.22]} color="#F8FAFC" />
        <Drum at={[1.6, 0.66, DESK_Z + 0.04]} radius={0.05} top={0.02} height={0.05} color="#D4AF37" />
        <Drum at={[1.9, 0.72, DESK_Z + 0.02]} radius={0.06} top={0.08} height={0.2} color="#E7E2D8" />
        <mesh position={[1.9, 0.9, DESK_Z + 0.02]} raycast={noRaycast}>
          <icosahedronGeometry args={[0.13, 1]} />
          <meshStandardMaterial color="#C0507A" flatShading />
        </mesh>

        {/* Visitor waiting area, left: two sofas facing each other, armchairs, a centre table. */}
        <Sofa at={[LOUNGE[0], LOUNGE[1] - 1.3]} width={2.6} color="#3F5E7A" />
        <Sofa at={[LOUNGE[0], LOUNGE[1] + 1.3]} width={2.6} turn={BACK} color="#3F5E7A" />
        <Sofa at={[LOUNGE[0] - 2.05, LOUNGE[1]]} width={0.9} turn={LEFT} color="#C98F5A" />
        <Sofa at={[LOUNGE[0] + 2.05, LOUNGE[1]]} width={0.9} turn={RIGHT} color="#C98F5A" />
        <Box at={[LOUNGE[0], 0.2, LOUNGE[1]]} size={[1.3, 0.04, 0.7]} color="#5B4332" />
        {[[-0.55, -0.27], [0.55, -0.27], [-0.55, 0.27], [0.55, 0.27]].map(([dx, dz]) => (
          <Box key={`${dx}/${dz}`} at={[LOUNGE[0] + dx, 0.1, LOUNGE[1] + dz]} size={[0.04, 0.2, 0.04]} color="#20262C" />
        ))}
        <Box at={[LOUNGE[0] - 0.3, 0.228, LOUNGE[1]]} size={[0.26, 0.012, 0.34]} color="#E4572E" />
        <Box at={[LOUNGE[0] - 0.24, 0.24, LOUNGE[1] + 0.03]} size={[0.26, 0.012, 0.34]} color="#F2F4F7" />
        <Drum at={[LOUNGE[0] + 0.35, 0.27, LOUNGE[1]]} radius={0.06} top={0.09} height={0.1} color="#F8FAFC" />

        {/* Second waiting area, right: an L of couches, a round table, and a row of visitor chairs by the wall. */}
        <Sofa at={[LOUNGE_2[0] - 0.2, LOUNGE_2[1] - 1.3]} width={2.8} color="#4F6B5C" />
        <Sofa at={[LOUNGE_2[0] + 1.9, LOUNGE_2[1] + 0.2]} width={2.0} turn={RIGHT} color="#4F6B5C" />
        <Drum at={[LOUNGE_2[0] - 0.1, 0.2, LOUNGE_2[1] + 0.15]} radius={0.45} height={0.04} color="#F2F3F4" />
        <Drum at={[LOUNGE_2[0] - 0.1, 0.1, LOUNGE_2[1] + 0.15]} radius={0.05} height={0.2} color="#20262C" />
        {[1.6, 2.25, 2.9, 3.55].map((z) => (
          <Chair key={z} at={[11.2 + 0.06, z]} turn={RIGHT} color="#7A3E3E" />
        ))}
        <Box at={[11.26, 0.2, 4.25]} size={[0.4, 0.4, 0.4]} color="#5B4332" />
        {/* Water dispenser and a notice stand. */}
        <Box at={[14.4, 0.45, -4.6]} size={[0.4, 0.9, 0.4]} color="#F2F3F4" />
        <Drum at={[14.4, 1.08, -4.6]} radius={0.15} height={0.36} color="#8FCBEA" />
        <Box at={[-3.3, 0.5, 4.6]} size={[0.03, 1.0, 0.03]} color="#20262C" />
        <Box at={[-3.3, 1.05, 4.6]} size={[0.5, 0.65, 0.03]} color="#0E3A44" />

        {/* Security desk by the entrance: the desk, a computer, a monitoring screen with four camera views, a seat. */}
        <Box at={[SECURITY[0], 0.24, SECURITY[1]]} size={[0.6, 0.48, 1.9]} color="#27323C" />
        <Box at={[SECURITY[0], 0.5, SECURITY[1]]} size={[0.7, 0.04, 2.0]} color="#C9B99F" />
        <Box at={[SECURITY[0] - 0.31, 0.3, SECURITY[1]]} size={[0.02, 0.2, 1.2]} color="#D4AF37" />
        <Computer at={[SECURITY[0] - 0.05, 0.52, SECURITY[1] + 0.2]} turn={RIGHT} />
        <group position={[SECURITY[0] - 0.12, 0.52, SECURITY[1] - 0.55]} rotation-y={RIGHT - 0.25}>
          <Box at={[0, 0.07, 0]} size={[0.04, 0.14, 0.04]} color="#20262C" />
          <Box at={[0, 0.34, 0]} size={[0.8, 0.46, 0.03]} color="#15191D" />
          {[[-0.19, 0.44, "#27506B"], [0.19, 0.44, "#3B5F4A"], [-0.19, 0.24, "#4A4F6B"], [0.19, 0.24, "#2F5F6F"]].map(([x, y, c]) => (
            <Glow key={`${x}/${y}`} at={[x as number, y as number, -0.017]} size={[0.36, 0.18, 0.004]} color={c as string} />
          ))}
        </group>
        <Chair at={[SECURITY[0] + 0.78, SECURITY[1]]} turn={RIGHT} />
        {/* Walk-through frame of the security check, beside the desk. */}
        {[2.35, 3.25].map((x) => (
          <Box key={x} at={[x, 0.95, SECURITY[1] + 0.3]} size={[0.08, 1.9, 0.5]} color="#6E7B86" />
        ))}
        <Box at={[2.8, 1.92, SECURITY[1] + 0.3]} size={[0.98, 0.08, 0.5]} color="#6E7B86" />
        <Glow at={[2.8, 1.92, SECURITY[1] + 0.56]} size={[0.3, 0.04, 0.01]} color="#22C55E" />
        {/* Rope posts guiding visitors from the door. */}
        {[3.4, 4.6].map((z) => (
          <group key={z}>
            <Drum at={[-1.75, 0.02, z]} radius={0.11} height={0.03} color="#D4AF37" />
            <Drum at={[-1.75, 0.36, z]} radius={0.02} height={0.7} color="#D4AF37" />
          </group>
        ))}
        <Box at={[-1.75, 0.62, 4.0]} size={[0.03, 0.03, 1.2]} color="#8B1E2D" />

        {/* Plants. */}
        <Plant at={[-3.25, DESK_Z - 0.2]} tall />
        <Plant at={[3.25, DESK_Z - 0.2]} tall />
        <Plant at={[-14.4, -5.3]} tall />
        <Plant at={[14.4, 5.2]} tall />
        <Plant at={[-14.4, 5.2]} />
        <Plant at={[LOUNGE[0] + 2.9, LOUNGE[1] - 1.6]} />
        <Plant at={[LOUNGE_2[0] - 2.4, LOUNGE_2[1] - 1.5]} />
        <Plant at={[5.2, 5.4]} />

        {/* Line lights hanging over the desk, and hanging lamps over the lounges. */}
        <LineLights z={DESK_Z + 0.1} top={WALL} xs={[-1.7, 0, 1.7]} />
        {[LOUNGE, LOUNGE_2].map(([x, z]) => (
          <Pendant key={`${x}/${z}`} at={[x, z]} />
        ))}
        {/* Round benches with a tree, and the spot-light rails along the two rows of columns. */}
        <TreeBench at={BENCH} size={1.05} />
        <TreeBench at={BENCH_2} size={0.68} />
        {[-4.2, 4.2].map((z) => (
          <SpotRail key={z} z={z} y={WALL - 0.04} length={24.45} xs={SPOT_X} />
        ))}
      </Merged>

      <WallName at={[0, 1.62, -HD + 0.292]} width={5.9} />
      <LightPools spots={SPOT_X.flatMap((x) => [[x, -3.3], [x, 3.3]] as [number, number][])} />

      <pointLight position={[0, 2.1, DESK_Z + 1.2]} intensity={16} distance={12} color="#FFE9C4" />
      <pointLight position={[LOUNGE[0], 2.0, LOUNGE[1]]} intensity={12} distance={10} color="#FFE2A8" />
      <pointLight position={[LOUNGE_2[0], 2.0, LOUNGE_2[1]]} intensity={12} distance={10} color="#FFE2A8" />

      {people.map((person, i) => (skip?.includes(i) ? null : <Figure key={i} {...person} />))}

      {tags ? (
      <>
      <group position={[0, 1.25, DESK_Z]}>
        <Tag y={0} title="Reception Desk" color="#5EF2E4" />
      </group>
      <group position={[LOUNGE[0], 1.25, LOUNGE[1]]}>
        <Tag y={0} title="Visitor Waiting Area" color="#7DD3FC" />
      </group>
      <group position={[LOUNGE_2[0], 1.25, LOUNGE_2[1]]}>
        <Tag y={0} title="Visitor Waiting Area" color="#7DD3FC" />
      </group>
      <group position={[SECURITY[0], 1.45, SECURITY[1]]}>
        <Tag y={0} title="Security Desk" color="#FBBF24" />
      </group>
      </>
      ) : null}
    </group>
  );
}
