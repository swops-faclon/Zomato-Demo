"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { FLOOR_GAP, floorY, isLevel, LAYOUT_FLOOR, LIVE_FLOOR } from "./Building";
import { LAND_COLOUR } from "./CampusLife";
import { DAY_MODES, type DayMode } from "./daytime";
import { FLOOR } from "./model";
import { setNightWarm } from "./nightLight";
import { noRaycast } from "./tags";

/**
 * The time of day of the building overview, from the real clock in India (Asia/Kolkata):
 * the sky, the light of the sun or the moon, the lamps and the lit windows. Only what is seen
 * changes. No geometry, colour of a material, camera, click or data is touched, and an open floor
 * is lit exactly as before.
 */
interface Look {
  /** Sky from straight up down to the horizon. */
  sky: [string, string, string, string];
  /** How much the far land is darkened, 0 to 1. */
  dusk: number;
  ambient: [number, string];
  /** The sun, or at night the moon: strength, colour and where it stands. */
  key: [number, string, [number, number, number]];
  fill: [number, string];
  /** Lamps, entrance and garden lights: 0 off, 1 fully on. */
  lamps: number;
  /** Light inside the 5th floor, seen through the glass. */
  windows: number;
  stars: number;
  sun: [number, string, [number, number, number]];
  moon: number;
}

/** "Day" is the scene as it was before: the same three lights and the same sky. */
const LOOKS: Record<DayMode, Look> = {
  day: { sky: ["#3F7FB8", "#6FA6D2", "#B9D6E8", "#DCE9EF"], dusk: 0, ambient: [1.5, "#FFFFFF"], key: [1.6, "#FFFFFF", [8, 30, 14]], fill: [0.5, "#8FE9E0"], lamps: 0, windows: 0, stars: 0, sun: [1, "#FFFBEA", [0.45, 0.62, 0.64]], moon: 0 },
  afternoon: { sky: ["#3878BE", "#73ABD9", "#C4DCEA", "#F1ECDD"], dusk: 0, ambient: [1.5, "#FFF7EA"], key: [1.9, "#FFEDCB", [-6, 34, 10]], fill: [0.5, "#8FE9E0"], lamps: 0, windows: 0, stars: 0, sun: [1, "#FFF6DC", [-0.2, 0.85, 0.48]], moon: 0 },
  evening: { sky: ["#2A4879", "#86699A", "#F0A45C", "#FFD08C"], dusk: 0.28, ambient: [1.12, "#FFD9BE"], key: [1.05, "#FF9A55", [-30, 9, 16]], fill: [0.42, "#C9A0C0"], lamps: 0.85, windows: 0.55, stars: 0, sun: [1, "#FFB060", [-0.82, 0.13, 0.55]], moon: 0 },
  night: { sky: ["#050B1E", "#0A1836", "#142C54", "#223E68"], dusk: 0.6, ambient: [0.66, "#A3B8E8"], key: [0.55, "#B3C8FF", [16, 26, -6]], fill: [0.32, "#6FA0C8"], lamps: 1, windows: 1, stars: 1, sun: [0, "#FFB060", [-0.9, -0.05, 0.4]], moon: 1 },
};

/** A colour as three numbers from 0 to 1, as it is written (sRGB). */
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** The numbers of a look, in a fixed order, so one look can glide into the next. */
function flatten(look: Look): number[] {
  return [...look.sky.flatMap(rgb), look.dusk, look.ambient[0], ...rgb(look.ambient[1]), look.key[0], ...rgb(look.key[1]), ...look.key[2], look.fill[0], ...rgb(look.fill[1]), look.lamps, look.windows, look.stars, look.sun[0], ...rgb(look.sun[1]), ...look.sun[2], look.moon];
}
const I = { sky: 0, dusk: 12, ambient: 13, ambientColor: 14, key: 17, keyColor: 18, keyAt: 21, fill: 24, fillColor: 25, lamps: 28, windows: 29, stars: 30, sun: 31, sunColor: 32, sunAt: 35, moon: 38 };
const FLAT = Object.fromEntries(DAY_MODES.map((m) => [m, flatten(LOOKS[m])])) as Record<DayMode, number[]>;

const MOON_AT = new THREE.Vector3(0.5, 0.52, -0.69).normalize();
const FAR = 330;
const W = FLOOR.width + 0.5;
const D = FLOOR.depth + 0.5;
/** Where each street light of the campus throws its light on the ground: [x, z]. */
const POOLS: [number, number][] = [...[-40, -24, -8, 8, 24, 40].map((x): [number, number] => [x, 28.65]), ...[-30, -16, 14, 28].map((x): [number, number] => [x, 18.05]), [43.45, -1.8], [23.35, -7.5]];
/** Lamps that light what stands near them at dusk and at night: [x, height, z, strength, reach]. */
const LAMPS: [number, number, number, number, number][] = [[0, 3.2, 12, 46, 20], [33, 5.5, 1, 70, 30], [-24, 5, 6, 60, 30], [0, 5.5, 27, 80, 40]];

/** Rows of ceiling lights of the 5th floor: [x, z]. */
const CEILING_LIGHTS: [number, number][] = [-10.5, -7, -3.5, 0, 3.5, 7, 10.5].flatMap((x) => [-4.2, 0, 4.2].map((z): [number, number] => [x * (W / 29), z * (D / 14)]));

const css = (v: number[], i: number, dim = 1) => `rgb(${Math.round(v[i] * 255 * dim)}, ${Math.round(v[i + 1] * 255 * dim)}, ${Math.round(v[i + 2] * 255 * dim)})`;

/**
 * `mode`: the time of day. `overview`: the whole building is shown (sky, sun, moon, lamps and
 * lit windows are seen). `lit`: the scene's own lights follow the time of day; otherwise they
 * are the lights the scene always had (an open floor, the reception).
 * `groundY`: the level of the campus ground.
 */
const NO_LEVELS: number[] = [];

export function DayNight({ mode, overview, lit, groundY, added = NO_LEVELS }: { mode: DayMode; overview: boolean; lit: boolean; groundY: number; /** The levels of the floors added from the main dashboard: lit from inside as the 4th and the 5th are. */ added?: number[] }) {
  const ambient = useRef<THREE.AmbientLight>(null);
  const key = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const dome = useRef<THREE.Mesh>(null);
  const sun = useRef<THREE.Mesh>(null);
  const moon = useRef<THREE.Mesh>(null);
  const stars = useRef<THREE.Points>(null);
  const dusk = useRef<THREE.MeshBasicMaterial>(null);
  const pools = useRef<THREE.Group>(null);
  const glow = useRef<THREE.Group>(null);
  const lamps = useRef<THREE.Group>(null);
  // What is on screen now: it starts as the look of the moment and then glides to each new one.
  const now = useRef<number[] | null>(null);
  const lights = useRef<number[] | null>(null);
  const shown = useRef(overview ? 1 : 0);
  const drawn = useRef("");

  const sky = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 4;
    canvas.height = 512;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
  const starGeometry = useMemo(() => {
    // The same stars every time: a fixed sequence of numbers, spread over the upper sky.
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const points: number[] = [];
    for (let i = 0; i < 420; i++) {
      const up = 0.06 + next() * 0.94;
      const round = next() * Math.PI * 2;
      const flat = Math.sqrt(1 - up * up);
      points.push(Math.cos(round) * flat * FAR, up * FAR, Math.sin(round) * flat * FAR);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    return g;
  }, []);
  useEffect(
    () => () => {
      sky.dispose();
      starGeometry.dispose();
    },
    [sky, starGeometry],
  );

  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const goal = FLAT[mode];
    const lightGoal = lit ? goal : FLAT.day;
    if (!now.current) now.current = [...goal];
    if (!lights.current) lights.current = [...lightGoal];
    // A change of the time of day takes several seconds; a floor opening or closing is quicker.
    const slow = 1 - Math.exp(-dt * 0.45);
    const quick = 1 - Math.exp(-dt * 2.4);
    const v = now.current;
    for (let i = 0; i < v.length; i++) v[i] += (goal[i] - v[i]) * slow;
    const l = lights.current;
    for (let i = I.ambient; i < I.lamps; i++) l[i] += (lightGoal[i] - l[i]) * (lit ? slow : quick);
    shown.current += ((overview ? 1 : 0) - shown.current) * (1 - Math.exp(-dt * 3));
    const s = shown.current < 0.01 ? 0 : shown.current;

    if (ambient.current) {
      ambient.current.intensity = l[I.ambient];
      ambient.current.color.setRGB(l[I.ambientColor], l[I.ambientColor + 1], l[I.ambientColor + 2], THREE.SRGBColorSpace);
    }
    if (key.current) {
      key.current.intensity = l[I.key];
      key.current.color.setRGB(l[I.keyColor], l[I.keyColor + 1], l[I.keyColor + 2], THREE.SRGBColorSpace);
      key.current.position.set(l[I.keyAt], l[I.keyAt + 1], l[I.keyAt + 2]);
    }
    if (fill.current) {
      fill.current.intensity = l[I.fill];
      fill.current.color.setRGB(l[I.fillColor], l[I.fillColor + 1], l[I.fillColor + 2], THREE.SRGBColorSpace);
    }

    // The sky is painted again only while its colours are on the move.
    const paint = [0, 3, 6, 9].map((i) => css(v, i)).join("|") + v[I.dusk].toFixed(3);
    if (paint !== drawn.current) {
      drawn.current = paint;
      const map = dome.current ? (dome.current.material as THREE.MeshBasicMaterial).map : null;
      const c = map ? (map.image as HTMLCanvasElement).getContext("2d") : null;
      if (map && c) {
        const land = rgb(LAND_COLOUR).map((n) => n * (1 - v[I.dusk]));
        const g = c.createLinearGradient(0, 0, 0, 512);
        g.addColorStop(0, css(v, 0));
        g.addColorStop(0.3, css(v, 3));
        g.addColorStop(0.46, css(v, 6));
        g.addColorStop(0.498, css(v, 9));
        g.addColorStop(0.502, css(land, 0));
        g.addColorStop(1, css(land, 0));
        c.fillStyle = g;
        c.fillRect(0, 0, 4, 512);
        map.needsUpdate = true;
      } else drawn.current = "";
    }
    if (dome.current) {
      dome.current.position.copy(camera.position);
      dome.current.visible = s > 0;
      (dome.current.material as THREE.MeshBasicMaterial).opacity = s;
    }
    if (stars.current) {
      stars.current.position.copy(camera.position);
      const m = stars.current.material as THREE.PointsMaterial;
      m.opacity = v[I.stars] * s * 0.9;
      stars.current.visible = m.opacity > 0.01;
    }
    if (sun.current) {
      const at = new THREE.Vector3(v[I.sunAt], v[I.sunAt + 1], v[I.sunAt + 2]).normalize().multiplyScalar(FAR);
      sun.current.position.copy(camera.position).add(at);
      const m = sun.current.material as THREE.MeshBasicMaterial;
      m.color.setRGB(v[I.sunColor], v[I.sunColor + 1], v[I.sunColor + 2], THREE.SRGBColorSpace);
      m.opacity = v[I.sun] * s;
      sun.current.visible = m.opacity > 0.01;
    }
    if (moon.current) {
      moon.current.position.copy(camera.position).addScaledVector(MOON_AT, FAR);
      const m = moon.current.material as THREE.MeshBasicMaterial;
      m.opacity = v[I.moon] * s;
      moon.current.visible = m.opacity > 0.01;
    }
    if (dusk.current) {
      // The far land in the colour the sky's own land has, so the two meet without a seam.
      const [r, g, b] = rgb(LAND_COLOUR).map((n) => n * (1 - v[I.dusk]));
      dusk.current.color.setRGB(r, g, b, THREE.SRGBColorSpace);
      dusk.current.opacity = s;
      dusk.current.visible = v[I.dusk] > 0.004 && s > 0;
    }
    const on = v[I.lamps] * s;
    if (pools.current) {
      pools.current.visible = on > 0.01;
      for (const child of pools.current.children) ((child as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = on * 0.2;
    }
    if (lamps.current) for (const [i, child] of lamps.current.children.entries()) (child as THREE.PointLight).intensity = on * LAMPS[i][3];
    const lightInside = v[I.windows] * s;
    setNightWarm(lightInside);
    if (glow.current) {
      glow.current.visible = lightInside > 0.01;
      for (const child of glow.current.children) ((child as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = lightInside * (child.userData.share as number);
    }
  });

  return (
    <>
      <ambientLight ref={ambient} intensity={1.5} />
      <directionalLight ref={key} position={[8, 30, 14]} intensity={1.6} />
      <directionalLight ref={fill} position={[-14, 10, -8]} intensity={0.5} color="#8FE9E0" />
      <mesh ref={dome} renderOrder={-10} raycast={noRaycast}>
        <sphereGeometry args={[360, 32, 24]} />
        <meshBasicMaterial map={sky} side={THREE.BackSide} depthWrite={false} toneMapped={false} fog={false} transparent />
      </mesh>
      <points ref={stars} geometry={starGeometry} renderOrder={-9} raycast={noRaycast} visible={false}>
        <pointsMaterial color="#E8EEFF" size={1.7} sizeAttenuation={false} transparent opacity={0} depthWrite={false} fog={false} toneMapped={false} />
      </points>
      <mesh ref={sun} renderOrder={-8} raycast={noRaycast} visible={false}>
        <sphereGeometry args={[11, 24, 16]} />
        <meshBasicMaterial color="#FFFBEA" transparent opacity={0} depthWrite={false} fog={false} toneMapped={false} />
      </mesh>
      <mesh ref={moon} renderOrder={-8} raycast={noRaycast} visible={false}>
        <sphereGeometry args={[8, 24, 16]} />
        <meshBasicMaterial color="#EEF3FF" transparent opacity={0} depthWrite={false} fog={false} toneMapped={false} />
      </mesh>
      <group position-y={groundY}>
        {/* The far land grows dark with the sky (the lawns and roads above it take the light of the scene). */}
        <mesh position-y={-0.17} rotation-x={-Math.PI / 2} raycast={noRaycast}>
          <circleGeometry args={[520, 48]} />
          <meshBasicMaterial ref={dusk} color={LAND_COLOUR} transparent opacity={0} depthWrite={false} toneMapped={false} visible={false} />
        </mesh>
        {/* The street lights' light on the ground. */}
        <group ref={pools} visible={false}>
          {POOLS.map(([x, z]) => (
            <mesh key={`${x}/${z}`} position={[x, 0.1, z]} rotation-x={-Math.PI / 2} raycast={noRaycast}>
              <circleGeometry args={[3.6, 28]} />
              <meshBasicMaterial color="#FFDFA0" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
            </mesh>
          ))}
        </group>
        {/* Entrance, car park, garden and road lamps: they light what is near them. Off by day. */}
        <group ref={lamps}>
          {LAMPS.map(([x, y, z, , reach]) => (
            <pointLight key={`${x}/${z}`} position={[x, y, z]} intensity={0} distance={reach} color="#FFD9A0" />
          ))}
        </group>
      </group>
      {/* The two floors at work (the 5th and the 4th), each lit from inside with the same warm white light: the lit floor, the far walls, and rows of ceiling lights. */}
      <group ref={glow} visible={false}>
        {[LIVE_FLOOR, LAYOUT_FLOOR, ...added].filter(isLevel).flatMap((n) => [
          <mesh key={`floor-${n}`} position-y={floorY(n) + 0.03} rotation-x={-Math.PI / 2} raycast={noRaycast} userData={{ share: 0.8 }}>
            <planeGeometry args={[W - 0.6, D - 0.6]} />
            <meshBasicMaterial color="#FFE6BC" transparent opacity={0} depthWrite={false} toneMapped={false} />
          </mesh>,
          <mesh key={`walls-${n}`} position-y={floorY(n) + (FLOOR_GAP - 0.5) / 2} raycast={noRaycast} userData={{ share: 0.3 }}>
            <boxGeometry args={[W - 0.4, FLOOR_GAP - 0.7, D - 0.4]} />
            <meshBasicMaterial color="#FFDFAE" side={THREE.BackSide} transparent opacity={0} depthWrite={false} toneMapped={false} />
          </mesh>,
          ...CEILING_LIGHTS.map(([x, z]) => (
            <mesh key={`${n}/${x}/${z}`} position={[x, floorY(n) + FLOOR_GAP - 0.72, z]} raycast={noRaycast} userData={{ share: 0.95 }}>
              <boxGeometry args={[1.5, 0.05, 0.16]} />
              <meshBasicMaterial color="#FFF6E4" transparent opacity={0} depthWrite={false} toneMapped={false} />
            </mesh>
          )),
        ])}
      </group>
    </>
  );
}
