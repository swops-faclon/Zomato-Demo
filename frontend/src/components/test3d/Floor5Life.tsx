"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Figure } from "./figures";
import { COUNTERS, SEATS, TABLES } from "./floor5Furniture";
import { toWorld, type Vec2 } from "./model";
import { noRaycast } from "./tags";

/**
 * Furniture and people of Floor 5: workstations in the working areas, meetings at the meeting
 * tables and in Zone E, lunch in the cafeteria (Zone F). Every table and chair stands where the
 * floor plan draws it. Decoration only: nothing here reads or changes any data, takes a click, or
 * moves a zone, a room or a piece of equipment.
 *
 * Sizes follow the plan, where one unit of the floor is about 4 m: a table top is 0.185 high and
 * a person about 0.48 tall.
 */

/** Size of a person against the figure of figures.tsx (which is about 1.15 tall). */
export const PERSON_SCALE = 0.42;
const TABLE_TOP = 0.185;

/** A steady pseudo-random number in 0..1 for a thing and a purpose: the floor looks the same on every visit. */
const chance = (i: number, salt: number) => {
  const v = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
const pick = <T,>(list: T[], i: number, salt: number) => list[Math.floor(chance(i, salt) * list.length) % list.length];

// ---------------------------------------------------------------- what stands where

interface Block {
  at: [number, number, number];
  size: [number, number, number];
  turn?: number;
  color: string;
}
type Act = "type" | "read" | "idle" | "talk" | "listen" | "eat" | "drink" | "present" | "chat" | "serve";
interface Person {
  x: number;
  z: number;
  face: number;
  seated: boolean;
  act: Act;
  /** Where the eyes rest: a speaker, a screen, a neighbour. Direction against `face`, in radians. */
  look: number;
  phase: number;
  shirt: string;
  trousers: string;
  hair: string;
  skin: string;
}

const SHIRTS = ["#E8EEF5", "#BFD4EA", "#1F3A5F", "#8FA3B8", "#F3E9DC", "#3F5E7A", "#C9CED6", "#5B6B8C", "#A9C4B4", "#D9C2C0"];
const TROUSERS = ["#1E2A38", "#2B3640", "#3A3F4B", "#4A4038", "#22262B"];
const HAIR = ["#1B1B1F", "#3A2A1E", "#5A4632", "#2A2A30", "#8C8C92", "#151518"];
const SKINS = ["#E8BE9C", "#C99A76", "#A9744F", "#F0CDB0", "#8D5B3C"];
const WOOD = { desk: "#C9B99F", meeting: "#8D6E4F", cafe: "#DAD3C4" };
const CHAIR = { desk: "#2F3A45", meeting: "#3D4856", cafe: "#A6563F" };

/** Turns a point given beside a place (right, forward) into floor x and z for a thing that faces `face`. */
const beside = (x: number, z: number, face: number, right: number, forward: number): Vec2 => [x + Math.cos(face) * right + Math.sin(face) * forward, z - Math.sin(face) * right + Math.cos(face) * forward];
const turnTo = (from: Vec2, to: Vec2) => Math.atan2(to[0] - from[0], to[1] - from[1]);
const narrow = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** What a floor has, as its plan picture draws it. */
export interface LifeSpec {
  /** [zone, x, z, width, depth, kind, round (1) or not (0)] */
  tables: readonly (readonly [string, number, number, number, number, 0 | 1 | 2, 0 | 1])[];
  /** [index of its table, x, z, direction it faces] */
  seats: readonly (readonly [number, number, number, number])[];
  /** Serving counters: [x, z, width, depth]. With two, people fetch refreshments at them. */
  counters: readonly (readonly [number, number, number, number])[];
  /** Aisles walked by a few more people. */
  aisles: Vec2[][];
  /** A zone whose open tables hold team meetings (the 5th floor's Zone E). */
  meetingZone?: string;
  /** False where the meeting tables stand in small rooms: no screen and no presenter is put beyond a table's end. */
  screens?: boolean;
  /** A floor of a 3D model: the seats someone sits in (by index) and the people who stand are the model's. Left out, they are chosen here. */
  sitting?: ReadonlySet<number>;
  standing?: readonly (readonly [x: number, z: number, face: number])[];
}

function layout({ tables: TABLES, seats: SEATS, counters: COUNTERS, meetingZone, screens = true, sitting, standing = [] }: LifeSpec) {
  const blocks: Block[] = [];
  const glow: Block[] = [];
  const rounds: Block[] = [];
  const people: Person[] = [];
  const person = (i: number, p: Pick<Person, "x" | "z" | "face" | "seated" | "act"> & { look?: number }) =>
    people.push({ look: 0, ...p, phase: chance(i, 9) * 40, shirt: pick(SHIRTS, i, 1), trousers: pick(TROUSERS, i, 2), hair: pick(HAIR, i, 3), skin: pick(SKINS, i, 4) });

  TABLES.forEach(([zone, x, z, w, d, kind, round], t) => {
    const style = kind === 0 ? "desk" : kind === 1 ? "meeting" : "cafe";
    const seats = SEATS.map((s, i) => ({ s, i })).filter(({ s }) => s[0] === t);
    // Zone E is the meeting zone: its open tables hold team meetings, with laptops in place of desktop screens.
    const meeting = kind === 1 || (meetingZone !== undefined && zone === meetingZone);
    if (round) {
      rounds.push({ at: [x, TABLE_TOP - 0.008, z], size: [w / 2, 0.016, w / 2], color: WOOD[style] });
      rounds.push({ at: [x, TABLE_TOP / 2 - 0.008, z], size: [0.025, TABLE_TOP - 0.016, 0.025], color: "#59636D" });
    } else {
      blocks.push({ at: [x, TABLE_TOP - 0.008, z], size: [w, 0.016, d], color: WOOD[style] });
      const long = d > w;
      for (const end of [-1, 1]) blocks.push({ at: [x + (long ? 0 : end * (w / 2 - 0.03)), (TABLE_TOP - 0.016) / 2, z + (long ? end * (d / 2 - 0.03) : 0)], size: long ? [w * 0.8, TABLE_TOP - 0.016, 0.014] : [0.014, TABLE_TOP - 0.016, d * 0.8], color: "#59636D" });
    }

    // A meeting table with room for it has a screen beyond one end, and sometimes someone presenting at it.
    let focus: Vec2 | null = null;
    if (screens && kind === 1 && !round && seats.length >= 6) {
      const long = d > w;
      const end: Vec2 = long ? [x, z - d / 2 - 0.25] : [x - w / 2 - 0.25, z];
      const turn = long ? 0 : Math.PI / 2;
      blocks.push({ at: [end[0], 0.36, end[1]], size: [0.5, 0.3, 0.02], turn, color: "#10161C" });
      blocks.push({ at: [end[0], 0.105, end[1]], size: [0.03, 0.21, 0.03], color: "#59636D" });
      blocks.push({ at: [end[0], 0.006, end[1]], size: [0.22, 0.012, 0.12], turn, color: "#59636D" });
      glow.push({ at: [end[0] + (long ? 0 : 0.012), 0.36, end[1] + (long ? 0.012 : 0)], size: [0.46, 0.26, 0.004], turn, color: pick(["#5FA8D3", "#7FB7A4", "#C7D7E8"], t, 5) });
      focus = end;
      if (chance(t, 6) < 0.6) {
        const at: Vec2 = long ? [x + 0.34, z - d / 2 - 0.16] : [x - w / 2 - 0.16, z + 0.3];
        person(1000 + t, { x: at[0], z: at[1], face: turnTo(at, [x, z]), seated: false, act: "present" });
        focus = at;
      }
    }
    // With no presenter, the people at a meeting or lunch table turn to the one who is speaking.
    const taken = seats.filter(({ i }) => (sitting ? sitting.has(i) : chance(i, 7) < (kind === 2 ? 0.66 : meeting ? 0.72 : 0.64)));
    const speaker = taken.length ? taken[Math.floor(chance(t, 8) * taken.length)] : null;

    seats.forEach(({ s, i }) => {
      const [, sx, sz, face] = s;
      const chair = CHAIR[style];
      const [bx, bz] = beside(sx, sz, face, 0, -0.055);
      blocks.push({ at: [sx, 0.108, sz], size: [0.11, 0.014, 0.11], turn: face, color: chair });
      blocks.push({ at: [bx, 0.17, bz], size: [0.11, 0.12, 0.014], turn: face, color: chair });
      blocks.push({ at: [sx, 0.05, sz], size: [0.02, 0.1, 0.02], color: "#59636D" });
      // How far the table's edge is in front of the chair.
      const gap = Math.max(0.04, round ? Math.hypot(x - sx, z - sz) - w / 2 : Math.max(Math.abs(x - sx) - w / 2, Math.abs(z - sz) - d / 2));
      const on = (forward: number, right = 0) => beside(sx, sz, face, right, gap + forward);
      const here = taken.some((o) => o.i === i);

      if (kind === 0 && !meeting) {
        // A workstation: screen, stand and keyboard; the screen is lit where someone is at work.
        const [mx, mz] = on(0.135);
        blocks.push({ at: [mx, TABLE_TOP + 0.075, mz], size: [0.135, 0.08, 0.008], turn: face, color: "#10161C" });
        blocks.push({ at: [mx, TABLE_TOP + 0.018, mz], size: [0.012, 0.036, 0.012], color: "#3A434C" });
        const [kx, kz] = on(0.045);
        blocks.push({ at: [kx, TABLE_TOP + 0.004, kz], size: [0.09, 0.006, 0.034], turn: face, color: "#1E252C" });
        if (!here) return;
        const [gx, gz] = on(0.13);
        glow.push({ at: [gx, TABLE_TOP + 0.075, gz], size: [0.123, 0.068, 0.002], turn: face, color: pick(["#8FC7EA", "#B9D4E6", "#9AD1B9", "#D5DCE3"], i, 5) });
        const roll = chance(i, 10);
        const act: Act = roll < 0.56 ? "type" : roll < 0.72 ? "read" : roll < 0.86 ? "talk" : "idle";
        if (act === "read") {
          const [px, pz] = on(0.05, 0.075);
          blocks.push({ at: [px, TABLE_TOP + 0.003, pz], size: [0.05, 0.003, 0.07], turn: face + 0.3, color: "#F4F4F0" });
        }
        // Someone talking turns to the colleague at the next chair.
        person(i, { x: sx, z: sz, face, seated: true, act, look: act === "talk" ? (chance(i, 11) < 0.5 ? 1 : -1) * 1.0 : 0 });
        return;
      }
      if (!here) return;
      if (kind === 2) {
        // Lunch: a plate and a cup in front of each person.
        const [px, pz] = on(0.05);
        rounds.push({ at: [px, TABLE_TOP + 0.003, pz], size: [0.032, 0.005, 0.032], color: "#F4F4F0" });
        const [cx, cz] = on(0.06, 0.05);
        rounds.push({ at: [cx, TABLE_TOP + 0.014, cz], size: [0.011, 0.028, 0.011], color: pick(["#D9E2EA", "#C9573F", "#F4F4F0"], i, 5) });
        const roll = chance(i, 10);
        const to = speaker && speaker.i !== i ? narrow(turnTo([sx, sz], [speaker.s[1], speaker.s[2]]) - face) : 0;
        person(i, { x: sx, z: sz, face, seated: true, act: speaker?.i === i ? "talk" : roll < 0.5 ? "eat" : roll < 0.8 ? "drink" : "listen", look: Math.max(-1, Math.min(1, to)) * 0.6 });
        return;
      }
      // A meeting: some bring a laptop; one speaks and the others turn to the speaker or the screen.
      if (chance(i, 12) < 0.45) {
        const [lx, lz] = on(0.05);
        blocks.push({ at: [lx, TABLE_TOP + 0.003, lz], size: [0.07, 0.005, 0.05], turn: face, color: "#9AA4AD" });
        const [ux, uz] = on(0.077);
        blocks.push({ at: [ux, TABLE_TOP + 0.028, uz], size: [0.07, 0.05, 0.004], turn: face, color: "#9AA4AD" });
      }
      const target = focus ?? (speaker && speaker.i !== i ? ([speaker.s[1], speaker.s[2]] as Vec2) : null);
      const to = target ? narrow(turnTo([sx, sz], target) - face) : 0;
      person(i, { x: sx, z: sz, face, seated: true, act: !focus && speaker?.i === i ? "talk" : chance(i, 10) < 0.2 ? "talk" : "listen", look: Math.max(-1.1, Math.min(1.1, to)) });
    });

    // In the working areas a colleague sometimes stands at the end of a table to discuss work.
    if (!sitting && kind === 0 && !meeting && chance(t, 13) < 0.3) {
      const at: Vec2 = [x + (chance(t, 14) - 0.5) * 0.1, z + (chance(t, 15) < 0.5 ? -1 : 1) * (d / 2 + 0.11)];
      const clear = TABLES.every(([, ox, oz, ow, od], o) => o === t || Math.max(Math.abs(ox - at[0]) - ow / 2, Math.abs(oz - at[1]) - od / 2) > 0.09) && SEATS.every(([, cx, cz]) => Math.hypot(cx - at[0], cz - at[1]) > 0.13);
      if (clear) person(2000 + t, { x: at[0], z: at[1], face: turnTo(at, [x, z]), seated: false, act: "chat" });
    }
  });

  // Chairs at no table (a lounge, a waiting area), and the people who stand.
  SEATS.forEach(([t, x, z, face], i) => {
    if (t >= 0) return;
    const [bx, bz] = beside(x, z, face, 0, -0.055);
    blocks.push({ at: [x, 0.108, z], size: [0.12, 0.03, 0.12], turn: face, color: "#56697A" });
    blocks.push({ at: [bx, 0.165, bz], size: [0.12, 0.1, 0.02], turn: face, color: "#56697A" });
    blocks.push({ at: [x, 0.05, z], size: [0.02, 0.1, 0.02], color: "#59636D" });
    if (sitting?.has(i)) person(i, { x, z, face, seated: true, act: chance(i, 10) < 0.5 ? "idle" : "read" });
  });
  standing.forEach(([x, z, face], i) => person(4000 + i, { x, z, face, seated: false, act: "chat" }));

  // Cafeteria counters, with a coffee machine and containers on them, and people fetching refreshments.
  COUNTERS.forEach(([x, z, w, d], c) => {
    blocks.push({ at: [x, 0.11, z], size: [w, 0.22, d], color: "#66717B" });
    blocks.push({ at: [x, 0.226, z], size: [w + 0.012, 0.012, d + 0.012], color: "#D0D5DA" });
    const long = d > w;
    for (let k = 0; k < 4; k++) {
      const along = (k - 1.5) * (long ? d : w) * 0.22;
      blocks.push({ at: [x + (long ? 0 : along), 0.232 + (c === 0 ? 0.045 : 0.02), z + (long ? along : 0)], size: c === 0 ? [0.08, 0.09, 0.08] : [0.11, 0.04, 0.06], color: c === 0 ? pick(["#22282E", "#B9C0C6"], k, 5) : pick(["#C7CDD2", "#E1C58A", "#B9C0C6"], k, 5) });
    }
  });
  if (COUNTERS.length < 2) return { blocks, glow, rounds, people };
  const [wall, serving] = COUNTERS;
  person(3000, { x: wall[0] + wall[2] / 2 + 0.1, z: wall[1] - 0.35, face: -Math.PI / 2, seated: false, act: "serve" });
  person(3001, { x: serving[0] - 0.25, z: serving[1] - serving[3] / 2 - 0.1, face: 0, seated: false, act: "serve" });
  person(3002, { x: serving[0] + 0.2, z: serving[1] - serving[3] / 2 - 0.1, face: 0, seated: false, act: "chat" });
  return { blocks, glow, rounds, people };
}

/** Aisles of the plan walked by a few more people: the lower corridor of Zones B and C, and the cafeteria beside its counter. */
const AISLES: Vec2[][] = [
  [toWorld(650, 743), toWorld(990, 743)],
  [toWorld(150.6, 368), toWorld(150.6, 429.5), toWorld(195, 429.5)],
];

// ---------------------------------------------------------------- drawing

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const C = new THREE.Color();

/** Many boxes (or drums) drawn in one go, each with its own place, size, turn and colour. */
function Blocks({ items, geometry, lit }: { items: Block[]; geometry: THREE.BufferGeometry; lit?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    items.forEach((b, i) => {
      M.compose(P.set(...b.at), Q.setFromEuler(E.set(0, b.turn ?? 0, 0)), S.set(...b.size));
      mesh.setMatrixAt(i, M);
      mesh.setColorAt(i, C.set(b.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [items]);
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, items.length]} frustumCulled={false} raycast={noRaycast}>
      {lit ? <meshBasicMaterial toneMapped={false} /> : <meshStandardMaterial roughness={0.8} />}
    </instancedMesh>
  );
}

/** Body measures of a person, before PERSON_SCALE. A seated person is lower by SIT. */
const SIT = 0.2;
const SHOULDER = 0.84;
const HEAD = 1.05;

/** Angle of each arm (0 hangs down, negative reaches forward), and the nod and turn of the head, for an activity at a time. */
function pose(act: Act, t: number, look: number, out: { left: number; right: number; nod: number; turn: number; lean: number }) {
  const slow = Math.sin(t * 0.31);
  out.lean = 0;
  out.turn = look;
  out.nod = 0;
  if (act === "type") {
    // Typing in bursts, with a pause to read the screen now and then.
    const busy = Math.sin(t * 0.37) > -0.45 ? 1 : 0;
    out.left = -1.12 + busy * 0.05 * Math.sin(t * 11);
    out.right = -1.12 + busy * 0.05 * Math.sin(t * 13 + 2);
    out.nod = 0.08 + (1 - busy) * 0.05;
    out.turn = slow * 0.08;
    out.lean = 0.1;
  } else if (act === "read") {
    const page = Math.max(0, Math.sin(t * 0.5)) ** 8;
    out.left = -0.95;
    out.right = -0.95 - page * 0.35;
    out.nod = 0.38;
    out.turn = 0.22 + slow * 0.05;
    out.lean = 0.14;
  } else if (act === "idle") {
    // Leaning back to think; a look around from time to time.
    out.left = -0.35;
    out.right = -0.3;
    out.turn = Math.sin(t * 0.23) * 0.5;
    out.nod = -0.05;
    out.lean = -0.12;
  } else if (act === "talk" || act === "chat" || act === "present") {
    // The hands move with the words, in phrases with rests between them.
    const phrase = Math.max(0, Math.sin(t * 0.55));
    const rest = act === "chat" ? -0.15 : act === "present" ? -0.3 : -0.95;
    out.left = rest - phrase * (0.25 + 0.2 * Math.sin(t * 2.3));
    out.right = (act === "present" ? -1.5 : rest) - phrase * (0.45 + 0.3 * Math.sin(t * 2.9 + 1));
    out.turn = look + Math.sin(t * 0.7) * (act === "present" ? 0.5 : 0.22);
    out.nod = phrase * 0.06 * Math.sin(t * 3.3);
  } else if (act === "listen") {
    const agree = Math.sin(t * 0.27) > 0.55 ? Math.max(0, Math.sin(t * 5)) : 0;
    out.left = -1.0;
    out.right = -1.0 + 0.04 * slow;
    out.turn = look + Math.sin(t * 0.33) * 0.12;
    out.nod = 0.04 + agree * 0.14;
  } else if (act === "eat" || act === "drink") {
    // The hand goes to the mouth and back, then rests on the table for a while.
    const period = act === "eat" ? 3.4 : 7.5;
    const part = (t / period) % 1;
    const lift = part < 0.32 ? Math.sin((part / 0.32) * Math.PI) ** 2 : 0;
    out.left = -1.0;
    out.right = -1.0 - lift * (act === "eat" ? 1.15 : 1.3);
    out.nod = act === "eat" ? 0.12 + lift * 0.12 : 0.05 - lift * 0.22;
    out.turn = look * (1 - lift) + Math.sin(t * 0.4) * 0.15;
  } else {
    // At the counter: one hand reaches for a cup.
    const reach = Math.max(0, Math.sin(t * 0.6)) ** 2;
    out.left = -0.2;
    out.right = -0.9 - reach * 0.5;
    out.nod = 0.15;
    out.turn = Math.sin(t * 0.3) * 0.3;
  }
}

function People({ people }: { people: Person[] }) {
  const torso = useRef<THREE.InstancedMesh>(null);
  const head = useRef<THREE.InstancedMesh>(null);
  const hair = useRef<THREE.InstancedMesh>(null);
  const legs = useRef<THREE.InstancedMesh>(null);
  const standing = useRef<THREE.InstancedMesh>(null);
  const arms = useRef<THREE.InstancedMesh>(null);
  const clock = useRef(0);
  const seated = useMemo(() => people.filter((p) => p.seated), [people]);
  const upright = useMemo(() => people.filter((p) => !p.seated), [people]);
  const shapes = useMemo(() => {
    const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const arm = box(0.07, 0.36, 0.07, 0, -0.18, 0);
    return {
      torso: new THREE.CapsuleGeometry(0.12, 0.3, 3, 8),
      head: new THREE.SphereGeometry(0.1, 10, 8),
      hair: new THREE.SphereGeometry(0.108, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
      // Seated: thighs forward on the chair, lower legs down.
      legs: mergeGeometries([box(0.08, 0.08, 0.28, -0.07, 0.3, 0.12), box(0.08, 0.08, 0.28, 0.07, 0.3, 0.12), box(0.07, 0.27, 0.07, -0.07, 0.135, 0.25), box(0.07, 0.27, 0.07, 0.07, 0.135, 0.25)])!,
      standing: mergeGeometries([box(0.07, 0.48, 0.07, -0.07, 0.24, 0), box(0.07, 0.48, 0.07, 0.07, 0.24, 0)])!,
      arm,
    };
  }, []);
  /** The place of each person on the floor, as a matrix; the parts of the body are set against it. */
  const base = useMemo(() => people.map((p) => new THREE.Matrix4().compose(new THREE.Vector3(p.x, 0, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.face, 0)), new THREE.Vector3(PERSON_SCALE, PERSON_SCALE, PERSON_SCALE))), [people]);
  const now = useMemo(() => ({ left: 0, right: 0, nod: 0, turn: 0, lean: 0 }), []);
  const part = useMemo(() => new THREE.Matrix4(), []);

  const place = (mesh: THREE.InstancedMesh, i: number, person: number, x: number, y: number, z: number, rx = 0, ry = 0) => {
    part.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, 0, "YXZ")), S.set(1, 1, 1));
    mesh.setMatrixAt(i, M.multiplyMatrices(base[person], part));
  };
  const move = (t: number) => {
    if (!torso.current || !head.current || !hair.current || !arms.current) return;
    people.forEach((p, i) => {
      pose(p.act, t + p.phase, p.look, now);
      const drop = p.seated ? SIT : 0;
      place(torso.current!, i, i, 0, 0.68 - drop, 0, now.lean);
      place(head.current!, i, i, 0, HEAD - drop, now.lean * 0.3, now.nod, now.turn);
      place(hair.current!, i, i, 0, HEAD - drop + 0.012, now.lean * 0.3 - 0.01, now.nod, now.turn);
      place(arms.current!, i * 2, i, -0.18, SHOULDER - drop, now.lean * 0.15, now.left);
      place(arms.current!, i * 2 + 1, i, 0.18, SHOULDER - drop, now.lean * 0.15, now.right);
    });
    for (const mesh of [torso.current, head.current, hair.current, arms.current]) mesh.instanceMatrix.needsUpdate = true;
  };

  useLayoutEffect(() => {
    people.forEach((p, i) => {
      torso.current?.setColorAt(i, C.set(p.shirt));
      head.current?.setColorAt(i, C.set(p.skin));
      hair.current?.setColorAt(i, C.set(p.hair));
      arms.current?.setColorAt(i * 2, C.set(p.shirt));
      arms.current?.setColorAt(i * 2 + 1, C.set(p.shirt));
    });
    let [a, b] = [0, 0];
    people.forEach((p, i) => {
      const mesh = p.seated ? legs.current : standing.current;
      if (!mesh) return;
      const k = p.seated ? a++ : b++;
      mesh.setMatrixAt(k, base[i]);
      mesh.setColorAt(k, C.set(p.trousers));
    });
    for (const mesh of [torso.current, head.current, hair.current, arms.current, legs.current, standing.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    move(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, base]);

  // Bodies move a little every other frame: enough for the eye, and light on the device.
  const frame = useRef(0);
  useFrame((_, delta) => {
    clock.current += Math.min(delta, 0.25);
    if (frame.current++ % 2 === 0) move(clock.current);
  });

  const body = <meshStandardMaterial roughness={0.9} />;
  return (
    <>
      <instancedMesh ref={torso} args={[shapes.torso, undefined, people.length]} frustumCulled={false} raycast={noRaycast}>{body}</instancedMesh>
      <instancedMesh ref={head} args={[shapes.head, undefined, people.length]} frustumCulled={false} raycast={noRaycast}>{body}</instancedMesh>
      <instancedMesh ref={hair} args={[shapes.hair, undefined, people.length]} frustumCulled={false} raycast={noRaycast}>{body}</instancedMesh>
      <instancedMesh ref={arms} args={[shapes.arm, undefined, people.length * 2]} frustumCulled={false} raycast={noRaycast}>{body}</instancedMesh>
      <instancedMesh ref={legs} args={[shapes.legs, undefined, Math.max(1, seated.length)]} frustumCulled={false} raycast={noRaycast}>{body}</instancedMesh>
      <instancedMesh ref={standing} args={[shapes.standing, undefined, Math.max(1, upright.length)]} frustumCulled={false} raycast={noRaycast}>{body}</instancedMesh>
    </>
  );
}

/** The 5th floor: what its plan picture draws. */
const FLOOR5: LifeSpec = { tables: TABLES, seats: SEATS, counters: COUNTERS, aisles: AISLES, meetingZone: "zoneE" };

export function Floor5Life() {
  return <FloorLife spec={FLOOR5} />;
}

/** Furniture and people of a floor, from the tables and chairs of its plan picture. Decoration only. */
export function FloorLife({ spec }: { spec: LifeSpec }) {
  const made = useMemo(() => layout(spec), [spec]);
  const shapes = useMemo(() => ({ box: new THREE.BoxGeometry(1, 1, 1), drum: new THREE.CylinderGeometry(1, 1, 1, 18) }), []);
  return (
    <group>
      <Blocks items={made.blocks} geometry={shapes.box} />
      <Blocks items={made.rounds} geometry={shapes.drum} />
      <Blocks items={made.glow} geometry={shapes.box} lit />
      <People people={made.people} />
      {spec.aisles.map((path, i) => (
        <Figure key={i} path={path} speed={0.34 + i * 0.05} offset={i * 7.3} side={0.07} scale={PERSON_SCALE} shirt={SHIRTS[(i * 3 + 2) % SHIRTS.length]} trousers={TROUSERS[i % TROUSERS.length]} hair={HAIR[(i + 1) % HAIR.length]} skin={SKINS[i % SKINS.length]} />
      ))}
    </group>
  );
}
