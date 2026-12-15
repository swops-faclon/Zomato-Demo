import { connection } from "next/server";
import { endExpiredSession } from "@/auth/dal";
import { getSession } from "@/auth/session";
import { getDashboardData } from "@/services/dashboard/data";
import { FLOOR4_LAYOUT, type Floor4Mapping, type Floor4Values } from "@/services/dashboard/floor4";
import { floor4ImageUrl, readFloor4Layout } from "@/services/dashboard/floor4Layout";
import { readFloor4Mapping } from "@/services/dashboard/floor4Mapping";
import { readElementSettings } from "@/services/dashboard/elementStore";
import { getFloorValues } from "@/services/dashboard/elementValues";
import { IOsenseError } from "@/services/iosense";
import { floorSession } from "@/services/dashboard/floorScope";
import { DEFAULT_TIME_PICKER, defaultSelection } from "@/services/dashboard/floorSettings";
import { readFloorSettings } from "@/services/dashboard/floorSettingsStore";
import { DEFAULT_PRESET } from "@/services/dashboard/period";
import type { FloorRecord } from "@/services/dashboard/floors";
import { Floor4Dashboard } from "./Floor4Dashboard";

/**
 * Server side of the 4th-floor page. Signed in, it carries the saved mapping of the user's
 * organisation and the live values of the mapped elements; with nothing mapped, or signed out,
 * it asks IOsense for nothing and the layout is shown empty.
 */
export async function Floor4Loader({ floor }: { /** A floor added from the main dashboard (of the signed-in user's organisation); left out, the 4th floor. */ floor?: FloorRecord } = {}) {
  const signedIn = await getSession();
  // An added floor reads and saves under its own key: nothing of the 4th floor's, and nothing of another added floor's.
  const session = signedIn && floor ? floorSession(signedIn, floor.id) : signedIn;
  await connection();
  // The empty data of the dashboard gives the time range only; no token, so no reading is made by it.
  const empty = await getDashboardData(null);
  // The floor opens with the default duration of its own saved time picker settings (Current Month when none is saved). The empty data's range ends now.
  const picker = signedIn ? readFloorSettings(signedIn.organisation, floor?.id ?? "4").timePicker : DEFAULT_TIME_PICKER;
  const base = picker.defaultPreset === DEFAULT_PRESET ? empty : { ...empty, period: defaultSelection(picker, empty.period.endTime).period };
  let mapping: Floor4Mapping = {};
  let values: Floor4Values = {};
  let layout = FLOOR4_LAYOUT;
  let image: string | null = null;
  if (session) {
    layout = readFloor4Layout(session.organisation);
    image = floor4ImageUrl(session.organisation);
    mapping = readFloor4Mapping(session.organisation);
    // An element in Image mode has an image and no mapping.
    if (Object.keys(mapping).length || Object.values(readElementSettings(session.organisation)).some((s) => s.image)) {
      try {
        values = await getFloorValues(session, base.period);
      } catch (e) {
        if (e instanceof IOsenseError && e.isAuthError) endExpiredSession();
        console.error("[floor4] could not load live values:", (e as Error)?.message);
      }
    }
  }
  return <Floor4Dashboard key={floor?.id ?? "floor4"} floor={floor} base={base} live={!!session} initialLayout={layout} initialImage={image} initialMapping={mapping} initialValues={values} timeSettings={picker} />;
}
