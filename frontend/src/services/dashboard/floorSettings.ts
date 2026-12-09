// The settings kept for one floor's page of the main dashboard, apart from its cards and mapping:
// how its global time picker opens, and whether its dashboard was deleted. Shared by the browser
// and the server. Every floor (the 4th, the 5th and each added floor) has settings of its own.

import { DAY_MS, DEFAULT_PRESET, MAX_PERIOD_DAYS, PERIOD_PRESETS, presetPeriod, type Period, type PeriodPreset } from "./period";

export interface TimePickerSettings {
  /** The duration selected when the floor's dashboard opens. */
  defaultPreset: PeriodPreset;
  /** With "Custom" as the default: the range is the last this-many days, up to now. */
  customDays: number;
  /** The durations offered in the picker, "custom" for the date range fields and calendar. */
  enabled: PeriodPreset[];
  /** True: the duration picked on this floor is still there after a visit to another floor. False: the floor opens with its default again. */
  remember: boolean;
}

export interface FloorSettings {
  timePicker: TimePickerSettings;
  /** True after Delete Dashboard: the floor stays, with no dashboard on the main page and no monitoring on the 3D page. */
  dashboardDeleted: boolean;
}

export const DEFAULT_TIME_PICKER: TimePickerSettings = { defaultPreset: DEFAULT_PRESET, customDays: 7, enabled: PERIOD_PRESETS.map((p) => p.id), remember: true };
export const DEFAULT_FLOOR_SETTINGS: FloorSettings = { timePicker: DEFAULT_TIME_PICKER, dashboardDeleted: false };

export class FloorSettingsError extends Error {}

const isPreset = (id: unknown): id is PeriodPreset => PERIOD_PRESETS.some((p) => p.id === id);

/**
 * The time picker settings as they may be kept. With `strict` (a save), settings that cannot be
 * used are refused with the reason; without (a read), a damaged part falls back to the default.
 */
export function cleanTimePicker(raw: unknown, strict: boolean): TimePickerSettings {
  const sent = (typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const fail = (message: string) => {
    if (strict) throw new FloorSettingsError(message);
  };
  let enabled = Array.isArray(sent.enabled) ? PERIOD_PRESETS.map((p) => p.id).filter((id) => (sent.enabled as unknown[]).includes(id)) : null;
  if (!enabled) {
    fail("Send the list of the durations that are offered.");
    enabled = DEFAULT_TIME_PICKER.enabled;
  }
  if (!enabled.length) {
    fail("Keep at least one duration in the picker.");
    enabled = DEFAULT_TIME_PICKER.enabled;
  }
  let defaultPreset = isPreset(sent.defaultPreset) ? sent.defaultPreset : null;
  if (!defaultPreset) {
    fail("Choose the default duration.");
    defaultPreset = enabled.includes(DEFAULT_PRESET) ? DEFAULT_PRESET : enabled[0];
  }
  if (!enabled.includes(defaultPreset)) {
    fail("The default duration must be one of the durations that are offered.");
    defaultPreset = enabled.includes(DEFAULT_PRESET) ? DEFAULT_PRESET : enabled[0];
  }
  let customDays = typeof sent.customDays === "number" && Number.isInteger(sent.customDays) ? sent.customDays : DEFAULT_TIME_PICKER.customDays;
  if (customDays < 1 || customDays > MAX_PERIOD_DAYS) {
    fail(`The default date range can be 1 to ${MAX_PERIOD_DAYS} days.`);
    customDays = DEFAULT_TIME_PICKER.customDays;
  }
  if (strict && typeof sent.remember !== "boolean") fail("Say if the picked duration is remembered.");
  return { defaultPreset, customDays, enabled, remember: sent.remember !== false };
}

/** The period a floor's dashboard opens with. */
export function defaultSelection(settings: TimePickerSettings, now: number): { preset: PeriodPreset; period: Period } {
  if (settings.defaultPreset === "custom") return { preset: "custom", period: { startTime: now - settings.customDays * DAY_MS, endTime: now } };
  return { preset: settings.defaultPreset, period: presetPeriod(settings.defaultPreset, now) };
}

/** The name a floor's settings are kept under: "4", "5", or the id of an added floor. */
export const settingsKey = (floor: { id: string } | 4 | 5): string => (typeof floor === "number" ? String(floor) : floor.id);
