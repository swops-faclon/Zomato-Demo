"use client";

import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { Campus } from "./Campus";
import { Floor4Life } from "./Floor4Life";
import { Floor5Life, PERSON_SCALE } from "./Floor5Life";
import { DayNight } from "./DayNight";
import type { DayMode } from "./daytime";
import { OfficePeople } from "./OfficePeople";
import { ConstructionFloor, FloorShell, FLOORS, floorY, hasNoDashboard, isLayoutFloor, isLevel, isMonitored, LAYOUT_FLOOR, LIVE_FLOOR, RECEPTION_FLOOR } from "./Building";
import { FLOOR4_PLAN_IMAGE } from "@/components/floor4/plan";
import { RoofSign } from "./RoofSign";
import { RoofVents } from "./RoofVents";
import { GroundLobby } from "./journey/GroundLobby";
import { inLobby, type Journey } from "./journey/useJourney";
import { Walker } from "./journey/Walker";
import { ReceptionFloor } from "./Reception";
import { Figure } from "./figures";
import { AHU_ROOMS, DOCK, FLOOR, ROOM_HEIGHT, SELECTED_COLOR, TONE_COLOR, WALKS, WALKS_4, zoneOf, type Item, type SystemId, type Vec2 } from "./model";
import { noRaycast, Tag, TagLayer } from "./tags";
import { GeneratedFloor } from "./GeneratedFloor";
import type { Ground } from "./ground";
import type { FloorModel, FloorModelView } from "@/services/dashboard/floorModel";

/** Camera for one open floor (added to the floor's height), and for the whole building. */
const HOME_POSITION = new THREE.Vector3(1, 29, 32);
const HOME_TARGET = new THREE.Vector3(1, 0, 2.4);
const OVERVIEW_POSITION = new THREE.Vector3(-34, 16, 70);
const OVERVIEW_TARGET = new THREE.Vector3(2, 1.5, 0);

/** A floor's plan drawing of the main dashboard as a texture, drawn large so it stays sharp when zoomed. `ratio`: its height for a width of 1. */
function usePlanTexture(src: string, ratio = 1004 / 2452) {
  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let made: THREE.Texture | null = null;
    let gone = false;
    const img = new Image();
    img.onload = () => {
      if (gone) return;
      const canvas = document.createElement("canvas");
      // The texture has the floor's own proportions, so the drawing is never stretched.
      const k = Math.min(1, 1 / ratio);
      canvas.width = Math.round(2452 * k);
      canvas.height = Math.round(2452 * k * ratio);
      const g = canvas.getContext("2d");
      if (!g) return;
      g.fillStyle = "#FFFFFF";
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      // Blueprint colours for the dark page: the drawing's dark lines become light cyan on deep teal.
      const picture = g.getImageData(0, 0, canvas.width, canvas.height);
      const px = picture.data;
      for (let i = 0; i < px.length; i += 4) {
        const ink = 1 - (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) / 255;
        const k = Math.min(1, ink * 1.25);
        px[i] = 13 + (150 - 13) * k;
        px[i + 1] = 40 + (236 - 40) * k;
        px[i + 2] = 52 + (228 - 52) * k;
      }
      g.putImageData(picture, 0, 0);
      made = new THREE.CanvasTexture(canvas);
      made.colorSpace = THREE.SRGBColorSpace;
      made.anisotropy = 8;
      setTexture(made);
    };
    img.src = src;
    return () => {
      gone = true;
      made?.dispose();
    };
  }, [src, ratio]);
  return texture;
}

/** A floor as its flat plan picture. `size`: the floor of a picture with its own proportions; left out, the building's. */
function FloorSlab({ src, size = [FLOOR.width, FLOOR.depth] }: { src: string; size?: Vec2 }) {
  const [width, depth] = size;
  const texture = usePlanTexture(src, depth / width);
  return (
    <group>
      <mesh position={[0, -0.26, 0]} raycast={noRaycast}>
        <boxGeometry args={[width + 0.5, 0.5, depth + 0.5]} />
        <meshStandardMaterial color="#12303B" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0} raycast={noRaycast}>
        <planeGeometry args={[width, depth]} />
        {/* A new material when the drawing arrives, so the shader is built with the picture. */}
        {texture ? (
          <meshBasicMaterial key="plan" map={texture} toneMapped={false} />
        ) : (
          <meshBasicMaterial key="plain" color="#0D2834" />
        )}
      </mesh>
      {/* Low outer wall of the floor. */}
      {(
        [
          [0, -depth / 2, width, 0.08],
          [0, depth / 2, width, 0.08],
          [-width / 2, 0, 0.08, depth],
          [width / 2, 0, 0.08, depth],
        ] as const
      ).map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, 0.3, z]} raycast={noRaycast}>
          <boxGeometry args={[w, 0.6, d]} />
          <meshStandardMaterial color="#7FD8D0" transparent opacity={0.28} />
        </mesh>
      ))}
    </group>
  );
}

interface PickProps {
  item: Item;
  selected: boolean;
  onSelect: (key: string) => void;
}

const usePick = ({ item, onSelect }: PickProps) => ({
  onClick: (e: ThreeEvent<MouseEvent>) => {
    // A drag that turns the view is not a click.
    if (e.delta > 5) return;
    e.stopPropagation();
    onSelect(item.key);
  },
  onPointerOver: (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    document.body.style.cursor = "pointer";
  },
  onPointerOut: () => {
    document.body.style.cursor = "";
  },
});

function Zone({
  item,
  selected,
  onSelect,
  dim,
  label,
  onOpen,
}: PickProps & { dim: boolean; label: boolean; onOpen?: () => void }) {
  // A zone of a saved layout carries its own outline; a drawn zone is found by its key.
  const zone = useMemo(() => {
    const drawn = zoneOf(item.key);
    if (!item.points) return drawn!;
    return { label: item.name, color: item.color ?? drawn?.color ?? "#5B7A89", points: item.points, centre: item.at };
  }, [item.key, item.points, item.name, item.color, item.at]);
  const pick = usePick({ item, selected, onSelect });
  const [hover, setHover] = useState(false);
  const shape = useMemo(
    () =>
      new THREE.Shape(zone.points.map(([x, z]) => new THREE.Vector2(x, -z))),
    [zone],
  );
  const walls = useMemo(
    () =>
      zone.points.map((a, i) => {
        const b = zone.points[(i + 1) % zone.points.length];
        return {
          mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Vec2,
          length: Math.hypot(b[0] - a[0], b[1] - a[1]),
          angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
        };
      }),
    [zone],
  );
  const height = selected ? 0.9 : 0.45;
  return (
    <group>
      <mesh
        rotation-x={-Math.PI / 2}
        position-y={0.015}
        {...pick}
        onPointerOver={(e) => {
          pick.onPointerOver(e);
          setHover(true);
        }}
        onPointerOut={() => {
          pick.onPointerOut();
          setHover(false);
        }}
      >
        <shapeGeometry args={[shape]} />
        <meshBasicMaterial
          color={zone.color}
          transparent
          opacity={selected ? 0.55 : hover ? 0.34 : dim ? 0.06 : 0.2}
          depthWrite={false}
        />
      </mesh>
      {walls.map((w, i) => (
        <mesh
          key={i}
          position={[w.mid[0], height / 2, w.mid[1]]}
          rotation-y={-w.angle}
          raycast={noRaycast}
        >
          <boxGeometry args={[w.length, height, 0.035]} />
          <meshBasicMaterial
            color={zone.color}
            transparent
            opacity={selected ? 0.5 : dim ? 0.1 : 0.26}
            depthWrite={false}
          />
        </mesh>
      ))}
      {label || selected ? (
        <group position={[zone.centre[0], 0, zone.centre[1]]}>
          <Tag
            y={selected ? 1.5 : 1.0}
            title={zone.label}
            lines={[item.value, item.humidity ?? ""]}
            color={zone.color}
            strong={selected}
            onOpen={selected ? onOpen : undefined}
            testId="t3-zone-popup"
          />
        </group>
      ) : null}
    </group>
  );
}

/** Blue ring on the floor under the selected thing. */
function Ring({ radius }: { radius: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current)
      ref.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 4) * 0.06);
  });
  return (
    <mesh
      ref={ref}
      rotation-x={-Math.PI / 2}
      position-y={0.03}
      raycast={noRaycast}
    >
      <ringGeometry args={[radius, radius + 0.09, 40]} />
      <meshBasicMaterial
        color={SELECTED_COLOR}
        transparent
        opacity={0.95}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function Led({
  position,
  color,
  size = 0.06,
}: {
  position: [number, number, number];
  color: string;
  size?: number;
}) {
  return (
    <mesh position={position} raycast={noRaycast}>
      <sphereGeometry args={[size, 12, 12]} />
      <meshBasicMaterial color={color} toneMapped={false} />
    </mesh>
  );
}

const BODY = "#D7DEE4";
const DARK = "#27343D";

function Shape({ item, selected }: { item: Item; selected: boolean }) {
  const led = TONE_COLOR[item.tone];
  const body = selected ? "#BFD6FF" : BODY;
  const fan = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    // The fan turns only while the unit reads ON.
    if (fan.current && item.tone === "good") fan.current.rotation.z += dt * 6;
  });
  switch (item.shape) {
    case "cassette":
      return (
        <group position-y={0.95}>
          <mesh>
            <boxGeometry args={[0.6, 0.12, 0.6]} />
            <meshStandardMaterial color={body} />
          </mesh>
          <mesh position-y={-0.065} raycast={noRaycast}>
            <boxGeometry args={[0.36, 0.02, 0.36]} />
            <meshStandardMaterial color={DARK} />
          </mesh>
          <Led position={[0.24, -0.08, 0.24]} color={led} />
        </group>
      );
    case "cabinet":
      return (
        <group>
          <mesh position-y={0.43}>
            <boxGeometry args={[0.42, 0.86, 0.42]} />
            <meshStandardMaterial color={selected ? "#9FC1FF" : "#3D4C57"} />
          </mesh>
          <mesh position={[0, 0.5, 0.215]} raycast={noRaycast}>
            <boxGeometry args={[0.3, 0.3, 0.01]} />
            <meshStandardMaterial color="#10181D" />
          </mesh>
          <Led position={[0, 0.78, 0.22]} color={led} />
        </group>
      );
    case "meter":
      return (
        <group>
          <mesh position-y={0.3} raycast={noRaycast}>
            <cylinderGeometry args={[0.03, 0.03, 0.6, 8]} />
            <meshStandardMaterial color={DARK} />
          </mesh>
          <mesh position-y={0.85}>
            <boxGeometry args={[0.44, 0.56, 0.16]} />
            <meshStandardMaterial color={selected ? "#9FC1FF" : "#4A5A66"} />
          </mesh>
          <mesh position={[0, 0.93, 0.085]} raycast={noRaycast}>
            <boxGeometry args={[0.32, 0.2, 0.01]} />
            <meshBasicMaterial color="#9EF3E9" toneMapped={false} />
          </mesh>
          <Led position={[0.14, 0.68, 0.09]} color={led} size={0.035} />
        </group>
      );
    case "ahu":
      return (
        <group>
          <mesh position-y={0.34}>
            <boxGeometry args={[1.0, 0.62, 0.6]} />
            <meshStandardMaterial color={body} />
          </mesh>
          <mesh ref={fan} position={[-0.2, 0.36, 0.31]} raycast={noRaycast}>
            <circleGeometry args={[0.2, 6]} />
            <meshStandardMaterial color={DARK} />
          </mesh>
          <mesh position={[0.3, 0.72, 0]} raycast={noRaycast}>
            <boxGeometry args={[0.3, 0.16, 0.4]} />
            <meshStandardMaterial color="#9AA7B1" />
          </mesh>
          <Led position={[0.36, 0.5, 0.31]} color={led} />
        </group>
      );
    case "csu":
      return (
        <group>
          <mesh position-y={0.32}>
            <boxGeometry args={[0.8, 0.6, 0.55]} />
            <meshStandardMaterial color={body} />
          </mesh>
          {[-0.14, 0.14].map((z) => (
            <mesh
              key={z}
              position={[0.55, 0.3, z]}
              rotation-z={Math.PI / 2}
              raycast={noRaycast}
            >
              <cylinderGeometry args={[0.05, 0.05, 0.32, 10]} />
              <meshStandardMaterial color={z < 0 ? "#3B82F6" : "#F97316"} />
            </mesh>
          ))}
          <Led position={[-0.28, 0.5, 0.285]} color={led} />
        </group>
      );
    case "purifier":
      return (
        <group>
          <mesh position-y={0.28}>
            <cylinderGeometry args={[0.14, 0.16, 0.55, 18]} />
            <meshStandardMaterial color={body} />
          </mesh>
          <mesh position-y={0.57} rotation-x={-Math.PI / 2} raycast={noRaycast}>
            <ringGeometry args={[0.07, 0.13, 20]} />
            <meshBasicMaterial
              color={led}
              toneMapped={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      );
    case "detector":
      return (
        <group>
          <mesh position-y={0.05}>
            <cylinderGeometry args={[0.2, 0.22, 0.1, 20]} />
            <meshStandardMaterial color={selected ? "#9FC1FF" : "#3D4C57"} />
          </mesh>
          <Led position={[0, 0.14, 0]} color={led} size={0.08} />
        </group>
      );
    case "panel":
      // An electrical distribution panel: a two-door cabinet with a meter window.
      return (
        <group>
          <mesh position-y={0.4}>
            <boxGeometry args={[0.62, 0.8, 0.26]} />
            <meshStandardMaterial color={selected ? "#9FC1FF" : "#8C99A4"} />
          </mesh>
          <mesh position={[0, 0.4, 0.133]} raycast={noRaycast}>
            <boxGeometry args={[0.012, 0.74, 0.008]} />
            <meshStandardMaterial color={DARK} />
          </mesh>
          <mesh position={[-0.15, 0.6, 0.134]} raycast={noRaycast}>
            <boxGeometry args={[0.2, 0.12, 0.01]} />
            <meshBasicMaterial color="#9EF3E9" toneMapped={false} />
          </mesh>
          <Led position={[0.16, 0.64, 0.14]} color={led} size={0.035} />
        </group>
      );
    case "generator":
      return (
        <group>
          <mesh position-y={0.32}>
            <boxGeometry args={[1.15, 0.52, 0.5]} />
            <meshStandardMaterial color={selected ? "#9FC1FF" : "#B08A3C"} />
          </mesh>
          <mesh position-y={0.04} raycast={noRaycast}>
            <boxGeometry args={[1.25, 0.08, 0.56]} />
            <meshStandardMaterial color={DARK} />
          </mesh>
          <mesh position={[-0.42, 0.74, 0]} raycast={noRaycast}>
            <cylinderGeometry args={[0.05, 0.05, 0.34, 12]} />
            <meshStandardMaterial color="#59636D" />
          </mesh>
          <Led position={[0.42, 0.46, 0.26]} color={led} size={0.045} />
        </group>
      );
    case "btu":
      // A flow and energy meter on its pipe.
      return (
        <group>
          <mesh position-y={0.3} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.09, 0.09, 0.95, 16]} />
            <meshStandardMaterial color={selected ? "#9FC1FF" : "#3B82C4"} />
          </mesh>
          {[-0.36, 0.36].map((x) => (
            <mesh key={x} position={[x, 0.14, 0]} raycast={noRaycast}>
              <boxGeometry args={[0.05, 0.28, 0.16]} />
              <meshStandardMaterial color={DARK} />
            </mesh>
          ))}
          <mesh position-y={0.52}>
            <boxGeometry args={[0.3, 0.22, 0.2]} />
            <meshStandardMaterial color={body} />
          </mesh>
          <mesh position={[0, 0.54, 0.103]} raycast={noRaycast}>
            <boxGeometry args={[0.2, 0.1, 0.006]} />
            <meshBasicMaterial color="#9EF3E9" toneMapped={false} />
          </mesh>
          <Led position={[0.11, 0.45, 0.105]} color={led} size={0.025} />
        </group>
      );
    case "box":
      return (
        <group>
          <mesh position-y={0.25}>
            <boxGeometry args={[0.44, 0.5, 0.36]} />
            <meshStandardMaterial color={body} />
          </mesh>
          <Led position={[0.14, 0.4, 0.19]} color={led} size={0.04} />
        </group>
      );
    default:
      return null;
  }
}

/** Glass walls of a room, with its outline; never takes a click. */
function Glass({ size, color }: { size: Vec2; color: string }) {
  const box = useMemo(() => new THREE.BoxGeometry(size[0], ROOM_HEIGHT, size[1]), [size]);
  const edges = useMemo(() => new THREE.EdgesGeometry(box), [box]);
  return (
    <group position-y={ROOM_HEIGHT / 2}>
      <mesh geometry={box} raycast={noRaycast}>
        <meshStandardMaterial color="#BFEFEA" transparent opacity={0.1} depthWrite={false} />
      </mesh>
      <lineSegments geometry={edges} raycast={noRaycast}>
        <lineBasicMaterial color={color} />
      </lineSegments>
    </group>
  );
}

/** A room: a glass box with a floor pad that takes the click; the equipment inside stays clickable. */
function Room({ item, selected, onSelect, label, onOpen }: PickProps & { label: boolean; onOpen?: () => void }) {
  const pick = usePick({ item, selected, onSelect });
  const size = item.size ?? [2, 1.5];
  const color = selected ? SELECTED_COLOR : "#2A8C8C";
  // Racks, as decoration only: the Server Room and Battery Room have no device of their own to draw.
  const server = item.key === "room:serverRoom";
  const racks = server ? [-0.36, -0.12, 0.12, 0.36] : item.key === "room:batteryRoom" ? [-0.3, 0, 0.3] : [];
  return (
    <group position={[item.at[0], 0, item.at[1]]}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.03} {...pick}>
        <planeGeometry args={size} />
        <meshBasicMaterial color={color} transparent opacity={selected ? 0.5 : 0.22} depthWrite={false} />
      </mesh>
      <Glass size={size} color={color} />
      {racks.map((x) => (
        <mesh key={x} position={[x * size[0], server ? 0.3 : 0.16, size[1] * 0.2]} raycast={noRaycast}>
          <boxGeometry args={server ? [0.26, 0.6, 0.36] : [0.34, 0.32, 0.22]} />
          <meshStandardMaterial color="#2B3840" />
        </mesh>
      ))}
      {label || selected ? <Tag y={ROOM_HEIGHT + 0.55} title={item.name} lines={[item.value, item.humidity ?? "", item.hydrogen ?? ""]} color={color} strong={selected} onOpen={selected ? onOpen : undefined} testId="t3-zone-popup" /> : null}
    </group>
  );
}

function Equipment({
  item,
  selected,
  onSelect,
  label,
  size = 1,
}: PickProps & { label: boolean; /** Its size on a floor whose people are smaller or larger than the 5th floor's. */ size?: number }) {
  const pick = usePick({ item, selected, onSelect });
  const tall =
    item.shape === "cassette"
      ? 1.45
      : item.shape === "meter"
        ? 1.5
        : item.shape === "detector"
          ? 0.6
          : 1.25;
  return (
    <group
      position={[item.at[0], item.placed ? 0 : 0.08, item.at[1]]}
      scale={size}
      {...pick}
    >
      <Shape item={item} selected={selected} />
      {selected ? (
        <Ring
          radius={item.shape === "ahu" || item.shape === "csu" ? 0.75 : 0.42}
        />
      ) : null}
      {label || selected ? (
        <Tag
          y={tall}
          title={item.name}
          lines={[item.state, selected ? item.value : ""]}
          color={selected ? SELECTED_COLOR : TONE_COLOR[item.tone]}
          strong={selected}
        />
      ) : null}
    </group>
  );
}

/** The strip in front of the floor for equipment whose place on the plan is not known yet. */
function Dock({ count, z = DOCK.z }: { count: number; z?: number }) {
  if (!count) return null;
  const width = count * 1.28 + 0.8;
  return (
    <group position={[0, 0, z]}>
      <mesh position-y={0.04} raycast={noRaycast}>
        <boxGeometry args={[width, 0.08, 1.7]} />
        <meshStandardMaterial color="#0F2C38" />
      </mesh>
    </group>
  );
}

const SHIRTS = ["#3B82F6", "#F59E0B", "#10B981", "#EC4899", "#8B5CF6", "#EF4444", "#14B8A6", "#F97316", "#E2E8F0", "#0EA5E9"];

/**
 * Turn, zoom and pan with the mouse. Moves smoothly (2 to 3 seconds) to the whole building, to an
 * open floor, or to a selected thing on the floor.
 */
function Rig({ focus, resetTick, floor, paused, reach = 1 }: { focus: Vec2 | null; resetTick: number; floor: number | null; paused?: boolean; /** How much farther back the whole of the open floor is seen from: above 1 for a floor deeper than the building's. */ reach?: number }) {
  const get = useThree((s) => s.get);
  const wasPaused = useRef(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the controls object of drei
  const controls = useRef<any>(null);
  const goal = useRef<{ position: THREE.Vector3; target: THREE.Vector3; speed: number } | null>(null);
  const fx = focus?.[0];
  const fz = focus?.[1];
  useEffect(() => {
    // The sign-in journey moves the camera itself; this rig takes over again, from where the camera is, when it ends.
    if (paused) {
      wasPaused.current = true;
      goal.current = null;
      return;
    }
    if (wasPaused.current) {
      wasPaused.current = false;
      const camera = get().camera;
      controls.current?.target.copy(camera.position).add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(6));
    }
    if (floor === null) goal.current = { position: OVERVIEW_POSITION.clone(), target: OVERVIEW_TARGET.clone(), speed: 1.7 };
    else {
      const up = new THREE.Vector3(0, floorY(floor), 0);
      goal.current =
        fx === undefined || fz === undefined
          ? { position: HOME_POSITION.clone().sub(HOME_TARGET).multiplyScalar(reach).add(HOME_TARGET).add(up), target: HOME_TARGET.clone().add(up), speed: 1.7 }
          : { position: new THREE.Vector3(fx, 9, fz + 10.5).add(up), target: new THREE.Vector3(fx, 0.3, fz).add(up), speed: 4 };
    }
  }, [fx, fz, resetTick, floor, paused, get, reach]);
  useFrame((state, dt) => {
    const g = goal.current;
    const c = controls.current;
    // Back to the normal lens after the wider one of the journey.
    const camera = state.camera as THREE.PerspectiveCamera;
    if (!paused && Math.abs(camera.fov - 38) > 0.05) {
      camera.fov += (38 - camera.fov) * (1 - Math.exp(-dt * 2));
      camera.updateProjectionMatrix();
    }
    if (!g || !c) return;
    const k = 1 - Math.exp(-dt * g.speed);
    state.camera.position.lerp(g.position, k);
    c.target.lerp(g.target, k);
    c.update();
    if (state.camera.position.distanceTo(g.position) < 0.03) goal.current = null;
  });
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enabled={!paused}
      enableDamping
      // The wheel zooms towards the point under the cursor, not the middle of the view.
      zoomToCursor
      maxPolarAngle={Math.PI / 2.05}
      minDistance={3}
      maxDistance={150}
      // The user's own move ends an automatic one.
      onStart={() => {
        goal.current = null;
      }}
    />
  );
}

export interface SceneProps {
  /** The time of day in India, which sets the sky and the light of the building overview. */
  daytime: DayMode;
  items: Item[];
  selected: string | null;
  system: SystemId;
  onSelect: (key: string | null) => void;
  /** Floor Overview: a press on the pop-up of the selected zone or room opens its details and charts. */
  onOpen?: (key: string) => void;
  resetTick: number;
  /** The open floor; null shows the whole building. */
  floor: number | null;
  /** True once the move to the open floor has ended: its labels and clicks are on. */
  ready: boolean;
  onFloor: (n: number) => void;
  /** Security Mode ON: the floors are marked as restricted (the page refuses to open them). */
  locked?: boolean;
  /** Floors this user may not open (a visitor: all but Floor 5): marked as restricted. */
  shut?: number[];
  /** The 4th floor: the picture of its plan as its page of the main dashboard has it; left out, the first drawing. */
  planImage?: string;
  /** The sign-in journey: while it is on, the ground-floor lobby is drawn and the camera is the user's eyes. */
  journey?: Journey;
  /** A floor with a picture of its own: the ground it stands on, with its 3D model when it has one (ground.ts). Left out, the building's own plan. */
  ground?: Ground | null;
  /** The lines of that floor's plan. */
  lines?: FloorModelView["lines"];
  /** The levels of the floors added from the main dashboard: drawn, lit and peopled in the overview as the 4th floor is. */
  added?: number[];
}

/**
 * A floor with a BMS view: zones, rooms, equipment and, on the 5th floor, its furniture and people.
 * The 4th floor is drawn from its own plan; its furniture is not modelled.
 */
const NO_ITEMS: SceneProps["items"] = [];
const noSelect = () => {};

function LiveFloor({ items, selected, system, onSelect, onOpen, ready, floor, planImage, ground, lines }: Pick<SceneProps, "items" | "selected" | "system" | "onSelect" | "onOpen" | "ready" | "planImage" | "ground" | "lines"> & { floor: number }) {
  const five = floor === LIVE_FLOOR;
  const focused = items.filter((i) => i.system === system);
  // Labels of a whole system are shown only while they stay few; else only the selected thing's.
  // A zone or a room shows its readings only in the pop-up of the selected one.
  const showSystemLabels = ready && system !== "overview" && focused.length <= 9;
  const unplaced = items.filter((i) => !i.placed).length;
  const select = (key: string) => onSelect(key);
  // A floor with a 3D model is built from it: its own rooms, walls, furniture and people.
  const model = ground?.model;
  const own = planImage && ground && !model ? ground : null;
  const places = useMemo(() => items.filter((i) => i.placed && i.shape !== "zone" && i.shape !== "room").map((i) => i.at), [items]);
  const size = ground ? Math.min(1.1, Math.max(0.65, ground.body)) : 1;
  return (
    <group position-y={floorY(floor)}>
      {ground && model ? <GeneratedFloor ground={ground as Ground & { model: FloorModel }} lines={lines ?? null} equipment={places} /> : own ? <group position={[own.picture.at[0], 0, own.picture.at[1]]}><FloorSlab key={own.picture.size.join()} src={planImage as string} size={own.picture.size} /></group> : <FloorSlab src={planImage ?? (five ? "/dashboard/floorplan-base.svg" : FLOOR4_PLAN_IMAGE)} />}
      <Dock count={unplaced} z={ground?.dockZ} />
      {(five ? AHU_ROOMS : []).map((r) => (
        <group key={r.key} position={[r.at[0], 0, r.at[1]]}>
          <Glass size={r.size} color="#5EF2E4" />
        </group>
      ))}
      {items.map((item) => {
        const isSelected = item.key === selected;
        // A thing of the 4th floor with nothing mapped has nothing to open.
        const open = system === "overview" && onOpen && item.mapped !== false ? () => onOpen(item.key) : undefined;
        if (item.shape === "zone") return <Zone key={item.key} item={item} selected={isSelected} onSelect={select} dim={!(system === "overview" || system === "zones") && !isSelected} label={false} onOpen={open} />;
        if (item.shape === "room") return <Room key={item.key} item={item} selected={isSelected} onSelect={select} label={false} onOpen={open} />;
        return <Equipment key={item.key} item={item} selected={isSelected} onSelect={select} label={showSystemLabels && item.system === system && !selected} size={size} />;
      })}
      {/* Two people on every corridor, each keeping to one side; the same size as the people at the tables. */}
      {(planImage || model ? [] : five ? WALKS : WALKS_4).flatMap((path, i) =>
        [0, 1].map((k) => (
          <Figure key={`${i}-${k}`} path={path} speed={0.36 + ((i + k) % 3) * 0.08} offset={i * 2.3 + k * 5.1} side={k ? 0.09 : -0.09} shirt={SHIRTS[(i * 2 + k) % SHIRTS.length]} scale={PERSON_SCALE} />
        )),
      )}
      {/* Furniture and people of the zones, where the plan draws tables and chairs. */}
      {/* A floor's furniture and people stand where its first plan picture draws them; with a picture of the user's own, none are drawn. */}
      {planImage || model ? null : five ? <Floor5Life /> : <Floor4Life />}
    </group>
  );
}

/** The 3D building: nine floors; the open floor is the monitored Floor 5 or a floor under development. */
export default function Scene({ items, selected, system, onSelect, onOpen, resetTick, floor, ready, onFloor, locked, shut, journey, daytime, planImage, ground, lines, added }: SceneProps) {
  const walking = !!journey && inLobby(journey.phase);
  const focus = isMonitored(floor) ? (items.find((i) => i.key === selected)?.at ?? null) : null;
  const layer = useRef<HTMLDivElement>(null);
  return (
    <>
      <Canvas camera={{ position: OVERVIEW_POSITION.toArray(), fov: 38, near: 0.1, far: 400 }} dpr={[1, 1.75]} gl={{ antialias: true, alpha: true }} onPointerMissed={() => onSelect(null)}>
        <TagLayer.Provider value={layer as RefObject<HTMLElement>}>
          {/* The scene's three lights and, in the overview, the sky of the time of day. On an open floor and in the reception the lights are as they always were. */}
          <DayNight mode={daytime} overview={floor === null} lit={floor === null && (!walking || journey?.phase === "approach")} groundY={floorY(1) - 0.54} added={added} />
          <gridHelper args={[200, 100, "#1D4A58", "#12313C"]} position-y={floorY(floor ?? 1) - 0.56} raycast={noRaycast} />
          {/* During the journey the entrance level is the lobby itself, so its glass shell is not drawn. */}
          {FLOORS.map((n) => (walking && n === RECEPTION_FLOOR ? null : <FloorShell key={n} n={n} open={floor} onOpen={onFloor} locked={locked || (shut?.includes(n) ?? false)} inert={walking} />))}
          {walking && journey ? (
            <>
              <GroundLobby journey={journey} />
              <Walker phase={journey.phase} dest={journey.dest} moving={journey.moving} jump={journey.jump} onArrive={journey.arrive} />
            </>
          ) : null}
          {/* Whole building: the grounds round it. */}
          <Campus y={floorY(1) - 0.54} show={floor === null} />
          {/* Whole building: the name board on the roof. */}
          {floor === null ? <RoofSign /> : null}
          {floor === null ? <RoofVents /> : null}
          {/* Whole building: the staff of the 5th floor are seen through its facade. */}
          {floor === null ? <OfficePeople /> : null}
          {/* The 4th floor has the same people at its windows as the 5th. */}
          {floor === null && isLevel(LAYOUT_FLOOR) ? <OfficePeople floor={LAYOUT_FLOOR} /> : null}
          {/* So has every added floor. */}
          {floor === null ? (added ?? []).map((n) => <OfficePeople key={n} floor={n} />) : null}
          {/* An added floor is drawn once its own picture is read: never over another floor's. */}
          {floor !== null && isMonitored(floor) && (floor === LIVE_FLOOR || floor === LAYOUT_FLOOR || (isLayoutFloor(floor) && planImage)) ? <LiveFloor key={floor} floor={floor} items={items} selected={selected} system={system} onSelect={onSelect} onOpen={onOpen} ready={ready} planImage={planImage} ground={ground} lines={lines} /> : null}
          {floor === RECEPTION_FLOOR ? <ReceptionFloor /> : null}
          {/* A floor whose dashboard was deleted: the floor itself (its picture), with nothing that is monitored on it. */}
          {floor !== null && hasNoDashboard(floor) && (floor === LIVE_FLOOR || floor === LAYOUT_FLOOR || planImage) ? <LiveFloor key={`bare-${floor}`} floor={floor} items={NO_ITEMS} selected={null} system="overview" onSelect={noSelect} ready={ready} planImage={planImage} /> : null}
          {floor !== null && !isMonitored(floor) && !hasNoDashboard(floor) && floor !== RECEPTION_FLOOR ? <ConstructionFloor key={floor} n={floor} /> : null}
          <Rig focus={focus} resetTick={resetTick} floor={floor} paused={walking} reach={floor !== null && ground ? Math.max(1, ground.depth / 15) : 1} />
        </TagLayer.Provider>
      </Canvas>
      <div ref={layer} className="t3-labels" />
    </>
  );
}
