"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Role } from "@/security/users";
import { Box, DESK_Z } from "../Reception";
import { noRaycast } from "../tags";
import type { DeskResult } from "./useJourney";

/**
 * The two screens on the reception counter in front of Jenny, both turned to the person at the
 * desk: a desktop monitor with the reception's status, and a tablet on a stand with the form of
 * the chosen role. They are dark until Jenny asks for the details, then power on and stay on.
 * They show labels and a status only: nothing the user types is drawn here, and no password.
 */
const COUNTER_TOP = 0.63;
const MONITOR: [number, number] = [0.5, 0.3];
const TABLET: [number, number] = [0.34, 0.24];
const TILT = -0.42;

const FORM: Record<Role, { title: string; fields: string[] }> = {
  admin: { title: "Admin Sign-in", fields: ["User ID", "Password"] },
  employer: { title: "Employer Sign-in", fields: ["Employee Name", "Badge Number", "Password"] },
  visitor: { title: "Visitor Registration", fields: ["Visitor Name", "Visitor ID", "Whom to Meet"] },
};
const STATUS: Record<Role, Record<DeskResult, string>> = {
  admin: { none: "Awaiting sign-in", ok: "Access verified", fail: "Invalid details" },
  employer: { none: "Awaiting sign-in", ok: "Access verified", fail: "Invalid details" },
  visitor: { none: "Awaiting details", ok: "Registration complete", fail: "Details not accepted" },
};
const TONE: Record<DeskResult, string> = { none: "#5EF2E4", ok: "#4ADE80", fail: "#F87171" };

function drawMonitor(c: CanvasRenderingContext2D, w: number, h: number, role: Role, result: DeskResult) {
  c.fillStyle = "#0B1E27";
  c.fillRect(0, 0, w, h);
  c.fillStyle = "#12313C";
  c.fillRect(0, 0, w, h * 0.2);
  c.textBaseline = "middle";
  c.textAlign = "left";
  c.fillStyle = "#E6F4F3";
  c.font = `700 ${Math.round(h * 0.1)}px "Segoe UI", Arial, sans-serif`;
  c.fillText("RECEPTION", w * 0.05, h * 0.105);
  c.textAlign = "right";
  c.fillStyle = "#8FB1B6";
  c.font = `600 ${Math.round(h * 0.075)}px "Segoe UI", Arial, sans-serif`;
  c.fillText("Ground Floor", w * 0.95, h * 0.105);
  c.textAlign = "center";
  c.fillStyle = "#8FB1B6";
  c.font = `600 ${Math.round(h * 0.085)}px "Segoe UI", Arial, sans-serif`;
  c.fillText(FORM[role].title, w / 2, h * 0.38);
  c.fillStyle = TONE[result];
  c.font = `700 ${Math.round(h * 0.15)}px "Segoe UI", Arial, sans-serif`;
  c.fillText(STATUS[role][result], w / 2, h * 0.6);
  c.fillRect(w * 0.2, h * 0.8, w * 0.6, h * 0.035);
}

function drawTablet(c: CanvasRenderingContext2D, w: number, h: number, role: Role, result: DeskResult) {
  const form = FORM[role];
  c.fillStyle = "#F4F8F9";
  c.fillRect(0, 0, w, h);
  c.fillStyle = "#0E3A44";
  c.fillRect(0, 0, w, h * 0.2);
  c.textBaseline = "middle";
  c.textAlign = "center";
  c.fillStyle = "#FFFFFF";
  c.font = `700 ${Math.round(h * 0.105)}px "Segoe UI", Arial, sans-serif`;
  c.fillText(form.title, w / 2, h * 0.105);
  // The fields of the form as labelled boxes, empty: what is typed stays in the dialog.
  const rows = form.fields.length;
  const top = h * 0.25;
  const step = (h * 0.5) / rows;
  form.fields.forEach((label, i) => {
    const y = top + i * step;
    c.textAlign = "left";
    c.fillStyle = "#1F3A44";
    c.font = `600 ${Math.round(Math.min(step * 0.34, h * 0.075))}px "Segoe UI", Arial, sans-serif`;
    c.fillText(label, w * 0.07, y + step * 0.22);
    c.fillStyle = "#FFFFFF";
    c.strokeStyle = "#9DB7BE";
    c.lineWidth = 2;
    c.fillRect(w * 0.07, y + step * 0.45, w * 0.86, step * 0.42);
    c.strokeRect(w * 0.07, y + step * 0.45, w * 0.86, step * 0.42);
  });
  c.fillStyle = result === "none" ? "#0E7C86" : result === "ok" ? "#15803D" : "#B91C1C";
  c.fillRect(w * 0.07, h * 0.8, w * 0.86, h * 0.14);
  c.textAlign = "center";
  c.fillStyle = "#FFFFFF";
  c.font = `700 ${Math.round(h * 0.085)}px "Segoe UI", Arial, sans-serif`;
  c.fillText(result === "none" ? (role === "visitor" ? "Continue" : "Submit") : STATUS[role][result], w / 2, h * 0.872);
}

type Draw = (c: CanvasRenderingContext2D, w: number, h: number, role: Role, result: DeskResult) => void;

/** One screen: dark when off; when switched on it flickers once and comes up to full brightness. */
function Screen({ at, size, on, role, result, draw }: { at: [number, number, number]; size: [number, number]; on: boolean; role: Role; result: DeskResult; draw: Draw }) {
  const material = useRef<THREE.MeshBasicMaterial>(null);
  const power = useRef(0);
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = Math.round((640 * size[1]) / size[0]);
    const c = canvas.getContext("2d");
    if (c) draw(c, canvas.width, canvas.height, role, result);
    const made = new THREE.CanvasTexture(canvas);
    made.colorSpace = THREE.SRGBColorSpace;
    made.anisotropy = 8;
    return made;
  }, [size, role, result, draw]);
  useEffect(() => () => texture.dispose(), [texture]);
  useFrame((_, dt) => {
    const m = material.current;
    if (!m) return;
    power.current = on ? Math.min(1, power.current + Math.min(dt, 0.1) / 1.1) : 0;
    const p = power.current;
    // Power-on: a short flash of the backlight, a dip, then a smooth rise to full brightness.
    const k = p <= 0 ? 0 : p < 0.12 ? 0.55 * (p / 0.12) : p < 0.22 ? 0.55 - 0.4 * ((p - 0.12) / 0.1) : 0.15 + 0.85 * ((p - 0.22) / 0.78) ** 2 * (3 - 2 * ((p - 0.22) / 0.78));
    m.color.setScalar(k);
  });
  return (
    <mesh position={at} raycast={noRaycast}>
      <planeGeometry args={size} />
      <meshBasicMaterial ref={material} map={texture} color="#000000" toneMapped={false} />
    </mesh>
  );
}

export function DeskScreens({ on, role, result }: { on: boolean; role: Role | null; result: DeskResult }) {
  const shown = role ?? "visitor";
  const tabletHeight = (TABLET[1] + 0.03) * Math.cos(TILT);
  return (
    <group position={[0, COUNTER_TOP, DESK_Z]}>
      {/* The desktop monitor, on the counter beside Jenny, turned to the person at the desk. Both screens stand clear of the dialog on the right. */}
      <group position={[0.46, 0, 0.0]}>
        <Box at={[0, 0.008, 0]} size={[0.2, 0.016, 0.14]} color="#20262C" />
        <Box at={[0, 0.06, -0.01]} size={[0.035, 0.1, 0.03]} color="#20262C" />
        <Box at={[0, 0.1 + (MONITOR[1] + 0.04) / 2, 0]} size={[MONITOR[0] + 0.04, MONITOR[1] + 0.04, 0.026]} color="#15191D" />
        <Screen at={[0, 0.1 + (MONITOR[1] + 0.04) / 2, 0.0135]} size={MONITOR} on={on} role={shown} result={result} draw={drawMonitor} />
      </group>
      {/* The tablet: it stands on the counter in its holder, leaning back, its foot on the counter top. */}
      <group position={[-0.5, 0, 0.1]}>
        <Box at={[0, 0.006, -0.03]} size={[0.2, 0.012, 0.14]} color="#2A3138" />
        <group position={[0, 0.012, 0.03]} rotation-x={TILT}>
          <Box at={[0, (TABLET[1] + 0.03) / 2, 0]} size={[TABLET[0] + 0.03, TABLET[1] + 0.03, 0.012]} color="#111418" />
          <Screen at={[0, (TABLET[1] + 0.03) / 2, 0.0065]} size={TABLET} on={on} role={shown} result={result} draw={drawTablet} />
        </group>
        {/* The prop of the holder behind the tablet. */}
        <group position={[0, 0.012, -0.095]} rotation-x={0.3}>
          <Box at={[0, tabletHeight * 0.22, 0]} size={[0.05, tabletHeight * 0.44, 0.012]} color="#2A3138" />
        </group>
      </group>
    </group>
  );
}
