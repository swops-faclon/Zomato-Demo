import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { getSession, type Session } from "@/auth/session";
import { floorKey } from "./floors";

/**
 * The floor a request is for. The 4th floor's routes (/api/floor4/...) also serve every added
 * floor (/api/floors/<id>/...): that address runs the same handler inside the floor's scope, and
 * the handler then reads and saves under the floor's own key, never the 4th floor's.
 */
const scope = new AsyncLocalStorage<string>();

export const inFloor = <T>(floorId: string, run: () => T): T => scope.run(floorId, run);

/** The session as a floor's services take it: the same user and token; what is kept is kept for that floor only. */
export const floorSession = (session: Session, floorId: string): Session => (session.organisation ? { ...session, organisation: floorKey(session.organisation, floorId) } : session);

/**
 * The signed-in session for the floor of this request: outside a floor's scope the 4th floor's
 * (the session as it is). A user whose organisation is not known has no added floors.
 */
export async function getFloorSession(): Promise<Session | null> {
  const session = await getSession();
  const floorId = scope.getStore();
  if (!session || !floorId) return session;
  return session.organisation ? floorSession(session, floorId) : null;
}
