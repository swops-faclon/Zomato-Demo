import { createHash } from "node:crypto";
import { connection } from "next/server";
import { endExpiredSession } from "@/auth/dal";
import { floor5ConfigFor } from "@/services/dashboard/floor5Store";
import { getSession } from "@/auth/session";
import { DEFAULT_TIME_PICKER, defaultSelection, type TimePickerSettings } from "@/services/dashboard/floorSettings";
import { readFloorSettings } from "@/services/dashboard/floorSettingsStore";
import { DEFAULT_PRESET } from "@/services/dashboard/period";
import { getDashboardData } from "@/services/dashboard/data";
import type { DashboardData } from "@/services/dashboard/types";
import { IOsenseError } from "@/services/iosense";
import { Dashboard } from "./Dashboard";

/**
 * Server side: renders the dashboard layout. Signed in, the boxes carry live
 * IOsense values; signed out, or when IOsense cannot be reached, the same
 * layout is shown with empty boxes.
 */
/**
 * The first read of the floor, kept for a short time: going to another floor's tab and back within
 * it shows the 5th floor at once, with no second read of the same values from IOsense. It is kept
 * for the same user and the same saved configuration only (a saved change is read at once), and the
 * page reads fresh values itself every minute, as before.
 */
const FIRST_READ_MS = 15_000;
const firstReads = new Map<string, { at: number; data: Promise<DashboardData> }>();
function firstRead(token: string, organisation: string | undefined, picker: TimePickerSettings): Promise<DashboardData> {
  const config = floor5ConfigFor(organisation);
  const key = createHash("sha256").update(`${token}\n${organisation ?? ""}\n${JSON.stringify(config)}\n${picker.defaultPreset}\n${picker.customDays}`).digest("hex");
  const now = Date.now();
  for (const [k, kept] of firstReads) if (now - kept.at > FIRST_READ_MS) firstReads.delete(k);
  const kept = firstReads.get(key);
  if (kept) return kept.data;
  // The floor opens with the default duration of its saved time picker settings (Current Month when none is saved).
  const data = getDashboardData(token, picker.defaultPreset === DEFAULT_PRESET ? undefined : defaultSelection(picker, now).period, config);
  firstReads.set(key, { at: now, data });
  // A read that failed is not kept.
  data.catch(() => firstReads.delete(key));
  return data;
}

export async function DashboardLoader() {
  const session = await getSession();
  // Live values: always read at request time, never during a prerender pass.
  await connection();

  let liveData: DashboardData | null = null;
  const picker = session ? readFloorSettings(session.organisation, "5").timePicker : DEFAULT_TIME_PICKER;
  if (session) {
    try {
      liveData = await firstRead(session.token, session.organisation, picker);
    } catch (e) {
      if (e instanceof IOsenseError && e.isAuthError) endExpiredSession();
      console.error("[dashboard] could not load live data:", (e as Error)?.message);
    }
  }
  if (liveData) return <Dashboard initialData={liveData} live timeSettings={picker} />;
  return <Dashboard initialData={await getDashboardData(null)} live={false} />;
}
