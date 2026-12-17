import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/auth/session";
import { can, opens, viewerOf } from "./viewer";
import { HOME_LOCATION } from "@/services/dashboard/locations";
import { findLocationFor } from "@/services/dashboard/locationStore";

/**
 * For a page that belongs to one of the built-in floors' dashboards but has an address of its own (the UPS pages are
 * the 5th floor's): a sub-user who may not see that dashboard is sent to the locations page. The route guard (proxy.ts)
 * asks the same before the page is reached; the page asks again, so no way of writing its address gets round it.
 * Nobody is shown it when the location itself was deleted.
 */
export async function onlyWithDashboard(floor: "4" | "5"): Promise<void> {
  const store = await cookies();
  const viewer = viewerOf((name) => store.get(name)?.value);
  if (viewer?.kind === "blocked" || (viewer?.kind === "sub" && !(can(viewer, HOME_LOCATION, floor, "view") && opens(viewer, HOME_LOCATION, "dashboard")))) redirect("/?denied=1");
  if (!findLocationFor((await getSession())?.organisation, HOME_LOCATION)) redirect("/");
}
