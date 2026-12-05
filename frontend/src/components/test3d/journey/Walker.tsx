"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { floorY } from "../Building";
import { DESK_Z, HD } from "../Reception";
import { LIFT } from "./Elevator";
import { JENNY, LOBBY_Y } from "./GroundLobby";
import type { Phase } from "./useJourney";

/**
 * The user's eyes during the sign-in journey. The camera is at eye level and walks: from the
 * building overview down to the entrance and in to the reception desk, then to the lift and into
 * it, and out again on the chosen floor. The walk is one continuous path with no cut. The user
 * can look around at any time by dragging; the view comes back to the way ahead while walking.
 */
const EYE = 0.84;
const STAND: [number, number] = [0, DESK_Z + 1.65];
const DOOR_Z = -HD + 1.35;
const CAB_Z = -HD - 0.95;
const WALK_SPEED = 0.95;
const NORMAL_FOV = 38;
const EYE_FOV = 58;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, LOBBY_Y + y, z);

interface Leg {
  curve: THREE.Curve<THREE.Vector3>;
  seconds: number;
  /** Where the eyes rest at the end of the leg (and during it when `fixed`). */
  look?: THREE.Vector3;
  fixed?: boolean;
  steps: boolean;
}

function legFor(phase: Phase, from: THREE.Vector3): Leg | null {
  const jenny = v(JENNY[0], 0.8, JENNY[1]);
  if (phase === "approach") {
    // Down from the overview to the gate, up the drive to the entrance, in through the door and round the column to the desk.
    const points = [from.clone(), v(-5, 7, 44), v(0, 1.9, 27), v(0, 1.0, 13), v(0, EYE, 7.4), v(0.75, EYE, 4.3), v(0.2, EYE, 1.6), v(STAND[0], EYE, STAND[1])];
    return { curve: new THREE.CatmullRomCurve3(points, false, "centripetal"), seconds: 13, look: jenny, steps: false };
  }
  if (phase === "walkToLift") {
    const points = [from.clone(), v(1.3, EYE, STAND[1] + 0.25), v(3.4, EYE, -1.2), v(LIFT.x, EYE, -3.0), v(LIFT.x, EYE, DOOR_Z)];
    const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
    return { curve, seconds: curve.getLength() / WALK_SPEED, look: v(LIFT.x, 1.0, -HD), steps: true };
  }
  if (phase === "enterLift") {
    const curve = new THREE.LineCurve3(from.clone(), v(LIFT.x, EYE, CAB_Z));
    // Walks in, then turns round to face the doors.
    return { curve, seconds: curve.getLength() / WALK_SPEED + 1.8, look: v(LIFT.x, EYE, -HD + 2), steps: true };
  }
  if (phase === "exitLift") {
    const curve = new THREE.LineCurve3(from.clone(), v(LIFT.x, EYE, -HD + 0.9));
    return { curve, seconds: 2.4, look: v(LIFT.x, EYE, 0), fixed: true, steps: true };
  }
  return null;
}

/** The steps at the reception desk: the eyes stay where they stand, on Jenny and the screens on the counter. */
const AT_DESK: Phase[] = ["greet", "password", "thanks", "talk", "register", "confirm", "noAccess"];

const ease = (t: number) => t * t * (3 - 2 * t);
const turnTowards = (from: number, to: number, k: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;

export function Walker({ phase, dest, moving, jump, onArrive }: { phase: Phase; dest: number | null; moving: number; jump: number; onArrive: (phase: Phase) => void }) {
  const get = useThree((s) => s.get);
  const gl = useThree((s) => s.gl);
  const leg = useRef<{ phase: Phase; leg: Leg | null; t: number; done: boolean } | null>(null);
  const base = useRef(new THREE.Vector3());
  const yaw = useRef(0);
  const pitch = useRef(0);
  const offset = useRef({ yaw: 0, pitch: 0, dragging: false });
  const walked = useRef(0);
  // The last skip that was carried out: a new one puts the eyes at once where the step ends.
  const jumped = useRef(jump);
  const arrive = useRef(onArrive);
  useEffect(() => {
    arrive.current = onArrive;
  });

  // Start from the way the camera looks now, so nothing jumps.
  useEffect(() => {
    const camera = get().camera as THREE.PerspectiveCamera;
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ");
    yaw.current = e.y;
    pitch.current = e.x;
    base.current.copy(camera.position);
    const near = camera.near;
    camera.near = 0.03;
    camera.updateProjectionMatrix();
    return () => {
      camera.near = near;
      camera.updateProjectionMatrix();
    };
  }, [get]);

  // Looking around: drag with the mouse or a finger.
  useEffect(() => {
    const el = gl.domElement;
    let last: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => {
      last = { x: e.clientX, y: e.clientY };
      offset.current.dragging = true;
    };
    const move = (e: PointerEvent) => {
      if (!last) return;
      offset.current.yaw = Math.max(-2.6, Math.min(2.6, offset.current.yaw + (e.clientX - last.x) * 0.004));
      offset.current.pitch = Math.max(-0.7, Math.min(0.7, offset.current.pitch + (e.clientY - last.y) * 0.003));
      last = { x: e.clientX, y: e.clientY };
    };
    const up = () => {
      last = null;
      offset.current.dragging = false;
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [gl]);

  useFrame((state, rawDt) => {
    const clock = state.clock;
    const camera = state.camera as THREE.PerspectiveCamera;
    const dt = Math.min(rawDt, 0.1);
    // A new step: its path starts where the eyes are now.
    if (!leg.current || leg.current.phase !== phase) leg.current = { phase, leg: legFor(phase, base.current), t: 0, done: false };
    const now = leg.current;
    const path = now.leg;
    const snap = jumped.current !== jump;
    jumped.current = jump;
    if (snap) {
      if (path && !now.done) now.t = 1;
      // Skipped to the choice of the floor: the user stands in the lift.
      else if (phase === "choose") base.current.copy(v(LIFT.x, EYE, CAB_Z));
      offset.current.yaw = 0;
      offset.current.pitch = 0;
    }
    let look: THREE.Vector3 | null = null;
    let walking = false;

    if (path && !now.done) {
      now.t = Math.min(1, now.t + dt / path.seconds);
      const walkPart = phase === "enterLift" ? Math.min(1, (now.t * path.seconds) / (path.seconds - 1.8)) : now.t;
      const k = phase === "approach" ? ease(now.t) : ease(walkPart);
      const before = base.current.clone();
      path.curve.getPointAt(k, base.current);
      walked.current += before.distanceTo(base.current);
      walking = path.steps && walkPart < 1;
      if (path.fixed && path.look) look = path.look;
      else if (walkPart < 1 && k < 0.985) {
        // Eyes on the way ahead; near the end of the way in, they come to rest on Jenny.
        const ahead = path.curve.getPointAt(Math.min(1, k + 0.04));
        look = phase === "approach" && now.t > 0.8 && path.look ? ahead.lerp(path.look, (now.t - 0.8) / 0.2) : ahead;
      } else look = path.look ?? null;
      if (now.t >= 1) {
        now.done = true;
        if (phase === "exitLift" && dest !== null) {
          // Under the light of the arrival: the eyes are now at the front of the chosen floor, low, looking across it.
          camera.position.set(0, floorY(dest) + 1.5, 12.5);
          camera.lookAt(0, floorY(dest) + 0.6, 0);
          camera.fov = NORMAL_FOV;
          camera.updateProjectionMatrix();
          arrive.current(phase);
          return;
        }
        arrive.current(phase);
      }
    } else if (AT_DESK.includes(phase)) look = v(JENNY[0], 0.8, JENNY[1]);
    else if (phase === "doorsOpen1") look = v(LIFT.x, 1.0, -HD);
    else look = v(LIFT.x, EYE, -HD + 2);

    // Head height: a small rise and fall with each step, and a slight tremble while the lift moves.
    const bob = walking ? Math.abs(Math.sin(walked.current * 4.2)) * 0.022 : 0;
    const tremble = moving ? Math.sin(clock.elapsedTime * 38) * 0.0025 + Math.sin(clock.elapsedTime * 2.1) * 0.004 : 0;
    camera.position.set(base.current.x, base.current.y + bob + tremble, base.current.z);
    if (snap && look) {
      // No turn of the head after a skip: the eyes are on their mark at once.
      const d = look.clone().sub(base.current);
      yaw.current = Math.atan2(-d.x, -d.z);
      pitch.current = Math.atan2(d.y, Math.hypot(d.x, d.z));
      camera.fov = EYE_FOV;
      camera.updateProjectionMatrix();
    }

    if (look) {
      const d = look.clone().sub(base.current);
      if (d.lengthSq() > 1e-6) {
        const wantYaw = Math.atan2(-d.x, -d.z);
        const wantPitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
        const k = 1 - Math.exp(-dt * (phase === "approach" ? 2.2 : 3.2));
        yaw.current = turnTowards(yaw.current, wantYaw, k);
        pitch.current += (wantPitch - pitch.current) * k;
      }
    }
    // While walking, a look to the side comes back to the way ahead by itself.
    if (walking && !offset.current.dragging) {
      const back = Math.exp(-dt * 1.2);
      offset.current.yaw *= back;
      offset.current.pitch *= back;
    }
    camera.rotation.set(Math.max(-1.4, Math.min(1.4, pitch.current - offset.current.pitch)), yaw.current - offset.current.yaw, 0, "YXZ");
    // Where the eyes are and which way they look, for the tests (the canvas itself cannot be read).
    const eye = `${base.current.x.toFixed(2)},${base.current.y.toFixed(2)},${base.current.z.toFixed(2)}|${yaw.current.toFixed(2)},${pitch.current.toFixed(2)}`;
    const canvas = state.gl.domElement;
    if (canvas.dataset.eye !== eye) canvas.dataset.eye = eye;
    // A wider view once inside, like a person's own.
    const fov = phase === "approach" && now.t < 0.45 ? NORMAL_FOV : EYE_FOV;
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 1.5));
      camera.updateProjectionMatrix();
    }
  });
  return null;
}
