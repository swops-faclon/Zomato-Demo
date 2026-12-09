import "server-only";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { forgetFloor4Equipment } from "./floor4EquipmentStore";
import { forgetFloor4Lists } from "./floor4Layout";
import { forgetFloor4Mapping } from "./floor4Mapping";
import { forgetFloor5Dashboard } from "./floor5Store";
import { findFloor, removeFloor } from "./floorStore";
import { cleanTimePicker, DEFAULT_FLOOR_SETTINGS, FloorSettingsError, type FloorSettings, type TimePickerSettings } from "./floorSettings";
import { floorKey } from "./floors";

/**
 * The settings of each floor's page (floorSettings.ts), kept on the server (data/, out of git),
 * apart for every organisation and, inside it, for every floor: "4", "5" or the id of an added
 * floor. An organisation reads and writes only its own; a user whose organisation is not known
 * has the defaults and can save nothing.
 */
const file = () => process.env.FLOOR_SETTINGS_FILE || path.join(process.cwd(), "data", "floor-settings.json");

type Saved = { timePicker?: unknown; dashboardDeleted?: unknown };

function readAll(): Record<string, Record<string, Saved>> {
  const target = file();
  try {
    if (!existsSync(/* turbopackIgnore: true */ target)) return {};
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as { organisations?: Record<string, Record<string, Saved>> } | null;
    return typeof parsed?.organisations === "object" && parsed.organisations !== null ? parsed.organisations : {};
  } catch (e) {
    console.error("[floor settings] could not read the settings:", (e as Error)?.message);
    return {};
  }
}

function write(organisation: string, floor: string, change: (old: Saved) => Saved | null) {
  const target = file();
  const all = readAll();
  const own = { ...(all[organisation] ?? {}) };
  const next = change(own[floor] ?? {});
  if (next && Object.keys(next).length) own[floor] = next;
  else delete own[floor];
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  const draft = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ draft, JSON.stringify({ organisations: { ...all, [organisation]: own } }, null, 1), { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ draft, target);
}

const shape = (saved: Saved | undefined): FloorSettings =>
  saved ? { timePicker: saved.timePicker === undefined ? DEFAULT_FLOOR_SETTINGS.timePicker : cleanTimePicker(saved.timePicker, false), dashboardDeleted: saved.dashboardDeleted === true } : DEFAULT_FLOOR_SETTINGS;

/** The floors of an organisation that can have settings: the two built-in ones and the added ones. */
export function settingsFloor(organisation: string | undefined, floor: unknown): string | null {
  if (floor === "4" || floor === "5") return floor;
  return findFloor(organisation, floor)?.id ?? null;
}

/** One floor's settings. `floor` is "4", "5" or an added floor's id. */
export function readFloorSettings(organisation: string | undefined, floor: string): FloorSettings {
  if (!organisation) return DEFAULT_FLOOR_SETTINGS;
  return shape(readAll()[organisation]?.[floor]);
}

/** The settings of every floor of the organisation that has any saved. */
export function readAllFloorSettings(organisation: string | undefined): Record<string, FloorSettings> {
  if (!organisation) return {};
  const all: Record<string, FloorSettings> = {};
  for (const [floor, saved] of Object.entries(readAll()[organisation] ?? {})) if (settingsFloor(organisation, floor)) all[floor] = shape(saved);
  return all;
}

const known = (session: { organisation?: string }, what: string): string => {
  if (!session.organisation) throw new FloorSettingsError(`Your organisation is not known, so ${what}. Sign in again with a new SSO token.`);
  return session.organisation;
};

/** Saves how one floor's time picker opens. No other floor's settings are changed. */
export function saveTimePicker(session: { organisation?: string }, floor: string, sent: unknown): TimePickerSettings {
  const organisation = known(session, "the time picker cannot be saved");
  const timePicker = cleanTimePicker(sent, true);
  write(organisation, floor, (old) => ({ ...old, timePicker }));
  return timePicker;
}

/**
 * Delete Dashboard: takes away what belongs to this floor's dashboard only (the lists of its
 * cards, its data mapping, its equipment pop-up settings and its time picker settings) and marks
 * the floor as having no dashboard. The floor itself stays, with its picture and zones. Nothing is
 * sent to IOsense: no device, sensor or cluster is changed, and no other floor is read or written.
 * The mark is written first, so a failure part-way never leaves a dashboard that looks whole.
 */
export function deleteDashboard(session: { organisation?: string }, floor: string) {
  const organisation = known(session, "the dashboard cannot be deleted");
  // An added floor is its dashboard: it goes whole (its tab, page, picture, zones, lists, mapping, pop-up settings
  // and time picker settings), and its level of the building is free again.
  if (floor !== "4" && floor !== "5") return removeFloor(session, floor);
  // A built-in floor: the mark takes its tab, its page and its 3D view away, and what was saved for its dashboard goes.
  write(organisation, floor, () => ({ dashboardDeleted: true }));
  if (floor === "5") return forgetFloor5Dashboard(organisation);
  const key = floor === "4" ? organisation : floorKey(organisation, floor);
  forgetFloor4Mapping(key);
  forgetFloor4Equipment(key);
  forgetFloor4Lists(key);
}

/** Starts a new dashboard on a floor whose dashboard was deleted: the floor's first configuration, with nothing copied from another floor. */
export function createDashboard(session: { organisation?: string }, floor: string) {
  const organisation = known(session, "the dashboard cannot be created");
  write(organisation, floor, (old) => {
    const next = { ...old };
    delete next.dashboardDeleted;
    return next;
  });
}

/** Takes away the settings of an added floor that is removed. */
export function forgetFloorSettings(organisation: string, floor: string) {
  if (readAll()[organisation]?.[floor]) write(organisation, floor, () => null);
}
