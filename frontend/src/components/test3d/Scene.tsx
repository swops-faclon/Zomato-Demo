"use client";

import { Html, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import * as THREE from "three";
import {
  DOCK,
  FLOOR,
  AHU_ROOMS,
  ROOM_HEIGHT,
  SELECTED_COLOR,
  TONE_COLOR,
  WALKS,
  ZONES,
  type Item,
  type SystemId,
  type Vec2,
} from "./model";

const HOME_POSITION = new THREE.Vector3(1, 29, 32);
const HOME_TARGET = new THREE.Vector3(1, 0, 2.4);
/** Meshes that must never take a click (glass, people, decoration). */
const noRaycast = () => null;

/** The plan drawing of the main dashboard as a texture, drawn large so it stays sharp when zoomed. */
function usePlanTexture() {
  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let made: THREE.Texture | null = null;
    let gone = false;
    const img = new Image();
    img.onload = () => {
      if (gone) return;
      const canvas = document.createElement("canvas");
      canvas.width = 2452;
      canvas.height = 1004;
      const g = canvas.getContext("2d");
      if (!g) return;
      g.fillStyle = "#EDF1F4";
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      made = new THREE.CanvasTexture(canvas);
      made.colorSpace = THREE.SRGBColorSpace;
      made.anisotropy = 8;
      setTexture(made);
    };
    img.src = "/dashboard/floorplan-base.svg";
    return () => {
      gone = true;
      made?.dispose();
    };
  }, []);
  return texture;
}

function FloorSlab() {
  const texture = usePlanTexture();
  return (
    <group>
      <mesh position={[0, -0.26, 0]} raycast={noRaycast}>
        <boxGeometry args={[FLOOR.width + 0.5, 0.5, FLOOR.depth + 0.5]} />
        <meshStandardMaterial color="#12303B" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0} raycast={noRaycast}>
        <planeGeometry args={[FLOOR.width, FLOOR.depth]} />
        {/* A new material when the drawing arrives, so the shader is built with the picture. */}
        {texture ? (
          <meshBasicMaterial key="plan" map={texture} toneMapped={false} />
        ) : (
          <meshBasicMaterial key="plain" color="#DDE4E9" />
        )}
      </mesh>
      {/* Low outer wall of the floor. */}
      {(
        [
          [0, -FLOOR.depth / 2, FLOOR.width, 0.08],
          [0, FLOOR.depth / 2, FLOOR.width, 0.08],
          [-FLOOR.width / 2, 0, 0.08, FLOOR.depth],
          [FLOOR.width / 2, 0, 0.08, FLOOR.depth],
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

/** The layer the text tags are put in: a div over the canvas that this page owns. */
const TagLayer = createContext<RefObject<HTMLElement> | undefined>(undefined);

/** A small text tag standing over a thing in the scene. */
function Tag({
  y,
  title,
  lines,
  color,
  strong,
}: {
  y: number;
  title: string;
  lines?: string[];
  color: string;
  strong?: boolean;
}) {
  const layer = useContext(TagLayer);
  return (
    <Html
      position={[0, y, 0]}
      center
      zIndexRange={[5, 0]}
      style={{ pointerEvents: "none" }}
      portal={layer}
    >
      <div
        className={`t3-tag${strong ? " t3-tag-strong" : ""}`}
        style={{ borderColor: color }}
      >
        <b style={{ color }}>{title}</b>
        {lines?.filter(Boolean).map((line) => (
          <span key={line}>{line}</span>
        ))}
      </div>
    </Html>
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
}: PickProps & { dim: boolean; label: boolean }) {
  const zone = ZONES.find((z) => `zone:${z.id}` === item.key)!;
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
            lines={[item.value]}
            color={zone.color}
            strong={selected}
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
function Room({ item, selected, onSelect, label }: PickProps & { label: boolean }) {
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
      {label || selected ? <Tag y={ROOM_HEIGHT + 0.55} title={item.name} lines={[item.value]} color={color} strong={selected} /> : null}
    </group>
  );
}

function Equipment({
  item,
  selected,
  onSelect,
  label,
}: PickProps & { label: boolean }) {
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
function Dock({ count }: { count: number }) {
  const layer = useContext(TagLayer);
  if (!count) return null;
  const width = count * 1.28 + 0.8;
  return (
    <group position={[0, 0, DOCK.z]}>
      <mesh position-y={0.04} raycast={noRaycast}>
        <boxGeometry args={[width, 0.08, 1.7]} />
        <meshStandardMaterial color="#0F2C38" />
      </mesh>
      <Html
        position={[0, 0.1, 1.25]}
        center
        zIndexRange={[5, 0]}
        style={{ pointerEvents: "none" }}
        portal={layer}
      >
        <div className="t3-dock-note">
          Energy meters: their places are not on the floor plan yet
        </div>
      </Html>
    </group>
  );
}

const SHIRTS = [
  "#3B82F6",
  "#F59E0B",
  "#10B981",
  "#EC4899",
  "#8B5CF6",
  "#EF4444",
  "#14B8A6",
  "#F97316",
];

/** A walking figure. Decoration only: it reads no sensor and takes no click. */
function Limb({
  x,
  top,
  length,
  color,
}: {
  x: number;
  top: number;
  length: number;
  color: string;
}) {
  // The limb hangs from its top end, so it swings from the hip or the shoulder.
  return (
    <group position={[x, top, 0]}>
      <mesh position-y={-length / 2} raycast={noRaycast}>
        <boxGeometry args={[0.07, length, 0.07]} />
        <meshStandardMaterial color={color} />
      </mesh>
    </group>
  );
}

function Person({
  path,
  speed,
  offset,
  shirt,
}: {
  path: Vec2[];
  speed: number;
  offset: number;
  shirt: string;
}) {
  const group = useRef<THREE.Group>(null);
  const lengths = useMemo(
    () =>
      path
        .slice(1)
        .map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1])),
    [path],
  );
  const total = useMemo(() => lengths.reduce((a, b) => a + b, 0), [lengths]);
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g || !total) return;
    const t = clock.elapsedTime;
    // There and back along the path.
    const lap = (t * speed + offset) % (2 * total);
    const back = lap > total;
    let d = back ? 2 * total - lap : lap;
    let i = 0;
    while (i < lengths.length - 1 && d > lengths[i]) d -= lengths[i++];
    const [a, b] = [path[i], path[i + 1]];
    const k = lengths[i] ? d / lengths[i] : 0;
    g.position.set(
      a[0] + (b[0] - a[0]) * k,
      Math.abs(Math.sin(t * 7 + offset)) * 0.015,
      a[1] + (b[1] - a[1]) * k,
    );
    g.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]) + (back ? Math.PI : 0);
    // Children 2 to 5 are the two legs and the two arms.
    const swing = Math.sin(t * 7 + offset) * 0.55;
    [swing, -swing, -swing * 0.8, swing * 0.8].forEach((angle, n) => {
      const part = g.children[n + 2];
      if (part) part.rotation.x = angle;
    });
  });
  return (
    <group ref={group} scale={0.62}>
      <mesh position-y={0.68} raycast={noRaycast}>
        <capsuleGeometry args={[0.12, 0.3, 4, 10]} />
        <meshStandardMaterial color={shirt} />
      </mesh>
      <mesh position-y={1.05} raycast={noRaycast}>
        <sphereGeometry args={[0.1, 14, 14]} />
        <meshStandardMaterial color="#E8BE9C" />
      </mesh>
      <Limb x={-0.07} top={0.48} length={0.48} color="#2B3640" />
      <Limb x={0.07} top={0.48} length={0.48} color="#2B3640" />
      <Limb x={-0.18} top={0.84} length={0.36} color={shirt} />
      <Limb x={0.18} top={0.84} length={0.36} color={shirt} />
    </group>
  );
}

/** Turn, zoom and pan with the mouse; moves smoothly to a selected thing or back to the whole floor. */
function Rig({ focus, resetTick }: { focus: Vec2 | null; resetTick: number }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the controls object of drei
  const controls = useRef<any>(null);
  const goal = useRef<{
    position: THREE.Vector3;
    target: THREE.Vector3;
  } | null>(null);
  const fx = focus?.[0];
  const fz = focus?.[1];
  useEffect(() => {
    goal.current =
      fx === undefined || fz === undefined
        ? { position: HOME_POSITION.clone(), target: HOME_TARGET.clone() }
        : {
            position: new THREE.Vector3(fx, 7.5, fz + 8.5),
            target: new THREE.Vector3(fx, 0.3, fz),
          };
  }, [fx, fz, resetTick]);
  useFrame((state, dt) => {
    const g = goal.current;
    const c = controls.current;
    if (!g || !c) return;
    const k = 1 - Math.exp(-dt * 4);
    state.camera.position.lerp(g.position, k);
    c.target.lerp(g.target, k);
    c.update();
    if (state.camera.position.distanceTo(g.position) < 0.03)
      goal.current = null;
  });
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      maxPolarAngle={Math.PI / 2.15}
      minDistance={3}
      maxDistance={60}
      // The user's own move ends an automatic one.
      onStart={() => {
        goal.current = null;
      }}
    />
  );
}

export interface SceneProps {
  items: Item[];
  selected: string | null;
  system: SystemId;
  onSelect: (key: string | null) => void;
  resetTick: number;
}

/** The 3D floor: zones, rooms, equipment and walking people. */
export default function Scene({
  items,
  selected,
  system,
  onSelect,
  resetTick,
}: SceneProps) {
  const focus = items.find((i) => i.key === selected)?.at ?? null;
  const focused = items.filter((i) => i.system === system);
  // Labels of a whole system are shown only while they stay few; else only the selected thing's.
  const showSystemLabels = system !== "overview" && focused.length <= 9;
  const zoneLabels = system === "overview" || system === "zones";
  const unplaced = items.filter((i) => !i.placed).length;
  const select = (key: string) => onSelect(key);
  const layer = useRef<HTMLDivElement>(null);
  return (
    <>
      <Canvas
        camera={{
          position: HOME_POSITION.toArray(),
          fov: 38,
          near: 0.1,
          far: 200,
        }}
        dpr={[1, 1.75]}
        gl={{ antialias: true, alpha: true }}
        onPointerMissed={() => onSelect(null)}
      >
        <TagLayer.Provider value={layer as RefObject<HTMLElement>}>
          <ambientLight intensity={1.5} />
          <directionalLight position={[8, 16, 10]} intensity={1.6} />
          <directionalLight
            position={[-10, 8, -6]}
            intensity={0.5}
            color="#8FE9E0"
          />
          <gridHelper
            args={[120, 60, "#1D4A58", "#12313C"]}
            position-y={-0.52}
            raycast={noRaycast}
          />
          <FloorSlab />
          <Dock count={unplaced} />
      {AHU_ROOMS.map((r) => (
        <group key={r.key} position={[r.at[0], 0, r.at[1]]}>
          <Glass size={r.size} color="#2A8C8C" />
        </group>
      ))}
          {items.map((item) => {
            const isSelected = item.key === selected;
            if (item.shape === "zone")
              return (
                <Zone
                  key={item.key}
                  item={item}
                  selected={isSelected}
                  onSelect={select}
                  dim={!zoneLabels && !isSelected}
                  label={zoneLabels && !selected}
                />
              );
            if (item.shape === "room")
              return (
                <Room
                  key={item.key}
                  item={item}
                  selected={isSelected}
                  onSelect={select}
                  label={system === "zones" && !selected}
                />
              );
            return (
              <Equipment
                key={item.key}
                item={item}
                selected={isSelected}
                onSelect={select}
                label={showSystemLabels && item.system === system && !selected}
              />
            );
          })}
          {WALKS.map((path, i) => (
            <Person
              key={i}
              path={path}
              speed={0.55 + (i % 3) * 0.12}
              offset={i * 2.3}
              shirt={SHIRTS[i % SHIRTS.length]}
            />
          ))}
          <Rig focus={focus} resetTick={resetTick} />
        </TagLayer.Provider>
      </Canvas>
      <div ref={layer} className="t3-labels" />
    </>
  );
}
