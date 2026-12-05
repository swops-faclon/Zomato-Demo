"use client";

import { floorY, RECEPTION_FLOOR } from "../Building";
import { FLOOR } from "../model";
import { Box, DESK_Z, Glow, HD, HW, PERSON, ReceptionRoom, WALL } from "../Reception";
import { noRaycast } from "../tags";
import { DeskScreens } from "./DeskScreens";
import { Elevator, LIFT } from "./Elevator";
import { Jenny } from "./Jenny";
import { doorsOpen, liftAway, type Journey } from "./useJourney";

/** The level the lobby stands on: the entrance level of the building, where the campus has its entrance canopy. */
export const LOBBY_Y = floorY(RECEPTION_FLOOR);
/** Where Jenny stands behind the reception desk. */
export const JENNY: [number, number] = [0, DESK_Z - 0.72];
/** The visitor who walks the lane the user walks: left out of this room. */
const SKIP = [12];

/**
 * The ground-floor lobby of the sign-in journey: the entry hall of the building, seen through the
 * user's own eyes. It is a scene of its own, shown only during the journey and never in the list
 * of Floors 1 to 9. It uses the reception room (desk, lounges, security desk, people) and adds
 * what a person standing inside needs: a ceiling with lights, glass to the full height at the
 * front, the lift, and Jenny.
 */
export function GroundLobby({ journey }: { journey: Journey }) {
  const { phase } = journey;
  return (
    <group position-y={LOBBY_Y}>
      <ReceptionRoom opening={LIFT} skip={SKIP} tags={false} />
      {/* Ceiling with rows of lights. */}
      <Box at={[0, WALL + 0.06, 0]} size={[FLOOR.width, 0.12, FLOOR.depth]} color="#F3F4F5" />
      {[-12, -8, -4, 0, 4, 8, 12].flatMap((x) => [-3.6, 0, 3.6].map((z) => <Glow key={`${x}/${z}`} at={[x, WALL - 0.004, z]} size={[1.5, 0.008, 0.28]} color="#FFF4DA" />))}
      {/* Glass above the low front panels and over the door. */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (HW / 2 + 1.0), (WALL + 1.15) / 2, HD - 0.06]} raycast={noRaycast}>
          <boxGeometry args={[HW - 2.0, WALL - 1.15, 0.03]} />
          <meshStandardMaterial color="#BFE6F2" transparent opacity={0.14} depthWrite={false} />
        </mesh>
      ))}
      <Box at={[0, (WALL + 2.08) / 2, HD - 0.06]} size={[4.1, WALL - 2.08, 0.08]} color="#3A4650" />
      <Elevator open={doorsOpen(phase)} away={liftAway(phase)} arrived={phase === "doorsOpen3" || phase === "exitLift"} level={journey.level} moving={journey.moving} dest={journey.dest} />
      <DeskScreens on={journey.screens} role={journey.role} result={journey.deskResult} />
      <Jenny at={JENNY} speaking={journey.speaking} scale={PERSON} />
    </group>
  );
}
