import { connection } from "next/server";
import { getDashboardData } from "@/services/dashboard/data";
import { floor4Data } from "@/services/dashboard/floor4";
import { Floor4Dashboard } from "./Floor4Dashboard";

/** Server side of the 4th-floor page: the empty layout. It asks IOsense for nothing. */
export async function Floor4Loader() {
  await connection();
  // The empty data of the dashboard gives the time range only; no token, so no reading is made.
  return <Floor4Dashboard data={floor4Data(await getDashboardData(null))} />;
}
