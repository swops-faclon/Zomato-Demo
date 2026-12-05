"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { Fade } from "./Fade";
import { Merged } from "./Merged";
import type { Vec2 } from "./model";
import {
  gates,
  locate,
  PLANS,
  startState,
  step,
  type VehicleType,
} from "./traffic";
import { noRaycast } from "./tags";

/**
 * What moves in the grounds of the building overview: vehicles on the roads, the two gate
 * barriers, clouds, birds, and the daylight sky behind them. Decoration only: nothing here
 * reads or changes any data or takes a click. All of it stands still while a floor is open.
 * The movement of the vehicles is worked out in traffic.ts.
 */

// ---------------------------------------------------------------- vehicles

const WHEEL = "#15181B";
const GLASS = "#10202B";

function Part({
  at,
  size,
  color,
  glow,
}: {
  at: [number, number, number];
  size: [number, number, number];
  color: string;
  glow?: boolean;
}) {
  return (
    <mesh position={at} raycast={noRaycast}>
      <boxGeometry args={size} />
      {glow ? (
        <meshBasicMaterial color={color} toneMapped={false} />
      ) : (
        <meshStandardMaterial color={color} metalness={0.4} roughness={0.4} />
      )}
    </mesh>
  );
}

/** Length, width and wheel places of each kind of vehicle. */
const SIZES: Record<
  VehicleType,
  { long: number; wide: number; axle: number; wheel: number }
> = {
  sedan: { long: 3.7, wide: 1.55, axle: 1.15, wheel: 0.3 },
  suv: { long: 3.9, wide: 1.68, axle: 1.2, wheel: 0.36 },
  van: { long: 4.3, wide: 1.72, axle: 1.35, wheel: 0.34 },
  truck: { long: 5.2, wide: 1.85, axle: 1.6, wheel: 0.4 },
};

/** A vehicle, its nose towards +x. */
function Vehicle({ type, color }: { type: VehicleType; color: string }) {
  const { long, wide, axle, wheel } = SIZES[type];
  const half = long / 2;
  return (
    <group>
      <mesh position-y={0.02} rotation-x={-Math.PI / 2} raycast={noRaycast}>
        <planeGeometry args={[long + 0.4, wide + 0.35]} />
        <meshBasicMaterial
          color="#000"
          transparent
          opacity={0.3}
          depthWrite={false}
        />
      </mesh>
      {type === "sedan" ? (
        <>
          <Part at={[0, 0.52, 0]} size={[long, 0.55, wide]} color={color} />
          <Part
            at={[-0.15, 0.98, 0]}
            size={[2.0, 0.46, wide - 0.15]}
            color={color}
          />
          <Part
            at={[-0.15, 0.99, 0]}
            size={[2.03, 0.34, wide - 0.12]}
            color={GLASS}
          />
          <Part
            at={[-0.15, 1.2, 0]}
            size={[1.9, 0.04, wide - 0.19]}
            color={color}
          />
        </>
      ) : null}
      {type === "suv" ? (
        <>
          <Part at={[0, 0.66, 0]} size={[long, 0.7, wide]} color={color} />
          <Part
            at={[-0.3, 1.26, 0]}
            size={[2.6, 0.52, wide - 0.12]}
            color={color}
          />
          <Part
            at={[-0.3, 1.27, 0]}
            size={[2.63, 0.36, wide - 0.09]}
            color={GLASS}
          />
          <Part
            at={[-0.3, 1.51, 0]}
            size={[2.5, 0.05, wide - 0.16]}
            color={color}
          />
        </>
      ) : null}
      {type === "van" ? (
        <>
          <Part
            at={[-0.25, 1.1, 0]}
            size={[long - 0.5, 1.6, wide]}
            color={color}
          />
          <Part
            at={[half - 0.45, 0.75, 0]}
            size={[0.9, 0.9, wide]}
            color={color}
          />
          <Part
            at={[half - 0.52, 1.5, 0]}
            size={[0.06, 0.6, wide - 0.2]}
            color={GLASS}
          />
          <Part
            at={[half - 1.1, 1.5, 0]}
            size={[0.8, 0.5, wide + 0.03]}
            color={GLASS}
          />
        </>
      ) : null}
      {type === "truck" ? (
        <>
          <Part
            at={[-0.75, 0.62, 0]}
            size={[long - 1.5, 0.2, wide - 0.2]}
            color="#30363C"
          />
          <Part
            at={[-0.75, 1.55, 0]}
            size={[long - 1.6, 1.7, wide]}
            color="#E3E7EA"
          />
          <Part
            at={[half - 0.75, 1.15, 0]}
            size={[1.4, 1.5, wide - 0.1]}
            color={color}
          />
          <Part
            at={[half - 0.04, 1.5, 0]}
            size={[0.06, 0.6, wide - 0.35]}
            color={GLASS}
          />
          <Part
            at={[half - 0.6, 1.5, 0]}
            size={[0.7, 0.5, wide - 0.07]}
            color={GLASS}
          />
        </>
      ) : null}
      {[axle, -axle].flatMap((wx) =>
        [wide / 2 - 0.06, -wide / 2 + 0.06].map((wz) => (
          <mesh
            key={`${wx},${wz}`}
            position={[wx, wheel, wz]}
            rotation-x={Math.PI / 2}
            raycast={noRaycast}
          >
            <cylinderGeometry args={[wheel, wheel, 0.22, 14]} />
            <meshStandardMaterial color={WHEEL} roughness={0.9} />
          </mesh>
        )),
      )}
      {[0.5, -0.5].map((k) => (
        <group key={k}>
          <Part
            at={[
              half + 0.01,
              type === "truck" || type === "van" ? 0.62 : 0.58,
              k * (wide - 0.5),
            ]}
            size={[0.04, 0.14, 0.3]}
            color="#FFF6D6"
            glow
          />
          <Part
            at={[-half - 0.01, type === "truck" ? 0.66 : 0.6, k * (wide - 0.5)]}
            size={[0.04, 0.12, 0.3]}
            color="#C62828"
            glow
          />
        </group>
      ))}
    </group>
  );
}

/** The arm of a gate barrier; it rises while a vehicle is at the gate. `side` is -1 for the way in. */
export function Boom({ side }: { side: 1 | -1 }) {
  const arm = useRef<THREE.Group>(null);
  useFrame(() => {
    if (arm.current)
      arm.current.rotation.z = side * gates[side === -1 ? 0 : 1] * 1.4;
  });
  return (
    <group ref={arm} position-y={1.0} userData={{ keep: true }}>
      {Array.from({ length: 6 }, (_, i) => (
        <mesh key={i} position-x={side * (0.4 + i * 0.56)} raycast={noRaycast}>
          <boxGeometry args={[0.56, 0.1, 0.08]} />
          <meshStandardMaterial color={i % 2 ? "#E8EDF1" : "#D23B3B"} />
        </mesh>
      ))}
    </group>
  );
}

function Traffic({ show }: { show: boolean }) {
  const cars = useRef<(THREE.Group | null)[]>([]);
  const state = useMemo(() => startState(), []);
  const probe = useMemo(() => ({ x: 0, z: 0, dx: 0, dz: 0, limit: 0 }), []);

  useFrame((_, delta) => {
    if (!show) return;
    // Real time even on a slow screen: a long frame is worked off in short steps.
    const steps = Math.min(6, Math.max(1, Math.ceil(delta / 0.04)));
    for (let k = 0; k < steps; k++) step(state, Math.min(delta, 0.24) / steps);
    PLANS.forEach((plan, i) => {
      const car = cars.current[i];
      if (!car) return;
      locate(plan.route, state[i].s, probe);
      car.position.set(probe.x, 0.06, probe.z);
      car.rotation.y = Math.atan2(-probe.dz, probe.dx);
      // A vehicle comes into view, and leaves it, at the ends of the road.
      const edge = Math.min(state[i].s, plan.route.length - state[i].s) / 3;
      car.scale.setScalar(Math.max(0.001, Math.min(1, edge)));
    });
  });

  return (
    <>
      {PLANS.map((plan, i) => (
        <group
          key={i}
          ref={(g) => {
            cars.current[i] = g;
          }}
        >
          <Merged>
            <Vehicle type={plan.type} color={plan.color} />
          </Merged>
        </group>
      ))}
    </>
  );
}

// ---------------------------------------------------------------- clouds

/** Clouds: [x, height, z, size, puffs]. They stand above and behind the roof line. */
const CLOUDS: [number, number, number, number, number][] = [
  [-200, 44, -170, 1.2, 5],
  [-120, 52, -230, 1.5, 6],
  [-40, 41, -150, 1.0, 4],
  [50, 50, -210, 1.4, 6],
  [130, 43, -160, 1.1, 5],
  [210, 54, -220, 1.5, 5],
  [-250, 60, -120, 1.3, 4],
  [0, 62, -250, 1.6, 6],
  [170, 64, -110, 1.2, 4],
];
const CLOUD_SPAN = 270;

function Clouds({ show }: { show: boolean }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, delta) => {
    if (!show) return;
    refs.current.forEach((g, i) => {
      if (!g) return;
      g.position.x += Math.min(delta, 0.25) * (0.5 + (i % 3) * 0.12);
      if (g.position.x > CLOUD_SPAN) g.position.x = -CLOUD_SPAN;
    });
  });
  return (
    <>
      {CLOUDS.map(([x, y, z, size, puffs], i) => (
        <group
          key={i}
          position={[x, y, z]}
          scale={size}
          ref={(g) => {
            refs.current[i] = g;
          }}
        >
          <Merged>
            {Array.from({ length: puffs }, (_, k) => {
              const spread = k - (puffs - 1) / 2;
              const r = 5.5 - Math.abs(spread) * 0.9 + ((i + k) % 2) * 0.8;
              return (
                <mesh
                  key={k}
                  position={[
                    spread * 5.2,
                    ((k * 7 + i) % 3) * 0.7,
                    ((k + i) % 2) * 2.4 - 1.2,
                  ]}
                  scale={[1.25, 0.6, 1]}
                  raycast={noRaycast}
                >
                  <sphereGeometry args={[r, 14, 10]} />
                  <meshStandardMaterial
                    color="#FFFFFF"
                    roughness={1}
                    transparent
                    opacity={0.93}
                  />
                </mesh>
              );
            })}
          </Merged>
        </group>
      ))}
    </>
  );
}

// ---------------------------------------------------------------- birds

/** A bird's round: centre [x, z], radii, height, seconds per round, start, and how many fly together. */
interface Flight {
  centre: Vec2;
  radius: Vec2;
  height: number;
  period: number;
  phase: number;
  flock: number;
}
/** All rounds stay outside the building and above its roof (27 above the ground). */
const FLIGHTS: Flight[] = [
  {
    centre: [0, -4],
    radius: [46, 32],
    height: 40,
    period: 46,
    phase: 0,
    flock: 5,
  },
  {
    centre: [-12, 4],
    radius: [36, 27],
    height: 35,
    period: 34,
    phase: 2.1,
    flock: 1,
  },
  {
    centre: [14, -8],
    radius: [56, 38],
    height: 46,
    period: 58,
    phase: 4.0,
    flock: 2,
  },
  {
    centre: [-30, -30],
    radius: [30, 22],
    height: 50,
    period: 40,
    phase: 1.0,
    flock: 3,
  },
  {
    centre: [30, 10],
    radius: [28, 24],
    height: 37,
    period: 30,
    phase: 5.2,
    flock: 1,
  },
];
/** Places in a flock, behind and beside its leader: [back, side]. */
const FORMATION: Vec2[] = [
  [0, 0],
  [1.6, 1.3],
  [1.6, -1.3],
  [3.2, 2.6],
  [3.2, -2.6],
];
const BIRDS = FLIGHTS.flatMap((f, fi) =>
  Array.from({ length: f.flock }, (_, k) => ({
    flight: fi,
    place: FORMATION[k],
    beat: fi * 1.7 + k * 0.9,
  })),
);

function Birds({ show }: { show: boolean }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const clock = useRef(0);
  const wing = useMemo(() => {
    const g = new THREE.BufferGeometry();
    // A wing: a thin triangle from the body out to its tip.
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [0, 0, 0.16, 0, 0, -0.14, 0.62, 0, -0.06],
        3,
      ),
    );
    g.computeVertexNormals();
    return g;
  }, []);
  useFrame((_, delta) => {
    if (!show) return;
    clock.current += Math.min(delta, 0.25);
    const t = clock.current;
    BIRDS.forEach((bird, i) => {
      const g = refs.current[i];
      if (!g) return;
      const f = FLIGHTS[bird.flight];
      // Odd rounds go the other way round.
      const way = bird.flight % 2 ? -1 : 1;
      const a = f.phase + (way * t * Math.PI * 2) / f.period;
      const [dx, dz] = [
        -Math.sin(a) * f.radius[0] * way,
        Math.cos(a) * f.radius[1] * way,
      ];
      const d = Math.hypot(dx, dz) || 1;
      const [fx, fz] = [dx / d, dz / d];
      const [back, side] = bird.place;
      g.position.set(
        f.centre[0] + Math.cos(a) * f.radius[0] - fx * back - fz * side,
        f.height +
          Math.sin(t * 0.35 + f.phase) * 2.2 +
          Math.sin(t * 1.1 + bird.beat) * 0.15,
        f.centre[1] + Math.sin(a) * f.radius[1] - fz * back + fx * side,
      );
      g.rotation.set(0, Math.atan2(-fz, fx), 0);
      // Wings beat, with a short glide now and then.
      const glide = Math.sin(t * 0.55 + bird.beat) > 0.72;
      const flap = glide ? 0.12 : Math.sin(t * 9 + bird.beat) * 0.75;
      g.children[1].rotation.x = flap;
      g.children[2].rotation.x = -flap;
    });
  });
  return (
    <>
      {BIRDS.map((_, i) => (
        <group
          key={i}
          scale={1.15}
          ref={(g) => {
            refs.current[i] = g;
          }}
        >
          <mesh scale={[1, 0.55, 0.55]} raycast={noRaycast}>
            <sphereGeometry args={[0.26, 8, 6]} />
            <meshStandardMaterial color="#2E3238" roughness={0.9} />
          </mesh>
          {/* Wings: each hangs on the body and turns about the line of flight. */}
          {[1, -1].map((s) => (
            <group key={s}>
              <mesh
                geometry={wing}
                rotation-y={(s * Math.PI) / 2}
                raycast={noRaycast}
              >
                <meshStandardMaterial
                  color="#3A3F46"
                  roughness={0.9}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </group>
          ))}
          <mesh
            position={[-0.3, 0.02, 0]}
            scale={[1, 0.25, 0.6]}
            raycast={noRaycast}
          >
            <sphereGeometry args={[0.16, 6, 4]} />
            <meshStandardMaterial color="#2E3238" roughness={0.9} />
          </mesh>
        </group>
      ))}
    </>
  );
}

/** Everything that moves in the grounds; it is placed inside the campus, so it shares its ground level and fade. */
export function CampusLife({ show }: { show: boolean }) {
  return (
    <>
      <Traffic show={show} />
      <Clouds show={show} />
      <Birds show={show} />
    </>
  );
}

// ---------------------------------------------------------------- sky

const LAND = "#22503A";

/**
 * Daylight sky of the building overview: a dome that stays round the camera, pale at the horizon
 * and blue overhead, with the far land below the horizon. It adds no light: the lights of the
 * scene, and so the building, stay as they were. It fades out when a floor is opened.
 */
export function Sky({ show }: { show: boolean }) {
  const dome = useRef<THREE.Mesh>(null);
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 4;
    canvas.height = 512;
    const c = canvas.getContext("2d");
    if (c) {
      // Top of the picture is straight up; the middle is the horizon.
      const g = c.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0, "#3F7FB8");
      g.addColorStop(0.3, "#6FA6D2");
      g.addColorStop(0.46, "#B9D6E8");
      g.addColorStop(0.498, "#DCE9EF");
      g.addColorStop(0.502, LAND);
      g.addColorStop(1, LAND);
      c.fillStyle = g;
      c.fillRect(0, 0, 4, 512);
    }
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useFrame(({ camera }) => {
    dome.current?.position.copy(camera.position);
  });
  return (
    <Fade show={show}>
      <mesh ref={dome} renderOrder={-10} raycast={noRaycast}>
        <sphereGeometry args={[360, 32, 24]} />
        <meshBasicMaterial
          map={texture}
          side={THREE.BackSide}
          depthWrite={false}
          toneMapped={false}
          fog={false}
        />
      </mesh>
    </Fade>
  );
}

export const LAND_COLOUR = LAND;
