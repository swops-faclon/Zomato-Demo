"use client";

import { FloorLife, type LifeSpec } from "./Floor5Life";
import { SEATS_4, TABLES_4 } from "./floor4Furniture";
import { toWorld } from "./model";

/**
 * Furniture and people of Floor 4, made as the 5th floor's are: workstations in the open office,
 * meetings at the tables of the meeting rooms and the board room, and lunch in the cafeteria.
 * Every table and chair stands where the 4th floor's own plan picture draws it, so people sit
 * inside the room the picture gives them. Decoration only: nothing here reads or changes any
 * data, takes a click, or moves a zone or a piece of equipment.
 */
const FLOOR4: LifeSpec = {
  tables: TABLES_4,
  seats: SEATS_4,
  // The picture draws no serving counter that people stand at.
  counters: [],
  // The two corridors the picture marks between the rows of workstations (upper and lower office).
  aisles: [
    [toWorld(395, 391.5), toWorld(905, 391.5)],
    [toWorld(445, 741), toWorld(905, 741)],
  ],
  // The meeting tables stand in small rooms with a chair at each end: no screen is put beyond them.
  screens: false,
};

export function Floor4Life() {
  return <FloorLife spec={FLOOR4} />;
}
