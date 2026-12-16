import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { cookies } from "next/headers";
import { getSession, type Session } from "@/auth/session";
import { allowsSomewhere, type Need } from "@/security/grants";
import { can, locationOfAddedFloor, viewerOf } from "@/security/viewer";
import { readFloors } from "./floorStore";
import { floorKey, type FloorRecord } from "./floors";
import { HOME_LOCATION, locationOf } from "./locations";

/**
 * The floor a request is for. The 4th floor's routes (/api/floor4/...) also serve every added
 * floor (/api/floors/<id>/...): that address runs the same handler inside the floor's scope, and
 * the handler then reads and saves under the floor's own key, never the 4th floor's.
 */
const scope = new AsyncLocalStorage<string>();

export const inFloor = <T>(floorId: string, run: () => T): T => scope.run(floorId, run);

/** The session as a floor's services take it: the same user and token; what is kept is kept for that floor only. */
export const floorSession = (session: Session, floorId: string): Session => (session.organisation ? { ...session, organisation: floorKey(session.organisation, floorId) } : session);

const viewerNow = async () => {
  const store = await cookies();
  return viewerOf((name) => store.get(name)?.value);
};

/** The session of a request for one floor, with whether the person may take anything away on it (keptElements.ts holds every save to it). */
export type FloorSession = Session & { mayDelete: boolean };

/**
 * The session when this browser's person has the right `need` on the floor, else null. The guard of every request
 * (proxy.ts) has asked the same before the handler runs; here it is asked again, at the data, so a request that
 * got past the guard some other way is given nothing.
 */
async function allowed(floor: string, added: boolean, need: Need): Promise<FloorSession | null> {
  const session = await getSession();
  if (!session) return null;
  const viewer = await viewerNow();
  if (viewer?.kind === "blocked") return null;
  if (viewer?.kind !== "sub") return { ...session, mayDelete: true };
  const location = added ? locationOfAddedFloor(viewer.organisation, floor) : HOME_LOCATION;
  return location !== null && can(viewer, location, floor, need) ? { ...session, mayDelete: can(viewer, location, floor, "delete") } : null;
}

/**
 * The signed-in session for the floor of this request: outside a floor's scope the 4th floor's
 * (the session as it is). A user whose organisation is not known has no added floors. Null as well
 * when the person has not the right `need` on the floor.
 */
export async function getFloorSession(need: Need): Promise<FloorSession | null> {
  const floorId = scope.getStore();
  if (!floorId) return allowed("4", false, need);
  const session = await allowed(floorId, true, need);
  return session?.organisation ? { ...session, organisation: floorKey(session.organisation, floorId) } : null;
}

/** The same for what every floor's editors read alike, the account's lists of devices and clusters: the 5th floor's editor reads them at the 4th floor's address. */
export async function getEditorSession(): Promise<Session | null> {
  if (scope.getStore()) return getFloorSession("edit");
  const viewer = await viewerNow();
  return viewer?.kind === "blocked" || (viewer?.kind === "sub" && !allowsSomewhere(viewer.access, "edit")) ? null : getSession();
}

/** The same for a floor named in the address ("4", "5" or an added floor's id), with the organisation's own key: its settings, its name, its removal. */
export const getSessionFor = (floor: string, need: Need): Promise<FloorSession | null> => allowed(floor, floor !== "4" && floor !== "5", need);

/** The same for a request of the 5th floor (/api/floor5/…, and the first dashboard's own addresses). */
export const getFloor5Session = (need: Need): Promise<FloorSession | null> => allowed("5", false, need);

/** The added floors as this person may see them (a sub-user: the floors they were given, no other is named). */
export async function seenFloors(organisation: string | undefined): Promise<FloorRecord[]> {
  const viewer = await viewerNow();
  return readFloors(organisation).filter((f) => can(viewer, locationOf(f), f.id, "view"));
}

/** Of a list kept by floor ("4", "5" or an added floor's id), the floors this person may see. */
export async function seenByFloor<T>(organisation: string | undefined, all: Record<string, T>): Promise<Record<string, T>> {
  const viewer = await viewerNow();
  const where = new Map(readFloors(organisation).map((f) => [f.id, locationOf(f)]));
  return Object.fromEntries(Object.entries(all).filter(([key]) => {
    const location = key === "4" || key === "5" ? HOME_LOCATION : where.get(key);
    return location !== undefined && can(viewer, location, key, "view");
  }));
}
