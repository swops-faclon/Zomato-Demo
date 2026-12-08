import { connection } from "next/server";
import { endExpiredSession } from "@/auth/dal";
import { getSession } from "@/auth/session";
import { getDashboardData } from "@/services/dashboard/data";
import { FLOOR4_LAYOUT, type Floor4Mapping, type Floor4Values } from "@/services/dashboard/floor4";
import { floor4ImageUrl, readFloor4Layout } from "@/services/dashboard/floor4Layout";
import { readFloor4Mapping } from "@/services/dashboard/floor4Mapping";
import { getFloor4Values } from "@/services/dashboard/floor4Values";
import { IOsenseError } from "@/services/iosense";
import { Floor4Dashboard } from "./Floor4Dashboard";

/**
 * Server side of the 4th-floor page. Signed in, it carries the saved mapping of the user's
 * organisation and the live values of the mapped elements; with nothing mapped, or signed out,
 * it asks IOsense for nothing and the layout is shown empty.
 */
export async function Floor4Loader() {
  const session = await getSession();
  await connection();
  // The empty data of the dashboard gives the time range only; no token, so no reading is made by it.
  const base = await getDashboardData(null);
  let mapping: Floor4Mapping = {};
  let values: Floor4Values = {};
  let layout = FLOOR4_LAYOUT;
  let image: string | null = null;
  if (session) {
    layout = readFloor4Layout(session.organisation);
    image = floor4ImageUrl(session.organisation);
    mapping = readFloor4Mapping(session.organisation);
    if (Object.keys(mapping).length) {
      try {
        values = await getFloor4Values(session, base.period, mapping);
      } catch (e) {
        if (e instanceof IOsenseError && e.isAuthError) endExpiredSession();
        console.error("[floor4] could not load live values:", (e as Error)?.message);
      }
    }
  }
  return <Floor4Dashboard base={base} live={!!session} initialLayout={layout} initialImage={image} initialMapping={mapping} initialValues={values} />;
}
